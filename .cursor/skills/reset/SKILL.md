---
name: reset
description: Use when the user asks to reset production, wipe prod, or clear HR Sazón sessions, records, candidates, jobs, or WhatsApp pairings while keeping prefilled messages.
---

# Reset

Production reset for this repo only. Clears login sessions, WhatsApp sessions, candidate records, jobs, and stored calendar credentials. Keeps every prefilled message.

## When to use

- The user says reset, wipe, limpia prod, elimina sesiones, registros, candidatos, or jobs.
- Default target is production: `https://hr-sazon.raggen.ai` on `oracle-a1`.

Do not use this skill for a localhost-only cleanup, a single candidate delete, or a code deploy.

## Run

From the repo root:

```bash
bash .cursor/skills/reset/scripts/reset-prod.sh --dry-run
bash .cursor/skills/reset/scripts/reset-prod.sh --yes
```

1. Run `--dry-run` first and quote the inventory.
2. Run `--yes` only when the user explicitly asked to reset or wipe production.
3. Do not invent a second wipe procedure. The script is the procedure.
4. Never print `SESSION_SECRET`, Dgraph passwords, WhatsApp tokens, or Google access tokens.

## What the wipe keeps and removes

Keep:

- `/app/apps/web/data/prefills.json` and API `/data/prefills.json`, including legacy statuses such as `contacted` and `hiring_manager`
- The `web_data` mount at `/app/apps/web/data`. Without it, a web recreate restores the image seed of demo candidates and jobs.

Remove:

- Login cookies, by rotating `SESSION_SECRET` in `/opt/hr-assist/.env` and recreating `web` and `api`
- WhatsApp auth on volume `sazon-hr_wa_auth`
- Candidates in the Next files, the API store, and Dgraph
- Jobs in the Next files and the API store
- Local CV files under `/app/apps/web/public/uploads/cvs`
- Firebase Storage objects under `cvs/` when the service account is present
- `google-creds.json` and Dgraph `GoogleCred` rows

Leave Firebase user accounts in place. Recruiters sign in again with Google.

## After the script

- Do not call authenticated `/api/wa/status`. That call creates a new WhatsApp session.
- If the script reports Firebase Storage as unverified, say so. Do not claim those CVs were deleted.
- Live `/api/prefills` can return fewer rows than the file because the running build hides statuses outside the current enum. Report both counts. A lower API count is not a deletion.
- Public checks must be fresh: login `200`, `/candidatos`, `/jobs`, and `/prefills` redirect to `/login`, unauthenticated APIs `401`.
- If Chrome is already running and a window exists, read `~/.cursor/skills/chrome-applescript/SKILL.md` and confirm the existing production tab lands on Google login. Do not launch Chrome.
- If Vercel still has the previous `SESSION_SECRET`, say the host was rotated and the Vercel catalog was not. Do not pull Vercel env over `/opt/hr-assist/.env` until that catalog secret matches.

## Report

Reply in the user's language with the probed counts: candidates, jobs, WhatsApp sessions, prefills on disk, prefills returned by the API, and whether old cookies now get `401`.
