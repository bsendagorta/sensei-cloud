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
import re
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any

import requests
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
H = {"apikey": SERVICE, "Authorization": f"Bearer {SERVICE}", "Content-Type": "application/json"}
KEY: bytes = b""  # se carga de public.app_keys al empezar (la misma que usa la función «garmin»)
FIRST_DAYS = 120       # primera descarga
RECENT_DAYS = 4        # descargas siguientes (hoy y los 3 días anteriores)
MAX_DETAIL = 120       # parciales/series por deportista y ejecución
HIST_WELL = 120        # días de bienestar antiguos por ejecución (cuanto antes esté el historial, antes aprende)


def log(**kw: Any) -> None:
    print(json.dumps(kw, ensure_ascii=False), flush=True)


def load_key() -> None:
    global KEY
    r = rest("GET", "app_keys?name=eq.garmin&select=value") or []
    if not r:
        raise SystemExit("Falta la clave de cifrado de Garmin (public.app_keys).")
    KEY = base64.b64decode(r[0]["value"])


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
           "teLabel": a.get("trainingEffectLabel"), "laps": [], "sets": [],
           # Datos extra del resumen de la actividad (null si el reloj no los mide)
           "elevGain": number(a.get("elevationGain"), 0), "cadence": number(a.get("averageRunningCadenceInStepsPerMinute") or a.get("averageBikingCadenceInRevPerMinute"), 0),
           "power": number(a.get("avgPower"), 0), "normPower": number(a.get("normPower"), 0), "vo2": number(a.get("vO2MaxValue"), 10, 95),
           "stride": number(a.get("avgStrideLength"), 0), "gct": number(a.get("avgGroundContactTime"), 0), "vosc": number(a.get("avgVerticalOscillation"), 0),
           "maxSpeed": number(a.get("maxSpeed"), 0), "calories": number(a.get("calories"), 0),
           "workoutId": a.get("workoutId")}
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


def login(g: dict[str, Any], aid: str):
    from garminconnect import Garmin
    # garminconnect 0.3: los tokens son un JSON propio (api.client.dumps()) y se pasan a login() como texto.
    if g.get("tokens"):
        saved = decrypt(g["tokens"])
        if saved.get("client"):
            api = Garmin()
            api.login(saved["client"])
            fresh = api.client.dumps()
            return api, (encrypt({"client": fresh}) if fresh != saved["client"] else None)
    if not g.get("cred"):
        raise RuntimeError("credentials missing: 401")
    cred = decrypt(g["cred"])
    api = Garmin(cred["email"], cred["password"], return_on_mfa=True)
    status, state = api.login()
    if status == "needs_mfa":  # verificación en dos pasos: Garmin envía un código y el deportista lo escribe en la app
        code = wait_mfa(aid, g)
        api = Garmin()
        api.resume_login(state, code)
    return api, encrypt({"client": api.client.dumps()})


MFA_WAIT = 600  # segundos que se espera el código


def wait_mfa(aid: str, g: dict[str, Any]) -> str:
    set_garmin(aid, {**g, "status": "mfa", "mfa_code": None, "hold": False,
                     "message": "Garmin te ha enviado un código de verificación (email o SMS). Escríbelo aquí en los próximos 10 minutos."})
    end = time.time() + MFA_WAIT
    while time.time() < end:
        time.sleep(5)
        cur = (rest("GET", f"integrations?athlete_id=eq.{aid}&select=garmin") or [{}])[0].get("garmin") or {}
        if cur.get("mfa_code"):
            code = str(decrypt(cur["mfa_code"]))
            set_garmin(aid, {**{k: v for k, v in cur.items() if k != "mfa_code"}, "status": "syncing", "message": "Código recibido. Conectando…"})
            return code
    raise RuntimeError("MFA_TIMEOUT")


