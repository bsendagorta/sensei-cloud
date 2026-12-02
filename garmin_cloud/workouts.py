"""Convierte una sesión planificada de Sensei en un entrenamiento de Garmin Connect (para el reloj).

Las sesiones de Sensei tienen bloques con ejercicios de texto libre («300 m», dosis «66"», recuperación «30" parado»).
Se interpreta lo que se puede con seguridad (distancias, tiempos, ritmos, repeticiones, kilos, rondas) y lo demás
se deja como paso que se termina con el botón Lap, con el texto completo en la descripción para leerlo en el reloj.
"""
from __future__ import annotations

import re
from typing import Any

SPORT = {
    "running": {"sportTypeId": 1, "sportTypeKey": "running", "displayOrder": 1},
    "cycling": {"sportTypeId": 2, "sportTypeKey": "cycling", "displayOrder": 2},
    "other": {"sportTypeId": 3, "sportTypeKey": "other", "displayOrder": 3},
    "swimming": {"sportTypeId": 4, "sportTypeKey": "swimming", "displayOrder": 4},
    "strength": {"sportTypeId": 5, "sportTypeKey": "strength_training", "displayOrder": 5},
}
STEP = {"warmup": (1, "warmup", 1), "cooldown": (2, "cooldown", 2), "interval": (3, "interval", 3), "recovery": (4, "recovery", 4), "rest": (5, "rest", 5), "repeat": (6, "repeat", 6)}
COND = {"lap": (1, "lap.button", 1), "time": (2, "time", 2), "distance": (3, "distance", 3), "iterations": (7, "iterations", 7), "reps": (10, "reps", 10)}
NO_TARGET = {"workoutTargetTypeId": 1, "workoutTargetTypeKey": "no.target", "displayOrder": 1}
PACE = {"workoutTargetTypeId": 6, "workoutTargetTypeKey": "pace.zone", "displayOrder": 6}
KG = {"unitId": 8, "unitKey": "kilogram", "factor": 1000.0}

CATS = [(r"dominad|pull.?up", "PULL_UP"), (r"banca|bench", "BENCH_PRESS"), (r"cargada|clean|snatch|arrancada", "OLYMPIC_LIFT"),
        (r"push press|press (de )?hombro|militar", "SHOULDER_PRESS"), (r"wall ?ball|thruster", "TOTAL_BODY"), (r"curl", "CURL"),
        (r"tr[ií]ceps|fondos", "TRICEPS_EXTENSION"), (r"sentadilla|squat", "SQUAT"), (r"zancada|lunge", "LUNGE"), (r"salto|rana|pliom|caj[oó]n", "PLYO"),
        (r"remo|row", "ROW"), (r"plancha|plank", "PLANK"), (r"abdominal|crunch|sit.?up", "CRUNCH"), (r"peso muerto|deadlift|rdl", "DEADLIFT"),
        (r"flexiones|push.?up", "PUSH_UP"), (r"elevaciones laterales", "LATERAL_RAISE"), (r"cuerda|rope", "TOTAL_BODY"), (r"core", "CORE")]


def step_type(k: str) -> dict:
    i, key, o = STEP[k]
    return {"stepTypeId": i, "stepTypeKey": key, "displayOrder": o}


def cond(k: str) -> dict:
    i, key, o = COND[k]
    return {"conditionTypeId": i, "conditionTypeKey": key, "displayOrder": o, "displayable": True}


def secs(txt: str) -> float | None:
    """Tiempo en un texto: 3:40, 1:06, 66", 30", 4 min, 90 s, 15'."""
    t = (txt or "").replace("’", "'").replace("″", '"').replace("“", '"').replace("”", '"')
    if m := re.search(r"(\d+):(\d{2})(?![\d:])", t):
        return int(m[1]) * 60 + int(m[2])
    if m := re.search(r"(\d+(?:[.,]\d+)?)\s*(?:\"|s\b|seg)", t):
        return float(m[1].replace(",", "."))
    if m := re.search(r"(\d+(?:[.,]\d+)?)\s*(?:min|')", t):
        return float(m[1].replace(",", ".")) * 60
    return None


