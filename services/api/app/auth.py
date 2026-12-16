from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
from typing import Any

from fastapi import Cookie, HTTPException

ORGANIZATION_ID = "hr-challenge"
RECRUITER_ROLE = "reclutador"
SECRET = os.environ.get("SESSION_SECRET", "sazon-session")


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _b64url_decode(raw: str) -> bytes:
    padded = raw + "=" * (-len(raw) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def _mac(payload: str) -> str:
    digest = hmac.new(SECRET.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).digest()
    return digest.hex()


def decode_session(cookie: str | None) -> dict[str, Any] | None:
    if not cookie or "." not in cookie:
        return None
    payload, mac = cookie.split(".", 1)
    if not payload or not mac or not hmac.compare_digest(_mac(payload), mac):
        return None
    try:
        data = json.loads(_b64url_decode(payload).decode("utf-8"))
    except Exception:
        return None
    if not data.get("uid") or not data.get("email"):
        return None
    return {
        "uid": data["uid"],
        "email": data["email"],
        "name": data.get("name") or data["email"],
        "organizationId": data.get("organizationId") or ORGANIZATION_ID,
        "photoURL": data.get("photoURL") or None,
        "role": data.get("role") or RECRUITER_ROLE,
    }


def require_session(hr_session: str | None = Cookie(default=None)) -> dict[str, Any]:
    session = decode_session(hr_session)
    if not session:
        raise HTTPException(status_code=401, detail={"error": "auth"})
    return session