def sync_one(aid: str, g: dict[str, Any]) -> None:
    try:
        api, new_tokens = login(g, aid)
    except Exception as e:  # noqa: BLE001
        t = str(e)
        cur = (rest("GET", f"integrations?athlete_id=eq.{aid}&select=garmin") or [{}])[0].get("garmin") or g
        if "MFA_TIMEOUT" in t:
            set_garmin(aid, {**cur, "status": "mfa_expired", "hold": True, "mfa_code": None,
                             "message": "No llegó el código a tiempo. Pulsa «Reintentar» y escribe el código nuevo que te envíe Garmin."})
            log(stage="login", ok=False, retry=False, error="MFA_TIMEOUT")
            return
        msg = ("El código de verificación no era válido. Pulsa «Reintentar»." if "MFA" in t or "mfa" in t
               else "Garmin rechazó el email o la contraseña. Vuelve a conectar." if "401" in t or "403" in t or "credentials" in t.lower()
               else "Garmin no dejó iniciar sesión ahora mismo; se reintentará en la próxima hora.")
        if msg.startswith("El código"):
            set_garmin(aid, {**cur, "status": "mfa_expired", "hold": True, "mfa_code": None, "message": msg})
        else:
            hard = "Vuelve a conectar" in msg
            set_garmin(aid, {**cur, "status": "error" if hard else cur.get("status", "pending"), "message": msg, **({"cred": None} if hard else {})})
        detail = re.sub(r"[\w.+-]+@[\w-]+\.[\w.]+", "<email>", f"{type(e).__name__}: {t}")[:300]
        log(stage="login", ok=False, retry=not hard, error=detail)
        return
    if new_tokens:  # primera conexión (se borra la contraseña) o token renovado
        first = "cred" in g
        g = {k: v for k, v in g.items() if k != "cred"} | {"tokens": new_tokens}
        if first:
            set_garmin(aid, {**g, "status": "syncing", "message": "Conectado. Descargando tus datos…"})

    today = date.today()
    first = not g.get("last_sync")
    days = FIRST_DAYS if first else RECENT_DAYS
    start = today - timedelta(days=days - 1)
    acts = safe(api.get_activities_by_date, start.isoformat(), today.isoformat()) or []
    n_acts, budget = store_activities(api, aid, acts, MAX_DETAIL)
    well = store_wellness(api, aid, [(today - timedelta(days=i)).isoformat() for i in range(days)], today)

    # Historial completo, por tandas en cada pasada horaria: un año de actividades y HIST_WELL días de bienestar.
    h = dict(g.get("hist") or {})
    h.setdefault("acts_to", start.isoformat())
    h.setdefault("well_to", start.isoformat())
    if not h.get("acts_done"):
        to = date.fromisoformat(h["acts_to"]) - timedelta(days=1)
        frm = to - timedelta(days=729)  # dos años de actividades por pasada
        old = safe(api.get_activities_by_date, frm.isoformat(), to.isoformat()) or []
        n, budget = store_activities(api, aid, old, budget)
        n_acts += n
        h["acts_to"] = frm.isoformat()
        h["empty"] = 0 if old else h.get("empty", 0) + 1
        if old:
            h["oldest"] = min(str(x.get("startTimeLocal", ""))[:10] for x in old)
        if h["empty"] >= 2 or frm.year < 2006:
            h["acts_done"] = True
    floor = h.get("oldest") or h["acts_to"]
    if not h.get("well_done"):
        to = date.fromisoformat(h["well_to"]) - timedelta(days=1)
        ds = [(to - timedelta(days=i)).isoformat() for i in range(HIST_WELL)]
        got = store_wellness(api, aid, ds, today)
        well += got
        h["well_to"] = ds[-1]
        h["well_empty"] = 0 if got else h.get("well_empty", 0) + 1
        if (h.get("acts_done") and ds[-1] < floor) or h["well_empty"] >= 3:
            h["well_done"] = True
    budget = catch_up_details(api, aid, budget)
    catch_up_weather(api, aid, 60)  # presupuesto propio: no compite con parciales y series
    store_metrics(api, aid, today, first_metrics=not (g.get("metrics_since")))
    g["metrics_since"] = g.get("metrics_since") or today.isoformat()
    pushed = push_workouts(api, aid)
    matched = match_sessions(aid)
    done = h.get("acts_done") and h.get("well_done")
    msg = (f"Sincronizado: {n_acts} actividades y {well} días de bienestar en esta pasada."
           + ("" if done else f" Importando tu historial: vas por {h['acts_to'][:7] if not h.get('acts_done') else h['well_to'][:7]}."))
    set_garmin(aid, {**g, "hist": h, "status": "ok", "message": msg, "last_sync": datetime.now(timezone.utc).isoformat()})
    log(stage="sync", ok=True, actividades=n_acts, dias=well, historial_completo=bool(done), enviadas=pushed, emparejadas=matched)


