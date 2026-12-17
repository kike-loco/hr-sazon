from __future__ import annotations

import json
import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

STORE_PATH = Path(os.environ.get("STORE_PATH", "data/store.json"))
JOBS_PATH = Path(os.environ.get("JOBS_PATH", "data/jobs.json"))
PREFILLS_PATH = Path(os.environ.get("PREFILLS_PATH", "data/prefills.json"))
ORGANIZATION_ID = "hr-challenge"

SCREENING_FIELDS = [
    "firstName",
    "lastName",
    "email",
    "hasLicense",
    "idDocumentType",
    "city",
    "availability",
    "schedule",
    "experience",
    "startDate",
    "noticePeriodDays",
    "cv",
]
LOCKED_REQUIRED_FIELDS = ["firstName", "lastName"]

EMPLOYMENT_TYPES = ("full-time", "part-time", "contract", "temporary", "internship")
EMPLOYMENT_TYPE_ALIASES = {
    "full-time": "full-time",
    "full_time": "full-time",
    "fulltime": "full-time",
    "tiempo completo": "full-time",
    "tiempo-completo": "full-time",
    "part-time": "part-time",
    "part_time": "part-time",
    "parttime": "part-time",
    "tiempo parcial": "part-time",
    "medio tiempo": "part-time",
    "contract": "contract",
    "contrato": "contract",
    "contractor": "contract",
    "temporary": "temporary",
    "temporal": "temporary",
    "temp": "temporary",
    "internship": "internship",
    "intern": "internship",
    "practicas": "internship",
    "prácticas": "internship",
}

STATUSES_NEED_JOB = {
    "interested",
    "screening",
    "hr_interview",
    "technical_interview",
    "final_interview",
    "offer",
    "hired",
}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _read_json(path: Path, key: str) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    try:
        body = json.loads(path.read_text("utf-8"))
        rows = body.get(key, [])
        return rows if isinstance(rows, list) else []
    except Exception:
        return []


def _write_json(path: Path, key: str, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({key: rows}, indent=2) + "\n", "utf-8")


def list_candidates(recruiter_id: str) -> list[dict[str, Any]]:
    rows = _read_json(STORE_PATH, "candidates")
    owned = [c for c in rows if c.get("recruiterId") == recruiter_id]
    return sorted(owned, key=lambda c: c.get("updatedAt", ""), reverse=True)


def get_candidate(candidate_id: str) -> dict[str, Any] | None:
    for row in _read_json(STORE_PATH, "candidates"):
        if row.get("id") == candidate_id:
            return row
    return None


def by_token(token: str) -> dict[str, Any] | None:
    for row in _read_json(STORE_PATH, "candidates"):
        if row.get("token") == token:
            return row
    return None


def save_candidate(candidate: dict[str, Any]) -> dict[str, Any]:
    rows = _read_json(STORE_PATH, "candidates")
    for index, row in enumerate(rows):
        if row.get("id") == candidate["id"]:
            rows[index] = candidate
            _write_json(STORE_PATH, "candidates", rows)
            return candidate
    rows.append(candidate)
    _write_json(STORE_PATH, "candidates", rows)
    return candidate


def normalize_phone(raw: str) -> str | None:
    digits = re.sub(r"\D+", "", raw or "")
    if not digits:
        return None
    # Mexico mobiles: 52 + 10 national digits → WhatsApp 521…
    if digits.startswith("52") and len(digits) == 12 and digits[2] != "1":
        digits = f"521{digits[2:]}"
    if len(digits) < 8 or len(digits) > 15:
        return None
    return f"+{digits}"


def blank_profile() -> dict[str, Any]:
    return {"attempts": {}}


def create_candidate(
    *,
    channel: str,
    phone: str | None,
    owner: dict[str, Any],
    profile: dict[str, Any] | None = None,
    status: str = "sourcing",
) -> dict[str, Any]:
    now = _now()
    candidate = {
        "id": str(uuid.uuid4()),
        "clientSlug": "grupo-sazon",
        "organizationId": owner.get("organizationId") or ORGANIZATION_ID,
        "recruiterId": owner["uid"],
        "invitedBy": {
            "uid": owner["uid"],
            "email": owner["email"],
            "name": owner.get("name") or owner["email"],
        },
        "channel": channel,
        "language": "es",
        "status": status,
        "profile": profile or blank_profile(),
        "messages": [],
        "token": uuid.uuid4().hex + uuid.uuid4().hex[:8],
        "tokenActive": True,
        "cadenceSalt": 1,
        "pendingConfirm": None,
        "awaiting": "fullName",
        "summary": (profile or {}).get("fullName") or "",
        "slots": [],
        "emotion": "neutral",
        "nudgeSent": False,
        "createdAt": now,
        "updatedAt": now,
    }
    if phone:
        candidate["phone"] = phone
    return save_candidate(candidate)