def meters(txt: str) -> float | None:
    t = txt or ""
    if m := re.search(r"(\d+(?:[.,]\d+)?)\s*km\b", t):
        return float(m[1].replace(",", ".")) * 1000
    if m := re.search(r"(\d{2,5})\s*m\b", t):
        return float(m[1])
    return None


def times(txt: str) -> tuple[int, str] | None:
    """«3 × 80 m» → (3, «80 m»)."""
    if m := re.match(r"\s*(\d+)\s*[×xX]\s*(.+)", txt or ""):
        return int(m[1]), m[2]
    return None


class Builder:
    def __init__(self) -> None:
        self.order = 0
        self.child = 0

    def next(self) -> int:
        self.order += 1
        return self.order

    def exe(self, kind: str, end: str, value: float | None, desc: str, target: dict | None = None, extra: dict | None = None) -> dict:
        s = {"type": "ExecutableStepDTO", "stepOrder": self.next(), "stepType": step_type(kind), "endCondition": cond(end),
             "targetType": NO_TARGET, "description": desc[:500] if desc else None}
        if value is not None and end != "lap":
            s["endConditionValue"] = float(value)
        if target:
            s.update(target)
        if extra:
            s.update(extra)
        return {k: v for k, v in s.items() if v is not None}

    def repeat(self, n: int, steps_fn) -> dict:
        self.child += 1
        cid, order = self.child, self.next()
        inner = steps_fn()
        for st in inner:
            st["childStepId"] = cid
        return {"type": "RepeatGroupDTO", "stepOrder": order, "stepType": step_type("repeat"), "childStepId": cid, "numberOfIterations": int(n),
                "endCondition": cond("iterations"), "endConditionValue": float(n), "smartRepeat": False, "workoutSteps": inner}


def pace_target(dist: float | None, t: float | None) -> dict | None:
    if not dist or not t or t <= 0:
        return None
    v = dist / t  # m/s; rango ±3 %
    return {"targetType": PACE, "targetValueOne": round(v * 0.97, 4), "targetValueTwo": round(v * 1.03, 4)}


def kind_of_block(title: str) -> str:
    t = (title or "").lower()
    if "calentamiento" in t:
        return "warmup"
    if "calma" in t or "enfriamiento" in t:
        return "cooldown"
    return "interval"


def sport_of(s: dict) -> str:
    t, n = (s.get("type") or "").lower(), (s.get("name") or "").lower()
    if t in ("running", "track_running") or re.match(r"(pista|rodaje|carrera|control · 1500|fondo)", n):
        return "running"
    if t == "cycling" or n.startswith("bici"):
        return "cycling"
    if t == "swimming" or n.startswith("nata"):
        return "swimming"
    if t == "strength_training" or n.startswith(("gimnasio", "fuerza")):
        return "strength"
    return "other"


