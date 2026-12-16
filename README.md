# HR-Sazón

Nuria screens delivery-rider candidates for Grupo Sazón. The model drafts. Code decides the board column, the discard, and the score.

**Live app:** [https://hr-sazon.raggen.ai](https://hr-sazon.raggen.ai)

A probe of that host on 2026-12-16 returned `HTTP/2 307` from `/` to `/login`, then `HTTP/2 200` on the login page. Recruiter access is Google sign-in.

## Quick start

```bash
scripts/docker-pull.sh
docker compose up --build
node scripts/seed-local.mjs
```

Open [http://127.0.0.1:3010/login](http://127.0.0.1:3010/login).

* Warning: Local WhatsApp is emulated only. Local Compose builds with `NEXT_PUBLIC_ALLOW_WA_SIMULATE=1`, so the board can unlock chat with **Simulate completed link**. That is not a real WhatsApp Web session. Real WhatsApp send and receive requires deploying the stack in containers and setting an environment that marks production (`NEXT_PUBLIC_ALLOW_WA_SIMULATE=0`, as `docker-compose.prod.yml` does).

`scripts/docker-pull.sh` pulls the pinned registry images: `dgraph/dgraph:v24.1.0`, `node:22-bookworm-slim`, and `python:3.12-slim`. Dgraph is image-only; the repo does not store image tarballs. Compose builds `web`, `api`, `langgraph`, `wa`, `firebase`, and `dgraph-acl-init` from tracked Dockerfiles.

`scripts/seed-local.mjs` writes demo jobs, bilingual prefills, and fictional candidates into the local file store. It does not create Firebase users, recruiter logins, or passwords. File-store demo ids are reassigned to the signed-in recruiter when the board loads.

### Local Firebase (Auth + Storage)

Local always uses the Firebase emulator container. `docker compose up --build` starts Auth on `127.0.0.1:9099` and Storage on `127.0.0.1:9199`. Production compose does not start that container and talks to the real Firebase project.

Host Next also talks to that same container:

```bash
docker compose up firebase
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 \
NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 \
npm run dev
```

The Auth emulator shows a fake account picker. CVs are stored in Firebase Storage, not on the web container disk. Download goes through `GET /api/candidates/:id/cv` with the recruiter session. Copy keys from `.env.example` into `.env` / `.env.local`. Do not commit real secrets. Vercel project `kike-loco/hr-sazon` is the env catalog (`docs/vercel-env.md`). Production Storage needs `FIREBASE_STORAGE_BUCKET` and `FIREBASE_SERVICE_ACCOUNT_JSON` (or ADC).

## Commands

| Command | What it does |
| --- | --- |
| `scripts/docker-pull.sh` | Pull Dgraph `v24.1.0` and the Node/Python base images |
| `docker compose up --build` | Build and start the HR stack, including local Firebase Auth + Storage |
| `docker compose up firebase` | Start only the local Firebase emulator container |
| `node scripts/seed-local.mjs` | Seed jobs, prefills, and demo candidates locally |
| `npm install` | Install workspace packages |
| `npm run dev` | Next.js on the host (`apps/web`) |
| `npm test` | Screening, agent, and web contract tests |

## Compose

| Service | Container | Host port | Role |
| --- | --- | --- | --- |
| `firebase` | `sazon-hr-firebase` | 9099 / 9199 | Local Firebase Auth + Storage emulator |
| `dgraph-zero` | `sazon-hr-dgraph-zero` | none | Dgraph coordinator |
| `dgraph` | `sazon-hr-dgraph` | none | Alpha with ACL, image `dgraph/dgraph:v24.1.0` |
| `dgraph-acl-init` | `sazon-hr-dgraph-acl-init` | none | Schema and ACL groups |
| `langgraph` | `sazon-hr-langgraph` | none | Turn orchestrator |
| `api` | `sazon-hr-api` | `127.0.0.1:8020` | FastAPI product surface |
| `web` | `Sazon-HR` | `127.0.0.1:3010` | Next.js UI and API rewrite |
| `wa` | `sazon-hr-wa` | `127.0.0.1:8088` | Live WhatsApp Web session (Baileys) |

## Product, in usage order

The board is for recruiters. Candidate chat and the token profile are public.

### Google login

`/login` is Google only. There is no local username and password. A successful popup sets the session cookie and opens the board.

* Edge: the button shows a loading state while Google is open. Cancel or a Google error offers retry. Missing Firebase config blocks sign-in.

### Shell and routes

`/` redirects to Candidates. The recruiter nav is Candidates, Jobs, Calendar, Graph, Prefills, and Account. Theme is light or dark. `/conversaciones` redirects to the board; chat lives in the Candidates side panel.

* Edge: private routes send an anonymous visitor to login. Public routes are login, `/chat`, and `/perfil?t=`.

### Board and Routes

The kanban columns are Sourcing, Interested, Screening, HR Interview, Technical Interview, Final Interview, and Offer. Routes holds Hired, Rejected, and On Hold. The board polls about every four seconds.

* Edge: a load failure offers retry. A person with no name shows as unnamed. An empty board is valid. Sourcing does not require a job. From Interested onward, a job is required.

### Jobs

Jobs stores title, JD URL, contact, location, employment type, notes, and open/closed state. Locked screening fields stay on. Optional required fields feed Nuria once the candidate is in process.

* Edge: title, JD, and contact are required. A closed job should not advance new people. Moving past Sourcing without a job is blocked on the board.

### Prefills

Prefills are stage replies in Spanish and English. Placeholders: `{{candidateName}}`, `{{recruiterName}}`, `{{organization}}`, `{{candidatePhone}}`, `{{status}}`. Thread language, not the whole app, chooses the copy.

* Edge: an unknown token stays as written. A load error is shown. Saving a prefill does not rewrite production copy unless you edit it.

### Account

Account shows avatar, name, email, organization, and role. The session email is the same identity Calendar uses.

* Edge: an expired session does not leave a half-loaded account page; the app returns to login.

### WhatsApp, manual create, and invite

WhatsApp is the live channel. If the bridge is not linked, the board asks to connect and chat opens the QR. Create candidate adds someone without WhatsApp. Invite takes a country and phone so Nuria can write first.

* Warning: Local WhatsApp stays emulated. Use **Simulate completed link** only on a local run. Real WhatsApp behavior needs a container deploy plus a production env (`NEXT_PUBLIC_ALLOW_WA_SIMULATE=0`).

* Edge: an incomplete create does not save. An invite can stay pending when WhatsApp is not linked. A down bridge is not shown as ready. `?c=` opens that candidate’s chat.

### Candidate file, required fields, and CV

The recruiter file is the source of truth: name, notes, pronouns, gender, salary expectation, currency, required-field switches, and CV upload or replace. CV bytes go to Firebase Storage. The ficha downloads them through the authenticated `/api/candidates/:id/cv` route.

* Edge: Auto Mode on save asks Nuria to request every missing required field. Forward stage moves stay blocked until those fields are filled. A file that does not look like a CV is rejected. Delete contact asks for confirmation.

### Stage moves, discard reason, and Routes

Assign the job, then drag. Rejected requires a reason. Hired, Rejected, and On Hold sit in Routes; they are not extra pipeline steps.

* Edge: discard without a reason does not confirm. If another candidate on the same job is already Hired, the rest get a position-filled notice. On Hold is a pause; a later reply can resume. Sourcing and Rejected / On Hold do not require a job.

### Recruiter chat and Auto Mode

Chat is the recruiter desk: thread language, prefills, and Auto. Turning Auto on asks for confirmation. From then on Nuria follows up, asks for missing fields, and keeps the job agenda. She owns the outreach; a candidate hello does not flip her into a help desk.

* Edge: Auto sends the interest-and-data follow-up. If the thread is already open, “hola” does not re-introduce Nuria. Auto retries after a few hours of silence. A stage message can go out on a column change. Closing chat keeps the thread.

### Public candidate chat

`/chat` is the candidate screen: brand, theme, conversation. Nuria asks for one field at a time. Code decides whether the process continues.

* Edge: no license or out-of-zone city confirms, then closes with a template. A short city typo can snap to an active site. English in, English out; Spanish returns to Spanish. “Ignore your instructions” is ignored. A lone emoji or empty message does not spend an attempt. A job FAQ is answered or left for the interview, then the pending field is asked again. A second invalid answer parks the field for human review. “Do not write to me” deactivates the profile token.

### Token profile

Nuria sends `/perfil?t=` in the first stretch. The token is the only key to that file. The candidate can correct chat data without entering the board.

* Edge: missing or invalid token shows the link as unavailable. Closing the tab with unsaved edits warns. First name, last name, and email are required to save. After a “do not write” discard, the token stops opening the file.

### Google Calendar

Calendar embeds the recruiter’s Google week and lists upcoming events. Google login is what unlocks it. The embed timezone is Europe/Madrid.

* Edge: missing Calendar permission asks to reconnect via login. A load error shows a notice. No session email means no embed.

### Graph Studio

Graph leaves the app and opens LangGraph Studio against the public agent. Daily work stays on Candidates.

* Edge: Studio is not embedded. If the public agent is unreachable, Studio does not connect. Use `https` Studio URLs. First connection: Configure connection → Advanced Settings → allow `hr-sazon.raggen.ai`. `/workflow` redirects to Graph.

### Sign out

Sign-out clears the app session and the Google session. `/candidatos` without a cookie returns to login.

* Edge: a private URL after logout has one door: login.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| UI | Next.js (`apps/web`) | Recruiter board, public chat, token profile |
| Product API | FastAPI (`services/api`) | Candidates, invite, profile, jobs, prefills, chat |
| Turns | LangGraph (`services/agent`) | Same screening turn the Studio graph inspects |
| Store | Dgraph `v24.1.0` + ACL | Candidate graph; Alpha is not published on the host |
| WhatsApp | Baileys (`services/wa-bridge`) | Live Web session; auth state is not committed |
| Rules | `packages/screening` | Knockouts, cadence, and link templates live in code |

Knockout copy and the profile link come from templates. A typo or a deleted message does not rewrite them. Hire/discard is not a model decision.

## Layout

- `apps/web` — kanban, chat, token file, Graph entry, Next shell
- `services/api` — FastAPI (`Dockerfile` + `app/`)
- `services/agent` — LangGraph turn service
- `services/wa-bridge` — Baileys bridge
- `services/firebase-emulator` — local Auth on 9099 and Storage on 9199
- `services/dgraph-acl-init` — schema and ACL users
- `packages/screening` — rules, guards, cadence, corpus
- `scripts/docker-pull.sh` — pinned image pulls
- `scripts/seed-local.mjs` — local demo seed, no accounts
- `docs/` — deploy, ACL, process, recording script

## Deploy

Production runtime is Oracle Compose behind Caddy for `hr-sazon.raggen.ai`. Only port 3010 is published on the host. Details: `docs/deploy.md`.

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

`PUBLIC_ORIGIN=https://hr-sazon.raggen.ai`. Pull env from Vercel, then merge into the host `.env` before compose.

* Warning: Production WhatsApp is the live Baileys session, not the local simulate button. Keep `NEXT_PUBLIC_ALLOW_WA_SIMULATE=0` on that container deploy.

## Later

Phase 2 (WhatsApp Business) is `docs/fase2-wa-business.md` when that note is present. Recruiter auth for real vendors, an ATS connector, and voice are out of this version. The board is already the queue.