def create_manual(first_name: str, last_name: str, email: str, phone: str | None, owner: dict[str, Any]) -> dict[str, Any] | None:
    first_name = first_name.strip()
    last_name = last_name.strip()
    email = email.strip()
    if not first_name or not last_name or not email:
        return None
    normalized = normalize_phone(phone) if phone and phone.strip() else None
    if phone and phone.strip() and not normalized:
        return None
    full_name = f"{first_name} {last_name}".strip()
    profile = {
        **blank_profile(),
        "firstName": first_name,
        "lastName": last_name,
        "fullName": full_name,
        "email": email,
    }
    return create_candidate(
        channel="whatsapp" if normalized else "web",
        phone=normalized,
        owner=owner,
        profile=profile,
        status="sourcing",
    )


def invite(phone: str, owner: dict[str, Any]) -> dict[str, Any] | None:
    normalized = normalize_phone(phone)
    if not normalized:
        return None
    rows = _read_json(STORE_PATH, "candidates")
    existing = next((c for c in rows if c.get("phone") == normalized), None)
    if existing:
        existing["channel"] = "whatsapp"
        existing["phone"] = normalized
        existing["invitedBy"] = {
            "uid": owner["uid"],
            "email": owner["email"],
            "name": owner.get("name") or owner["email"],
        }
        existing["recruiterId"] = owner["uid"]
        existing["organizationId"] = ORGANIZATION_ID
        existing["invitePending"] = False
        existing["updatedAt"] = _now()
        return save_candidate(existing)
    return create_candidate(channel="whatsapp", phone=normalized, owner=owner, status="sourcing")


def apply_profile_form(candidate: dict[str, Any], form: dict[str, Any]) -> dict[str, Any]:
    if not candidate.get("tokenActive"):
        return candidate
    base_profile = dict(candidate.get("profile") or {})
    attempts = dict(base_profile.get("attempts") or {})
    profile = {**base_profile, **form}
    profile["attempts"] = attempts
    first = (form.get("firstName") or profile.get("firstName") or "").strip()
    last = (form.get("lastName") or profile.get("lastName") or "").strip()
    if first or last or form.get("fullName"):
        if first or last:
            profile["firstName"] = first or None
            profile["lastName"] = last or None
            profile["fullName"] = f"{first} {last}".strip() or None
        elif isinstance(form.get("fullName"), str):
            full = form["fullName"].strip()
            parts = full.split()
            profile["fullName"] = full or None
            profile["firstName"] = parts[0] if parts else None
            profile["lastName"] = " ".join(parts[1:]) if len(parts) > 1 else None
    if isinstance(form.get("email"), str):
        profile["email"] = form["email"].strip() or None
    if isinstance(form.get("notes"), str):
        profile["notes"] = form["notes"].strip() or None
    if "idDocumentType" in form:
        profile["idDocumentType"] = form.get("idDocumentType")
    if "noticePeriodDays" in form:
        try:
            profile["noticePeriodDays"] = int(form["noticePeriodDays"])
        except Exception:
            profile["noticePeriodDays"] = None
    if "hasLicense" in form:
        profile["hasLicense"] = bool(form["hasLicense"])
    if form.get("city"):
        profile["city"] = str(form["city"]).strip()
        # Zone parity: treat known service cities as in-zone loosely.
        profile["cityInZone"] = True
    if form.get("availability"):
        profile["availability"] = form["availability"]
    if form.get("schedule"):
        profile["schedule"] = form["schedule"]
    if "experienceYears" in form:
        try:
            profile["experienceYears"] = float(form["experienceYears"])
        except Exception:
            profile["experienceYears"] = 0
    if isinstance(form.get("platforms"), list):
        profile["platforms"] = [str(p).strip() for p in form["platforms"] if str(p).strip()]
    if form.get("startDate"):
        profile["startDate"] = form["startDate"]

    next_row = {**candidate, "profile": profile, "updatedAt": _now()}
    if profile.get("hasLicense") is False:
        next_row["status"] = "rejected"
        next_row["reason"] = "no_license"
    elif profile.get("city") and profile.get("cityInZone") is False:
        next_row["status"] = "rejected"
        next_row["reason"] = "out_of_zone"
    elif (
        profile.get("fullName")
        and profile.get("email")
        and profile.get("hasLicense")
        and profile.get("idDocumentType")
        and profile.get("city")
        and profile.get("availability")
        and profile.get("schedule")
        and profile.get("experienceYears") is not None
        and profile.get("startDate")
        and profile.get("noticePeriodDays") is not None
        and profile.get("cityInZone")
    ):
        next_row["status"] = "hr_interview"
        next_row["score"] = 50
        next_row["slots"] = []
    next_row["summary"] = profile.get("fullName") or next_row.get("summary") or ""
    return save_candidate(next_row)


