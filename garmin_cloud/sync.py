#!/usr/bin/env python3
"""
Sincronización de Garmin Connect en la nube para todos los deportistas de Sensei (GitHub Actions, cada hora).

Para cada deportista con Garmin conectado (public.integrations.garmin):
  1. Descifra sus credenciales. La primera vez inicia sesión con email y contraseña, guarda solo el token de sesión
     (cifrado) y BORRA la contraseña. Las siguientes veces usa el token.
  2. Descarga, en solo lectura, sus actividades (con parciales de carrera y series de fuerza) y su bienestar diario
     (sueño, VFC, pulso en reposo, Body Battery, disposición).
  3. Los guarda en public.garmin_activities y public.garmin_wellness con el mismo formato que Sensei 2.5.

Los registros nunca muestran emails ni datos: solo recuentos. Necesita SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.
"""
from __future__ import annotations

import base64
import hashlib
import json
import math
import os
import sys
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any

import requests
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
H = {"apikey": SERVICE, "Authorization": f"Bearer {SERVICE}", "Content-Type": "application/json"}
KEY = hashlib.sha256((SERVICE + ":sensei-garmin").encode()).digest()
FIRST_DAYS = 120       # primera descarga
RECENT_DAYS = 4        # descargas siguientes (hoy y los 3 días anteriores)
MAX_DETAIL = 40        # parciales/series por deportista y ejecución


def log(**kw: Any) -> None:
    print(json.dumps(kw, ensure_ascii=False), flush=True)


def decrypt(box: dict[str, str]) -> Any:
    return json.loads(AESGCM(KEY).decrypt(base64.b64decode(box["iv"]), base64.b64decode(box["ct"]), None))


def encrypt(obj: Any) -> dict[str, str]:
    iv = os.urandom(12)
    return {"iv": base64.b64encode(iv).decode(), "ct": base64.b64encode(AESGCM(KEY).encrypt(iv, json.dumps(obj).encode(), None)).decode()}


def rest(method: str, path: str, **kw: Any) -> Any:
    r = requests.request(method, f"{URL}/rest/v1/{path}", headers={**H, **kw.pop("headers", {})}, timeout=60, **kw)
    if r.status_code >= 300:
        raise RuntimeError(f"Supabase {method} {path.split('?')[0]}: {r.status_code} {r.text[:200]}")
    return r.json() if r.text else None


def set_garmin(aid: str, garmin: dict[str, Any]) -> None:
    rest("PATCH", f"integrations?athlete_id=eq.{aid}", json={"garmin": garmin, "updated_at": datetime.now(timezone.utc).isoformat()})


def number(x: Any, low: float | None = None, high: float | None = None) -> float | None:
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x):
        return None
    if (low is not None and x < low) or (high is not None and x > high):
        return None
    return x


def first(*xs: Any) -> Any:
    return next((x for x in xs if x is not None), None)


def type_key(a: dict[str, Any]) -> str:
    return ((a.get("activityType") or {}).get("typeKey")) or "other"


def safe(fn, *args, tries: int = 3):
    for attempt in range(tries):
        try:
            return fn(*args)
        except Exception as e:  # noqa: BLE001
            t = str(e)
            if "404" in t or "No data" in t:
                return None
            if attempt == tries - 1:
                raise
            time.sleep(2 * (attempt + 1) * (10 if "429" in t else 1))


# ── Mismo formato que actualizar_seinsei.py (Sensei 2.5) ──
def activity_row(a: dict[str, Any], detail: dict[str, Any] | None) -> dict[str, Any]:
    aid, d = str(a["activityId"]), str(a.get("startTimeLocal") or "")[:10]
    row = {"id": aid, "date": d, "name": a.get("activityName") or "Entrenamiento", "type": type_key(a),
           "minutes": round((number(a.get("duration"), 0) or 0) / 60, 1), "distance": round(number(a.get("distance"), 0) or 0, 1),
           "hr": number(a.get("averageHR"), 1), "notes": "", "time": str(a.get("startTimeLocal") or "")[11:16] or None,
           "maxHr": number(a.get("maxHR"), 1), "aerobicTE": number(a.get("aerobicTrainingEffect"), 0),
           "anaerobicTE": number(a.get("anaerobicTrainingEffect"), 0), "load": number(a.get("activityTrainingLoad"), 0),
           "teLabel": a.get("trainingEffectLabel"), "laps": [], "sets": []}
    detail = detail or {}
    for i, lap in enumerate((detail.get("splits") or {}).get("lapDTOs") or []):
        dist, secs = number(lap.get("distance"), 0.1), number(lap.get("duration"), 0.1)
        if dist and secs:
            row["laps"].append({"id": aid, "date": d, "lap": lap.get("lapIndex") or i + 1, "distance": round(dist, 2), "seconds": round(secs, 3),
                                "surface": type_key(a), "intensity": lap.get("intensityType"), "hr": number(lap.get("averageHR"), 1), "maxHr": number(lap.get("maxHR"), 1)})
    for i, s in enumerate((detail.get("exerciseSets") or {}).get("exerciseSets") or []):
        if s.get("setType") != "ACTIVE":
            continue
        opts = sorted(s.get("exercises") or [], key=lambda e: -(e.get("probability") or 0))
        secs = number(s.get("duration"), 0)
        if secs and secs > 1800:
            secs = secs / 1000
        w = number(s.get("weight"), 0)
        row["sets"].append({"id": aid, "date": d, "set": i + 1, "exercise": (opts[0].get("category") if opts else None) or "UNKNOWN",
                            "sub": opts[0].get("name") if opts else None, "reps": number(s.get("repetitionCount"), 0),
                            "seconds": round(secs, 2) if secs else None, "weightKg": round(w / 1000, 1) if w and w > 300 else (w or None)})
    return row


