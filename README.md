<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/logo-dark.svg">
    <img src="./assets/readme/logo.svg" width="72" height="72" alt="raggen mark used by HR-Sazón">
  </picture>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/hero-dark.svg">
  <img src="./assets/readme/hero-light.svg" alt="HR-Sazón recruiter workspace and the local Compose stack" width="100%">
</picture>

# HR-Sazón

Nuria screens delivery-rider candidates for Grupo Sazón. The model drafts. Code decides the board column, the discard, and the score.

**Live app:** [https://hr-sazon.raggen.ai](https://hr-sazon.raggen.ai)

`/` redirects to `/login`. Recruiter access is Google sign-in.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/login-local.png">
  <img src="./assets/readme/login-prod.png" alt="HR-Sazón login page with Continue with Google" width="100%">
</picture>

## Local setup

Need Docker, Docker Compose, and Node 22 if you run host scripts or tests.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/setup-dark.svg">
  <img src="./assets/readme/setup.svg" alt="Local setup sequence: pull images, start Compose, seed demo data, open login on port 3010" width="100%">
</picture>

```bash
cp .env.example .env
scripts/docker-pull.sh
docker compose up --build
node scripts/seed-local.mjs
```

Open [http://127.0.0.1:3010/login](http://127.0.0.1:3010/login).

Compose is the supported local runtime. Dgraph Alpha is not published on the host; services reach it as `dgraph:8080` on the Docker network. `scripts/seed-local.mjs` writes demo jobs, bilingual prefills, and fictional candidates. It does not create Firebase users or passwords.

> [!NOTE]
> Local WhatsApp is emulated. Local Compose builds with `NEXT_PUBLIC_ALLOW_WA_SIMULATE=1`, so the board can unlock with **Simulate completed link**. That is not a live WhatsApp Web session. Real send and receive needs the production Compose files and `NEXT_PUBLIC_ALLOW_WA_SIMULATE=0`.

> [!WARNING]
> Do not commit `.env`, `.env.local`, or real Firebase service-account JSON. Keys are listed in `.env.example`. The Vercel project `kike-loco/hr-sazon` is the env catalog. See [docs/vercel-env.md](docs/vercel-env.md).

### Local Firebase

`docker compose up --build` starts the Firebase emulator: Auth on `127.0.0.1:9099`, Storage on `127.0.0.1:9199`. The Auth emulator shows a fake account picker. CVs go to Firebase Storage. Download uses `GET /api/candidates/:id/cv` with the recruiter session.

Production Compose does not start that emulator. It needs `FIREBASE_STORAGE_BUCKET` and `FIREBASE_SERVICE_ACCOUNT_JSON`, or ADC.

## Commands

| Command | What it does |
| --- | --- |
| `scripts/docker-pull.sh` | Pull `dgraph/dgraph:v24.1.0`, `node:22-bookworm-slim`, `python:3.12-slim` |
| `docker compose up --build` | Build and start the local stack, including Firebase Auth and Storage |
| `node scripts/seed-local.mjs` | Seed local demo jobs, prefills, and candidates |
| `npm install` | Install workspace packages |
| `npm test` | Screening, agent, and web contract tests |
| `npm run dev` | Host Next.js on port 3010 |

Host `npm run dev` is for UI work. Start the emulator first with `docker compose up firebase`, and point the Firebase emulator hosts at `127.0.0.1`. Compose still owns Dgraph. If `DGRAPH_URL` is empty, the web app uses the local file store.

## Stack

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/stack-dark.svg">
  <img src="./assets/readme/stack.svg" alt="Service map from the browser to web, then API, LangGraph, WhatsApp, Dgraph, and Firebase" width="100%">
</picture>

| Service | Container | Host port | Role |
| --- | --- | --- | --- |
| `firebase` | `sazon-hr-firebase` | `9099` / `9199` | Local Auth and Storage emulator |
| `dgraph-zero` | `sazon-hr-dgraph-zero` | none | Dgraph coordinator |
| `dgraph` | `sazon-hr-dgraph` | none | Alpha with ACL, `dgraph/dgraph:v24.1.0` |
| `dgraph-acl-init` | `sazon-hr-dgraph-acl-init` | none | Schema and ACL groups |
| `langgraph` | `sazon-hr-langgraph` | none | Turn orchestrator |
| `api` | `sazon-hr-api` | `127.0.0.1:8020` | FastAPI product surface |
| `web` | `Sazon-HR` | `127.0.0.1:3010` | Next.js UI and API rewrite |
| `wa` | `sazon-hr-wa` | `127.0.0.1:8088` | WhatsApp Web session (Baileys) |

Hire and discard stay in `packages/screening`. LangGraph runs the same screening turn that Studio inspects.

## Layout

- `apps/web` — board, chat, token profile, Graph entry
- `services/api` — FastAPI
- `services/agent` — LangGraph turn service
- `services/wa-bridge` — Baileys bridge
- `services/firebase-emulator` — local Auth and Storage
- `services/dgraph-acl-init` — schema and ACL users
- `packages/screening` — rules, guards, cadence
- `scripts/` — image pulls and local seed
- `docs/` — deploy, env, ACL, process

## Production

Runtime is Oracle Compose behind Caddy for [https://hr-sazon.raggen.ai](https://hr-sazon.raggen.ai). Only port 3010 is published on that host. Details: [docs/deploy.md](docs/deploy.md).

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

`PUBLIC_ORIGIN=https://hr-sazon.raggen.ai`. Pull env from Vercel, then merge it into the host `.env` before Compose.

> [!WARNING]
> Production WhatsApp is the live Baileys session. Keep `NEXT_PUBLIC_ALLOW_WA_SIMULATE=0` on that deploy.

## Docs

- [docs/deploy.md](docs/deploy.md) — host, Caddy, ports
- [docs/vercel-env.md](docs/vercel-env.md) — env keys
- [docs/acl.md](docs/acl.md) — Auth, Dgraph ACL, claims
- [docs/proceso.md](docs/proceso.md) — screening flow