def move_candidate(candidate_id: str, status: str, manual_reason: str | None = None) -> tuple[dict[str, Any] | None, str | None]:
    candidate = get_candidate(candidate_id)
    if not candidate:
        return None, "missing"
    if status in STATUSES_NEED_JOB and not (candidate.get("jobId") or "").strip():
        return None, "job"
    next_row = {
        **candidate,
        "status": status,
        "updatedAt": _now(),
    }
    if manual_reason:
        next_row["manualReason"] = manual_reason
    if status == "rejected":
        next_row["reason"] = manual_reason or candidate.get("reason") or "manual"
    return save_candidate(next_row), None


def normalize_required_fields(raw: Any) -> list[str]:
    chosen = set(LOCKED_REQUIRED_FIELDS)
    if isinstance(raw, list):
        for item in raw:
            if item in SCREENING_FIELDS:
                chosen.add(str(item))
    return [field for field in SCREENING_FIELDS if field in chosen]


def normalize_employment_type(raw: Any) -> str:
    if not isinstance(raw, str):
        return ""
    key = raw.strip().lower()
    if not key:
        return ""
    return EMPLOYMENT_TYPE_ALIASES.get(key, "")


def is_employment_type_input(raw: Any) -> bool:
    if raw is None:
        return True
    if not isinstance(raw, str):
        return False
    trimmed = raw.strip()
    return trimmed == "" or bool(normalize_employment_type(trimmed))


def list_jobs() -> list[dict[str, Any]]:
    rows = _read_json(JOBS_PATH, "jobs")
    dirty = False
    for row in rows:
        if not isinstance(row, dict):
            continue
        next_type = normalize_employment_type(row.get("employmentType"))
        if next_type and next_type not in EMPLOYMENT_TYPES:
            next_type = ""
        if row.get("employmentType") != next_type:
            dirty = True
        row["requiredFields"] = normalize_required_fields(row.get("requiredFields"))
        row["employmentType"] = next_type
        if row.get("status") not in {"open", "filled", "closed", "on_hold"}:
            row["status"] = "open"
    if dirty:
        _write_json(JOBS_PATH, "jobs", rows)
    return rows


def get_job(job_id: str) -> dict[str, Any] | None:
    wanted = (job_id or "").strip()
    if not wanted:
        return None
    for row in list_jobs():
        if row.get("id") == wanted:
            return row
    return None


def job_fields(payload: dict[str, Any], current: dict[str, Any] | None = None) -> dict[str, Any] | None:
    base = current or {}
    title = str(payload.get("title") if "title" in payload else base.get("title") or "").strip()
    jd_url = str(payload.get("jdUrl") if "jdUrl" in payload else base.get("jdUrl") or "").strip()
    contact = str(payload.get("contact") if "contact" in payload else base.get("contact") or "").strip()
    if not title or not jd_url or not contact:
        return None
    status = payload.get("status") if "status" in payload else base.get("status") or "open"
    if status not in {"open", "filled", "closed", "on_hold"}:
        status = "open"
    required = payload.get("requiredFields") if "requiredFields" in payload else base.get("requiredFields")
    employment_raw = payload.get("employmentType") if "employmentType" in payload else base.get("employmentType") or ""
    if not is_employment_type_input(employment_raw):
        return None
    return {
        "title": title,
        "jdUrl": jd_url,
        "contact": contact,
        "location": str(payload.get("location") if "location" in payload else base.get("location") or "").strip(),
        "employmentType": normalize_employment_type(employment_raw),
        "notes": str(payload.get("notes") if "notes" in payload else base.get("notes") or "").strip(),
        "status": status,
        "requiredFields": normalize_required_fields(required),
    }


def create_job(payload: dict[str, Any]) -> dict[str, Any] | None:
    fields = job_fields(payload)
    if not fields:
        return None
    job = {"id": str(uuid.uuid4()), **fields, "updatedAt": _now()}
    rows = list_jobs()
    rows.append(job)
    _write_json(JOBS_PATH, "jobs", rows)
    return job


def update_job(job_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
    rows = list_jobs()
    for index, row in enumerate(rows):
        if row.get("id") != job_id:
            continue
        fields = job_fields(payload, row)
        if not fields:
            return None
        next_row = {**row, **fields, "updatedAt": _now()}
        rows[index] = next_row
        _write_json(JOBS_PATH, "jobs", rows)
        return next_row
    return None


def delete_job(job_id: str) -> bool:
    rows = list_jobs()
    next_rows = [row for row in rows if row.get("id") != job_id]
    if len(next_rows) == len(rows):
        return False
    _write_json(JOBS_PATH, "jobs", next_rows)
    return True


def candidate_required_fields(candidate: dict[str, Any]) -> list[str]:
    raw = candidate.get("requiredFields")
    if isinstance(raw, list):
        return normalize_required_fields(raw)
    job = get_job(str(candidate.get("jobId") or ""))
    return normalize_required_fields(job.get("requiredFields") if job else [])


def list_prefills() -> list[dict[str, Any]]:
    return _read_json(PREFILLS_PATH, "prefills")
