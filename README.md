<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/logo-dark.svg">
    <img src="./assets/readme/logo.svg" width="72" height="72" alt="HR-Sazón">
  </picture>
</p>

# HR-Sazón

Nuria screens delivery-rider candidates for Grupo Sazón.

**Live app:** [https://hr-sazon.raggen.ai](https://hr-sazon.raggen.ai)

`/` redirects to `/login`. Recruiters sign in with Google.

<img src="./assets/readme/login-prod.png" alt="HR-Sazón login with Continue with Google" width="100%">

## Local setup

Need Docker and Docker Compose. Node 22 is only required for host scripts and tests.

```bash
cp .env.example .env
scripts/docker-pull.sh
docker compose up --build
node scripts/seed-local.mjs
```

Open [http://127.0.0.1:3010/login](http://127.0.0.1:3010/login).

Compose starts web, API, LangGraph, WhatsApp bridge, Dgraph, and the Firebase Auth/Storage emulator. `scripts/seed-local.mjs` loads demo jobs, prefills, and candidates. It does not create logins.

Local Google sign-in uses the Auth emulator account picker on port `9099`. CVs go to Storage on `9199`.

> [!NOTE]
> Local WhatsApp is emulated. **Simulate completed link** unlocks the board. A live WhatsApp session needs the production Compose files and `NEXT_PUBLIC_ALLOW_WA_SIMULATE=0`.

> [!WARNING]
> Do not commit `.env` or Firebase service-account JSON. Keys are in `.env.example` and [docs/vercel-env.md](docs/vercel-env.md).

## Commands

| Command | What it does |
| --- | --- |
| `scripts/docker-pull.sh` | Pull Dgraph and the Node/Python base images |
| `docker compose up --build` | Start the local stack |
| `node scripts/seed-local.mjs` | Seed demo data |
| `npm install` | Install workspace packages |
| `npm test` | Run screening, agent, and web tests |
| `npm run dev` | Host Next.js on port 3010 |

For UI work, start the emulator with `docker compose up firebase`, then `npm run dev`.

## Stack

| Service | Host port | Role |
| --- | --- | --- |
| `web` | `3010` | Next.js UI |
| `api` | `8020` | FastAPI |
| `langgraph` | none | Screening turns |
| `wa` | `8088` | WhatsApp Web session |
| `firebase` | `9099` / `9199` | Local Auth and Storage |
| `dgraph` | none | Candidate store |

Hire and discard rules live in `packages/screening`.

## Production

Oracle Compose behind Caddy serves [https://hr-sazon.raggen.ai](https://hr-sazon.raggen.ai). Only port 3010 is published. See [docs/deploy.md](docs/deploy.md).

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

## Docs

- [docs/deploy.md](docs/deploy.md) — host and Caddy
- [docs/vercel-env.md](docs/vercel-env.md) — env keys
- [docs/acl.md](docs/acl.md) — Auth and Dgraph ACL
- [docs/proceso.md](docs/proceso.md) — screening flow
- [docs/inbound-graph.md](docs/inbound-graph.md) — LangGraph turn