def endurance_steps(b: Builder, kind: str, x: dict) -> list[dict]:
    name, dose, rest = x.get("name") or "", x.get("dose") or "", x.get("rest") or ""
    desc = " · ".join(p for p in [name, dose] if p)
    rep = times(dose) or times(name)
    out: list[dict] = []
    if rep and not meters(name):
        n, what = rep
        dist, tt = meters(what), secs(what.split("·")[0].replace(str(int(meters(what) or 0)) + " m", ""))
        def inner() -> list[dict]:
            st = [b.exe(kind, "distance" if dist else "lap", dist, desc, pace_target(dist, tt) if kind == "interval" else None)]
            r = secs(rest)
            if rest:
                st.append(b.exe("recovery", "time" if r else "lap", r, rest))
            return st
        return [b.repeat(n, inner)]
    dist = meters(name) or meters(dose)
    # Ritmo en rango escrito como «a 5:40–6:20 /km»: objetivo de ritmo en el reloj (y no se confunde con la duración).
    rng = re.search(r"(\d+):(\d{2})\s*[–-]\s*(\d+):(\d{2})\s*/\s*km", dose)
    if rng:
        slow, fast = int(rng[3]) * 60 + int(rng[4]), int(rng[1]) * 60 + int(rng[2])
        lo, hi = sorted([fast, slow])
        tgt = {"targetType": PACE, "targetValueOne": round(1000 / hi, 4), "targetValueTwo": round(1000 / lo, 4)}
        t = secs(dose[:rng.start()] + dose[rng.end():])
        out.append(b.exe(kind, "distance" if dist else "time" if t else "lap", dist or t, desc, tgt))
        if rest:
            r = secs(rest)
            out.append(b.exe("recovery", "time" if r else "lap", r, rest))
        return out
    t = secs(dose.split("(")[0])
    if dist:
        tgt = pace_target(dist, t) if kind == "interval" and t else None
        out.append(b.exe(kind, "distance", dist, desc, tgt))
    elif t:
        out.append(b.exe(kind, "time", t, desc))
    else:
        out.append(b.exe(kind, "lap", None, desc))
    if rest:
        r = secs(rest)
        out.append(b.exe("recovery", "time" if r else "lap", r, rest))
    return out


def strength_steps(b: Builder, kind: str, x: dict) -> list[dict]:
    name, dose, rest = x.get("name") or "", x.get("dose") or "", x.get("rest") or ""
    desc = " · ".join(p for p in [name, dose] if p)
    cat = next((c for pat, c in CATS if re.search(pat, name, re.I)), None)
    out: list[dict] = []
    reps = re.search(r"(\d+)\s*reps?\b", dose, re.I)
    kg = re.search(r"(\d+(?:[.,]\d+)?)\s*kg", dose, re.I)
    t = secs(dose) if not reps else None
    extra: dict[str, Any] = {}
    if cat and kind == "interval":
        extra.update({"category": cat, "exerciseName": ""})
        if kg:
            extra.update({"weightValue": float(kg[1].replace(",", ".")) * 1000, "weightUnit": KG})
    if kind == "interval" and reps:
        out.append(b.exe("interval", "reps", int(reps[1]), desc, extra=extra))
    elif t:
        out.append(b.exe(kind, "time", t, desc, extra=extra))
    else:
        out.append(b.exe(kind, "lap", None, desc, extra=extra))
    if rest:
        r = secs(rest)
        out.append(b.exe("rest", "time" if r else "lap", r, rest))
    return out


def to_workout(s: dict) -> dict:
    sport = sport_of(s)
    b = Builder()
    fn = strength_steps if sport == "strength" else endurance_steps
    steps: list[dict] = []
    for blk in s.get("blocks") or []:
        kind = kind_of_block(blk.get("title", ""))
        exs = [x for x in blk.get("exercises") or [] if x.get("name") or x.get("dose")]
        if not exs:
            continue
        rounds = max(1, int(blk.get("rounds") or 1))
        if rounds > 1:
            steps.append(b.repeat(rounds, lambda exs=exs, kind=kind: [st for x in exs for st in fn(b, kind, x)]))
        else:
            for x in exs:
                steps.extend(fn(b, kind, x))
    if not steps:  # sesión sin bloques: un paso con su duración o con el botón Lap
        m = s.get("minutes")
        steps.append(b.exe("interval", "time" if m else "lap", (m or 0) * 60 or None, s.get("name") or ""))
    name = (s.get("name") or "Sesión de Sensei")[:80]
    est = int((s.get("minutes") or 0) * 60) or None
    w = {"workoutName": name, "sportType": SPORT[sport], "description": ((s.get("notes") or "") + "\nCreado por Sensei.").strip()[:1000],
         "workoutSegments": [{"segmentOrder": 1, "sportType": SPORT[sport], "workoutSteps": steps}]}
    if est:
        w["estimatedDurationInSecs"] = est
    return w