def push_workouts(api, aid: str) -> int:
    """Envía al calendario de Garmin las sesiones marcadas «pendiente» y quita las borradas o reemplazadas."""
    from workouts import to_workout  # noqa: PLC0415
    for t in rest("GET", f"garmin_trash?athlete_id=eq.{aid}&select=id,workout_id") or []:
        try:
            api.delete_workout(t["workout_id"])
        except Exception:  # noqa: BLE001  (ya no existía: da igual)
            pass
        rest("DELETE", f"garmin_trash?id=eq.{t['id']}")
    today = date.today().isoformat()
    todo = rest("GET", f"sessions?athlete_id=eq.{aid}&garmin_push=eq.pending&select=id,date,name,type,minutes,distance,blocks,notes,garmin_workout_id&order=date&limit=30") or []
    n = 0
    for s in todo:
        now = datetime.now(timezone.utc).isoformat()
        if s["date"] < today:
            rest("PATCH", f"sessions?id=eq.{s['id']}", json={"garmin_push": "error", "garmin_push_msg": "La fecha ya pasó: no se envió.", "garmin_push_at": now})
            continue
        try:
            if s.get("garmin_workout_id"):
                try:
                    api.delete_workout(s["garmin_workout_id"])
                except Exception:  # noqa: BLE001
                    pass
            w = api.upload_workout(to_workout(s))
            wid = w.get("workoutId")
            api.schedule_workout(wid, s["date"])
            rest("PATCH", f"sessions?id=eq.{s['id']}", json={"garmin_push": "sent", "garmin_workout_id": wid, "garmin_push_msg": None, "garmin_push_at": now})
            n += 1
            time.sleep(0.5)
        except Exception as e:  # noqa: BLE001
            rest("PATCH", f"sessions?id=eq.{s['id']}", json={"garmin_push": "error", "garmin_push_msg": f"Garmin no la aceptó: {str(e)[:200]}", "garmin_push_at": now})
    return n


def catch_up_weather(api, aid: str, budget: int) -> int:
    """Tiempo (temperatura, humedad, viento) de carreras y salidas en bici al aire libre, de la más reciente a la más antigua."""
    if budget <= 0:
        return budget
    rows = rest("GET", f"garmin_activities?athlete_id=eq.{aid}&data->>weather=is.null&or=(data->>type.like.*running*,data->>type.like.*cycling*)&select=id,date,data&order=date.desc&limit={min(budget, 40)}") or []
    for r in rows:
        d = r["data"]
        if re.search(r"treadmill|indoor|virtual|track", str(d.get("type", ""))):
            w = {"indoor": True}
        else:
            try:
                x = api.get_activity_weather(r["id"]) or {}
            except Exception:  # noqa: BLE001
                x = {}
            f2c = lambda f: round((f - 32) * 5 / 9, 1) if isinstance(f, (int, float)) else None  # noqa: E731
            w = {"temp": f2c(x.get("temp")), "feels": f2c(x.get("apparentTemp")), "humidity": number(x.get("relativeHumidity"), 0, 100),
                 "wind": number(x.get("windSpeed"), 0), "desc": (x.get("weatherTypeDTO") or {}).get("desc")}
            time.sleep(0.2)
        budget -= 1
        rest("POST", "garmin_activities", json=[{"athlete_id": aid, "id": r["id"], "date": r["date"], "data": {**d, "weather": w}}], headers={"Prefer": "resolution=merge-duplicates"})
    return budget