def wellness_row(d: str, obj: dict[str, Any], today: str) -> dict[str, Any]:
    s, sleep = obj.get("resumen") or {}, obj.get("sueno") or {}
    sl, hrv = sleep.get("dailySleepDTO") or {}, (obj.get("hrv") or {}).get("hrvSummary") or {}
    ready = obj.get("disposicion_entrenamiento") or []
    ready = [ready] if isinstance(ready, dict) else ready
    morning = next((r for r in ready if r.get("inputContext") == "AFTER_WAKEUP_RESET"), None) or (ready[0] if ready else {})
    bb = obj.get("body_battery") or []
    battery = (bb[0] if isinstance(bb, list) and bb else {}) or {}
    vals = [x[1] for x in battery.get("bodyBatteryValuesArray") or [] if len(x) > 1 and number(x[1], 0, 100) is not None]
    scores = sl.get("sleepScores") or {}
    row = {"date": d, "sleepSeconds": number(sl.get("sleepTimeSeconds"), 0), "sleepScore": number((scores.get("overall") or {}).get("value"), 0, 100),
           "deepSeconds": number(sl.get("deepSleepSeconds"), 0), "lightSeconds": number(sl.get("lightSleepSeconds"), 0),
           "remSeconds": number(sl.get("remSleepSeconds"), 0), "awakeSeconds": number(sl.get("awakeSleepSeconds"), 0),
           "napSeconds": number(sl.get("napTimeSeconds"), 0), "sleepNeedMinutes": number((sl.get("sleepNeed") or {}).get("actual"), 0),
           "sleepStartGmt": sl.get("sleepStartTimestampGMT"), "sleepEndGmt": sl.get("sleepEndTimestampGMT"),
           "sleepHeartRate": number(sl.get("avgHeartRate"), 1), "sleepStress": number(sl.get("avgSleepStress"), 0, 100),
           "restingHeartRate": first(number(s.get("restingHeartRate"), 1), number(sleep.get("restingHeartRate"), 1)),
           "minHeartRate": number(s.get("minHeartRate"), 1), "maxHeartRate": number(s.get("maxHeartRate"), 1),
           "restingHeartRate7d": number(s.get("lastSevenDaysAvgRestingHeartRate"), 1),
           "stressAvg": number(s.get("averageStressLevel"), 0, 100), "stressMax": number(s.get("maxStressLevel"), 0, 100),
           "restSeconds": number(s.get("restStressDuration"), 0), "stressSeconds": number(s.get("stressDuration"), 0),
           "bodyBatteryHigh": first(number(s.get("bodyBatteryHighestValue"), 0, 100), max(vals) if vals else None),
           "bodyBatteryLow": first(number(s.get("bodyBatteryLowestValue"), 0, 100), min(vals) if vals else None),
           "bodyBatteryLast": first(number(s.get("bodyBatteryMostRecentValue"), 0, 100), vals[-1] if vals else None),
           "bodyBatteryWake": number(s.get("bodyBatteryAtWakeTime"), 0, 100),
           "bodyBatteryCharged": first(number(s.get("bodyBatteryChargedValue"), 0), number(battery.get("charged"), 0)),
           "bodyBatteryDrained": first(number(s.get("bodyBatteryDrainedValue"), 0), number(battery.get("drained"), 0)),
           "hrvNight": first(number(sleep.get("avgOvernightHrv"), 1), number(hrv.get("lastNightAvg"), 1)),
           "hrvWeek": first(number(hrv.get("weeklyAvg"), 1), number(morning.get("hrvWeeklyAverage"), 1)),
           "hrvStatus": sleep.get("hrvStatus") or hrv.get("status"), "readiness": number(morning.get("score"), 0, 100),
           "readinessLevel": morning.get("level"), "steps": number(s.get("totalSteps"), 0),
           "totalKilocalories": number(s.get("totalKilocalories"), 0), "activeKilocalories": number(s.get("activeKilocalories"), 0),
           "bmrKilocalories": number(s.get("bmrKilocalories"), 0), "partial": d == today, "errors": []}
    row["hasData"] = any(row[k] is not None for k in ["sleepSeconds", "restingHeartRate", "bodyBatteryHigh", "stressAvg", "readiness"])
    return row


