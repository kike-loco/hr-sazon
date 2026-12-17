from __future__ import annotations

import os
from typing import Any

import httpx
from fastapi import Cookie, Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .auth import require_session
from . import store

app = FastAPI(title="HR-Sazón API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

AGENT_URL = os.environ.get("AGENT_URL") or os.environ.get("MASTRA_URL") or ""
PUBLIC_ORIGIN = os.environ.get("PUBLIC_ORIGIN", "http://127.0.0.1:3010")


@app.get("/health")
def health() -> dict[str, Any]:
    return {"ok": True, "service": "sazon-hr-api"}


@app.get("/api/candidates")
def candidates_list(session: dict[str, Any] = Depends(require_session)) -> dict[str, Any]:
    return {"candidates": store.list_candidates(session["uid"])}


class CreateBody(BaseModel):
    firstName: str = ""
    lastName: str = ""
    email: str = ""
    phone: str | None = None


@app.post("/api/candidates")
def candidates_create(body: CreateBody, session: dict[str, Any] = Depends(require_session)) -> dict[str, Any]:
    candidate = store.create_manual(body.firstName, body.lastName, body.email, body.phone, session)
    if not candidate:
        raise HTTPException(status_code=400, detail={"error": "fields"})
    return {"candidate": candidate}


@app.get("/api/candidates/{candidate_id}")
def candidates_get(candidate_id: str, session: dict[str, Any] = Depends(require_session)) -> dict[str, Any]:
    candidate = store.get_candidate(candidate_id)
    if not candidate or candidate.get("recruiterId") != session["uid"]:
        raise HTTPException(status_code=404, detail={"error": "missing"})
    return {"candidate": candidate}


class PatchBody(BaseModel):
    status: str | None = None
    manualReason: str | None = None
    jobId: str | None = None
    firstName: str | None = None
    lastName: str | None = None
    notes: str | None = None
    salaryExpectation: float | int | str | None = None
    salaryCurrency: str | None = None
    requiredFields: list[str] | None = None


@app.patch("/api/candidates/{candidate_id}")
def candidates_patch(
    candidate_id: str,
    body: PatchBody,
    session: dict[str, Any] = Depends(require_session),
) -> dict[str, Any]:
    candidate = store.get_candidate(candidate_id)
    if not candidate or candidate.get("recruiterId") != session["uid"]:
        raise HTTPException(status_code=404, detail={"error": "missing"})

    data = body.model_dump(exclude_unset=True)
    if "jobId" in data and body.status is None and body.firstName is None and body.lastName is None and body.notes is None and "requiredFields" not in data:
        job_id = data.get("jobId")
        previous = str(candidate.get("jobId") or "")
        if job_id is None or job_id == "":
            candidate.pop("jobId", None)
            candidate.pop("requiredFields", None)
        else:
            job = store.get_job(str(job_id))
            if not job and previous != str(job_id):
                raise HTTPException(status_code=400, detail={"error": "job_unavailable"})
            if job and job.get("status") not in {None, "open"} and previous != str(job_id):
                raise HTTPException(status_code=400, detail={"error": "job_unavailable"})
            candidate["jobId"] = str(job_id)
            if previous != str(job_id) or not isinstance(candidate.get("requiredFields"), list):
                candidate["requiredFields"] = store.normalize_required_fields(
                    job.get("requiredFields") if job else []
                )
                candidate["seenRequiredFields"] = []
        candidate["updatedAt"] = store._now()
        return {"candidate": store.save_candidate(candidate)}

    if "requiredFields" in data and body.status is None and body.firstName is None and body.lastName is None and body.notes is None:
        if "jobId" in data:
            job_id = data.get("jobId")
            if job_id is None or job_id == "":
                candidate.pop("jobId", None)
                candidate.pop("requiredFields", None)
            else:
                candidate["jobId"] = str(job_id)
        if not str(candidate.get("jobId") or "").strip():
            raise HTTPException(status_code=400, detail={"error": "job"})
        candidate["requiredFields"] = store.normalize_required_fields(data.get("requiredFields"))
        candidate["seenRequiredFields"] = []
        candidate["updatedAt"] = store._now()
        return {"candidate": store.save_candidate(candidate)}

    if body.status:
        moved, err = store.move_candidate(candidate_id, body.status, body.manualReason)
        if err == "missing":
            raise HTTPException(status_code=404, detail={"error": "missing"})
        if err == "job":
            raise HTTPException(status_code=400, detail={"error": "job"})
        return {"candidate": moved}

    profile = dict(candidate.get("profile") or {})
    if body.firstName is not None:
        profile["firstName"] = body.firstName
    if body.lastName is not None:
        profile["lastName"] = body.lastName
    if body.notes is not None:
        profile["notes"] = body.notes
    if body.salaryExpectation is not None:
        try:
            profile["salaryExpectation"] = float(body.salaryExpectation)
        except Exception:
            profile.pop("salaryExpectation", None)
    if body.salaryCurrency is not None:
        profile["salaryCurrency"] = body.salaryCurrency
    first = (profile.get("firstName") or "").strip()
    last = (profile.get("lastName") or "").strip()
    if first or last:
        profile["fullName"] = f"{first} {last}".strip()
    candidate["profile"] = profile
    candidate["summary"] = profile.get("fullName") or candidate.get("summary") or ""
    candidate["updatedAt"] = store._now()
    return {"candidate": store.save_candidate(candidate)}


class InviteBody(BaseModel):
    phone: str = ""


@app.post("/api/invite")
def invite(body: InviteBody, session: dict[str, Any] = Depends(require_session)) -> dict[str, Any]:
    candidate = store.invite(body.phone, session)
    if not candidate:
        raise HTTPException(status_code=400, detail={"error": "phone"})
    return {"candidate": candidate, "sent": True, "pending": candidate.get("invitePending") is True}


@app.get("/api/perfil")
def perfil_get(t: str = "") -> dict[str, Any]:
    if not t:
        raise HTTPException(status_code=404, detail={"error": "missing"})
    candidate = store.by_token(t)
    if not candidate or not candidate.get("tokenActive"):
        raise HTTPException(status_code=404, detail={"error": "missing"})
    return {
        "profile": candidate.get("profile"),
        "status": candidate.get("status"),
        "summary": candidate.get("summary"),
    }


class PerfilBody(BaseModel):
    token: str = ""
    profile: dict[str, Any] = Field(default_factory=dict)


@app.post("/api/perfil")
def perfil_post(body: PerfilBody) -> dict[str, Any]:
    if not body.token:
        raise HTTPException(status_code=404, detail={"error": "missing"})
    candidate = store.by_token(body.token)
    if not candidate:
        raise HTTPException(status_code=404, detail={"error": "missing"})
    if not candidate.get("tokenActive"):
        raise HTTPException(status_code=404, detail={"error": "missing"})
    saved = store.apply_profile_form(candidate, body.profile)
    return {"status": saved.get("status"), "summary": saved.get("summary")}


@app.get("/api/jobs")
def jobs_list(session: dict[str, Any] = Depends(require_session)) -> dict[str, Any]:
    return {"jobs": store.list_jobs()}


@app.post("/api/jobs")
async def jobs_create(request: Request, session: dict[str, Any] = Depends(require_session)) -> dict[str, Any]:
    payload = await request.json()
    body = payload if isinstance(payload, dict) else {}
    if "employmentType" in body and not store.is_employment_type_input(body.get("employmentType")):
        raise HTTPException(status_code=400, detail={"error": "employmentType"})
    job = store.create_job(body)
    if not job:
        raise HTTPException(status_code=400, detail={"error": "fields"})
    return {"job": job}


@app.patch("/api/jobs/{job_id}")
async def jobs_patch(job_id: str, request: Request, session: dict[str, Any] = Depends(require_session)) -> dict[str, Any]:
    payload = await request.json()
    body = payload if isinstance(payload, dict) else {}
    if "employmentType" in body and not store.is_employment_type_input(body.get("employmentType")):
        raise HTTPException(status_code=400, detail={"error": "employmentType"})
    job = store.update_job(job_id, body)
    if not job:
        raise HTTPException(status_code=404, detail={"error": "missing"})
    return {"job": job}


@app.delete("/api/jobs/{job_id}")
def jobs_delete(job_id: str, session: dict[str, Any] = Depends(require_session)) -> dict[str, Any]:
    if not store.delete_job(job_id):
        raise HTTPException(status_code=404, detail={"error": "missing"})
    return {"ok": True}


@app.get("/api/prefills")
def prefills_list(session: dict[str, Any] = Depends(require_session)) -> dict[str, Any]:
    return {"prefills": store.list_prefills()}


class ChatBody(BaseModel):
    id: str | None = None
    text: str = ""
    phone: str | None = None


@app.post("/api/chat")
async def chat(body: ChatBody, session: dict[str, Any] = Depends(require_session)) -> dict[str, Any]:
    candidate = store.get_candidate(body.id) if body.id else None
    if not candidate:
        candidate = store.create_candidate(channel="web", phone=body.phone, owner=session, status="screening")
    if not AGENT_URL:
        candidate["messages"] = list(candidate.get("messages") or []) + [
            {"role": "user", "body": body.text, "at": store._now()},
            {"role": "assistant", "body": "recibido", "at": store._now()},
        ]
        candidate["updatedAt"] = store._now()
        return {"candidate": store.save_candidate(candidate)}
    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.post(
            f"{AGENT_URL.rstrip('/')}/turn",
            json={
                "candidate": candidate,
                "text": body.text,
                "origin": PUBLIC_ORIGIN,
                "jobRequiredFields": store.candidate_required_fields(candidate),
            },
        )
        if response.status_code >= 400:
            raise HTTPException(status_code=502, detail={"error": "agent"})
        payload = response.json()
        saved = store.save_candidate(payload["candidate"])
        return {"candidate": saved, "cadence": payload.get("cadence"), "trace": payload.get("trace")}


# Cookie dependency re-export for FastAPI OpenAPI friendliness
@app.get("/api/session-check")
def session_check(hr_session: str | None = Cookie(default=None)) -> dict[str, Any]:
    from .auth import decode_session

    session = decode_session(hr_session)
    if not session:
        raise HTTPException(status_code=401, detail={"error": "auth"})
    return {"session": session}