def store_metrics(api, aid: str, today: date, first_metrics: bool) -> None:
    """Métricas de forma que calcula Garmin: VO2máx, estado de entrenamiento, predicciones de carrera, umbral láctico,
    puntuación de resistencia, FTP y composición corporal. Se guardan tal cual (recortadas) y la app las interpreta."""
    t = today.isoformat()
    start = (today - timedelta(days=365 if first_metrics else 3)).isoformat()
    calls = [("maxmet", lambda: api.get_max_metrics_range(start, t) if hasattr(api, "get_max_metrics_range") else api.get_max_metrics(t)),
             ("training_status", lambda: api.get_training_status(t)),
             ("race_predictions", lambda: api.get_race_predictions()),
             ("lactate", lambda: api.get_lactate_threshold(latest=True)),
             ("endurance", lambda: api.get_endurance_score(t)),
             ("ftp", lambda: api.get_cycling_ftp()),
             ("body", lambda: api.get_body_composition(start, t))]
    rows = []
    for kind, fn in calls:
        try:
            v = fn()
        except Exception:  # noqa: BLE001  (no todos los relojes tienen todas las métricas)
            v = None
        if v:
            txt = json.dumps(v, default=str)
            if len(txt) > 200_000:
                continue
            rows.append({"athlete_id": aid, "date": t, "kind": kind, "data": json.loads(txt)})
        time.sleep(0.2)
    if rows:
        rest("POST", "garmin_metrics", json=rows, headers={"Prefer": "resolution=merge-duplicates"})


def kind_of(t: str, name: str = "") -> str:
    t, n = (t or "").lower(), (name or "").lower()
    if "run" in t or re.match(r"(pista|rodaje|carrera|control|fondo|series|tirada|regenerativo|espec[ií]fico)", n):
        return "run"
    if any(k in t for k in ("cycl", "bik", "ride")) or n.startswith("bici"):
        return "bike"
    if "swim" in t or n.startswith("nata"):
        return "swim"
    if "strength" in t or n.startswith(("gimnasio", "fuerza", "cuerda", "funcional")):
        return "strength"
    if re.search(r"meditation|breathwork|sauna|walking|yoga_?nidra", t) or n.startswith("sauna"):
        return "rest"
    return "other"


def match_sessions(aid: str) -> int:
    """Reconoce los entrenamientos hechos: cada sesión planificada (de hoy hacia atrás, 21 días) se une a la actividad de Garmin
    de ese día que le corresponde y pasa a «hecha». Primero la que se hizo con el entrenamiento enviado al reloj; si no, la del mismo
    deporte (la más larga). Nunca une dos sesiones a la misma actividad."""
    today = date.today().isoformat()
    since = (date.today() - timedelta(days=21)).isoformat()
    todo = rest("GET", f"sessions?athlete_id=eq.{aid}&status=eq.planned&garmin_id=is.null&date=gte.{since}&date=lte.{today}&select=id,date,name,type,minutes,garmin_workout_id") or []
    n = 0
    for s in todo:
        acts = rest("GET", f"garmin_activities?athlete_id=eq.{aid}&date=eq.{s['date']}&select=id,data") or []
        used = {r["garmin_id"] for r in rest("GET", f"sessions?athlete_id=eq.{aid}&date=eq.{s['date']}&garmin_id=not.is.null&select=garmin_id") or []}
        free = [a for a in acts if a["id"] not in used and kind_of(a["data"].get("type"), a["data"].get("name")) != "rest"]
        want = kind_of(s.get("type"), s.get("name"))
        pick = next((a for a in free if s.get("garmin_workout_id") and str(a["data"].get("workoutId")) == str(s["garmin_workout_id"])), None)
        if not pick:
            same = [a for a in free if kind_of(a["data"].get("type"), a["data"].get("name")) == want or want == "other"]
            pick = max(same, key=lambda a: a["data"].get("minutes") or 0) if same else None
        if not pick:
            continue
        d = pick["data"]
        rest("PATCH", f"sessions?id=eq.{s['id']}", json={"status": "completed", "garmin_id": pick["id"], "time": d.get("time"),
             **({"minutes": round(d["minutes"])} if not s.get("minutes") and d.get("minutes") else {})})
        n += 1
    return n


def fetch_detail(api, aid_g: str, kind: str):
    try:
        d = {"splits": safe(api.get_activity_splits, aid_g)} if "running" in kind else {"exerciseSets": safe(api.get_activity_exercise_sets, aid_g)}
        time.sleep(0.3)
        return d
    except Exception:  # noqa: BLE001
        return None