def login(g: dict[str, Any]):
    from garminconnect import Garmin
    if g.get("tokens"):
        api = Garmin()
        api.login(decrypt(g["tokens"])["garth"])
        return api, None
    cred = decrypt(g["cred"])
    api = Garmin(cred["email"], cred["password"])
    api.login()
    return api, encrypt({"garth": api.garth.dumps()})


def sync_one(aid: str, g: dict[str, Any]) -> None:
    try:
        api, new_tokens = login(g)
    except Exception as e:  # noqa: BLE001
        t = str(e)
        msg = ("Garmin pide un código de verificación (verificación en dos pasos). Desactívala en Garmin Connect y vuelve a conectar."
               if "MFA" in t or "mfa" in t else "Garmin rechazó el email o la contraseña. Vuelve a conectar." if "401" in t or "403" in t or "credentials" in t.lower()
               else "Garmin no dejó iniciar sesión ahora mismo; se reintentará en la próxima hora.")
        hard = "Vuelve a conectar" in msg or "Desactívala" in msg
        set_garmin(aid, {**g, "status": "error" if hard else g.get("status", "pending"), "message": msg, **({"cred": None} if hard else {})})
        log(stage="login", ok=False, retry=not hard)
        return
    if new_tokens:  # primera conexión: se guarda el token y se borra la contraseña
        g = {k: v for k, v in g.items() if k != "cred"} | {"tokens": new_tokens}
        set_garmin(aid, {**g, "status": "syncing", "message": "Conectado. Descargando tus datos…"})

    today = date.today()
    days = FIRST_DAYS if not g.get("last_sync") else RECENT_DAYS
    start = today - timedelta(days=days - 1)
    acts = safe(api.get_activities_by_date, start.isoformat(), today.isoformat()) or []
    ids = [str(a["activityId"]) for a in acts if a.get("activityId")]
    have = {}
    if ids:
        for chunk in range(0, len(ids), 100):
            part = ids[chunk:chunk + 100]
            for r in rest("GET", f"garmin_activities?athlete_id=eq.{aid}&id=in.({','.join(part)})&select=id,data") or []:
                have[r["id"]] = r["data"]
    rows, details = [], 0
    for a in sorted(acts, key=lambda x: str(x.get("startTimeLocal")), reverse=True):
        aid_g, old = str(a["activityId"]), have.get(str(a["activityId"])) or {}
        detail = None
        kind = type_key(a)
        if ("running" in kind or kind == "strength_training") and not (old.get("laps") or old.get("sets")) and details < MAX_DETAIL:
            try:
                detail = {"splits": safe(api.get_activity_splits, aid_g)} if "running" in kind else {"exerciseSets": safe(api.get_activity_exercise_sets, aid_g)}
                details += 1
                time.sleep(0.3)
            except Exception:  # noqa: BLE001
                detail = None
        row = activity_row(a, detail)
        if not detail:  # conserva parciales/series ya guardados
            row["laps"], row["sets"] = old.get("laps") or [], old.get("sets") or []
        if old.get("strava_id"):
            row["strava_id"] = old["strava_id"]
        rows.append({"athlete_id": aid, "id": aid_g, "date": row["date"], "data": row})
    for i in range(0, len(rows), 200):
        rest("POST", "garmin_activities", json=rows[i:i + 200], headers={"Prefer": "resolution=merge-duplicates"})

    well = []
    for i in range(days):
        d = (today - timedelta(days=i)).isoformat()
        obj: dict[str, Any] = {}
        for key, fn, args in [("resumen", api.get_user_summary, (d,)), ("sueno", api.get_sleep_data, (d,)), ("hrv", api.get_hrv_data, (d,)),
                              ("disposicion_entrenamiento", api.get_training_readiness, (d,)), ("body_battery", api.get_body_battery, (d, d))]:
            try:
                obj[key] = safe(fn, *args)
            except Exception:  # noqa: BLE001
                obj[key] = None
        well.append({"athlete_id": aid, "date": d, "data": wellness_row(d, obj, today.isoformat())})
        time.sleep(0.15)
    for i in range(0, len(well), 200):
        rest("POST", "garmin_wellness", json=well[i:i + 200], headers={"Prefer": "resolution=merge-duplicates"})

    set_garmin(aid, {**g, "status": "ok", "message": f"Sincronizado: {len(rows)} actividades y {len(well)} días de bienestar en esta pasada.",
                     "last_sync": datetime.now(timezone.utc).isoformat()})
    log(stage="sync", ok=True, actividades=len(rows), dias=len(well), detalles=details)


def main() -> None:
    todo = rest("GET", "integrations?garmin=not.is.null&select=athlete_id,garmin") or []
    log(stage="start", deportistas=len(todo))
    for it in todo:
        g = it["garmin"] or {}
        if not (g.get("tokens") or g.get("cred")):
            continue
        try:
            sync_one(it["athlete_id"], g)
        except Exception as e:  # noqa: BLE001
            set_garmin(it["athlete_id"], {**g, "message": "Error al descargar; se reintentará en la próxima hora."})
            log(stage="sync", ok=False, error=type(e).__name__)
    log(stage="end")


if __name__ == "__main__":
    main()