def store_activities(api, aid: str, acts: list, budget: int) -> tuple[int, int]:
    ids = [str(a["activityId"]) for a in acts if a.get("activityId")]
    have = {}
    for chunk in range(0, len(ids), 100):
        part = ids[chunk:chunk + 100]
        for r in rest("GET", f"garmin_activities?athlete_id=eq.{aid}&id=in.({','.join(part)})&select=id,data") or []:
            have[r["id"]] = r["data"]
    rows = []
    for a in sorted(acts, key=lambda x: str(x.get("startTimeLocal")), reverse=True):
        if not a.get("activityId"):
            continue
        aid_g, old = str(a["activityId"]), have.get(str(a["activityId"])) or {}
        kind, detail = type_key(a), None
        wants = ("running" in kind or kind == "strength_training") and not (old.get("laps") or old.get("sets"))
        if wants and budget > 0:
            detail = fetch_detail(api, aid_g, kind)
            budget -= 1
        row = activity_row(a, detail)
        if not detail:  # conserva parciales/series ya guardados
            row["laps"], row["sets"] = old.get("laps") or [], old.get("sets") or []
            if wants:
                row["nodetail"] = True
        if old.get("strava_id"):
            row["strava_id"] = old["strava_id"]
        rows.append({"athlete_id": aid, "id": aid_g, "date": row["date"], "data": row})
    for i in range(0, len(rows), 200):
        rest("POST", "garmin_activities", json=rows[i:i + 200], headers={"Prefer": "resolution=merge-duplicates"})
    return len(rows), budget


def catch_up_details(api, aid: str, budget: int) -> int:
    """Parciales y series de actividades antiguas que se quedaron sin detalle, de la más reciente a la más antigua."""
    if budget <= 0:
        return budget
    rows = rest("GET", f"garmin_activities?athlete_id=eq.{aid}&data->>nodetail=eq.true&select=id,date,data&order=date.desc&limit={budget}") or []
    for r in rows:
        d = r["data"]
        kind = "running" if "run" in str(d.get("type", "")) else "strength_training"
        detail = fetch_detail(api, r["id"], kind)
        budget -= 1
        if detail is None:
            continue
        fake = {"activityId": r["id"], "startTimeLocal": f"{r['date']} {d.get('time') or '00:00'}:00", "activityType": {"typeKey": d.get("type")}}
        fresh = activity_row(fake, detail)
        d = {k: v for k, v in d.items() if k != "nodetail"} | {"laps": fresh["laps"], "sets": fresh["sets"]}
        rest("POST", "garmin_activities", json=[{"athlete_id": aid, "id": r["id"], "date": r["date"], "data": d}], headers={"Prefer": "resolution=merge-duplicates"})
    return budget


def store_wellness(api, aid: str, ds: list[str], today: date) -> int:
    well = []
    for d in ds:
        obj: dict[str, Any] = {}
        for key, fn, args in [("resumen", api.get_user_summary, (d,)), ("sueno", api.get_sleep_data, (d,)), ("hrv", api.get_hrv_data, (d,)),
                              ("disposicion_entrenamiento", api.get_training_readiness, (d,)), ("body_battery", api.get_body_battery, (d, d))]:
            try:
                obj[key] = safe(fn, *args)
            except Exception:  # noqa: BLE001
                obj[key] = None
        row = wellness_row(d, obj, today.isoformat())
        if row.get("hasData"):
            well.append({"athlete_id": aid, "date": d, "data": row})
        time.sleep(0.15)
    for i in range(0, len(well), 200):
        rest("POST", "garmin_wellness", json=well[i:i + 200], headers={"Prefer": "resolution=merge-duplicates"})
    return len(well)


def main() -> None:
    load_key()
    todo = rest("GET", "integrations?garmin=not.is.null&select=athlete_id,garmin") or []
    log(stage="start", deportistas=len(todo))
    for it in todo:
        g = it["garmin"] or {}
        if not (g.get("tokens") or g.get("cred")) or g.get("hold"):
            continue
        try:
            sync_one(it["athlete_id"], g)
        except Exception as e:  # noqa: BLE001
            set_garmin(it["athlete_id"], {**g, "message": "Error al descargar; se reintentará en la próxima hora."})
            log(stage="sync", ok=False, error=type(e).__name__)
    log(stage="end")


if __name__ == "__main__":
    main()
