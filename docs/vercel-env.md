# Environment variables (Vercel source of truth)

**Project:** [kike-loco/hr-sazon](https://vercel.com/kike-loco/hr-sazon)  
**Runtime today:** hybrid — production UI/API run on Oracle (`hr-sazon.raggen.ai` via Docker Compose + Caddy). Vercel holds the env catalog; it is not the primary production host yet.

## Hybrid cutover

| Layer | Role |
| --- | --- |
| Vercel project `hr-sazon` | Source of truth for env keys/values (Production / Preview / Development) |
| Oracle Compose (`docker-compose.yml` + `docker-compose.prod.yml`) | Runs web, api, langgraph, dgraph, wa |
| Local machine | `vercel env pull .env.local --yes` (Development target) |

Do **not** commit real secrets. Track keys in `.env.example` and this doc only.

## Bootstrap (fresh clone)

```bash
vercel link --yes --project hr-sazon --scope kike-loco
vercel env pull .env.local --yes
# optional: production-shaped file for Oracle sync (Secrets may be omitted from pull)
# vercel env pull .env.production.local --environment=production --yes
```

Compose still reads a root `.env` when you `docker compose up`. After pulling from Vercel, copy or symlink the needed keys into `.env` (or export them before compose). Prefer updating values in the Vercel dashboard / `vercel env add|update`, then re-pull.

## Environments

| Target | Intent |
| --- | --- |
| **Development** | Localhost URLs, Firebase Auth + Storage emulator hosts, `NEXT_PUBLIC_ALLOW_WA_SIMULATE=1`. Leave `PYTHON_API_URL` **empty** so `next dev` uses the TS routes in `apps/web` (avoids ficha proxy to a down `:8020`). |
| **Preview** | Same Docker-network URLs as Production; WA simulate **off** |
| **Production** | `PUBLIC_ORIGIN=https://hr-sazon.raggen.ai`, Docker DNS URLs (`PYTHON_API_URL=http://api:8020`), `NEXT_PUBLIC_ALLOW_WA_SIMULATE=0` |

Auth and Storage emulator vars are set only on **Development**. Production/Preview leave them unset and use real Firebase Storage.

## Keys managed in Vercel

### Config / public

- `PUBLIC_ORIGIN`
- `DGRAPH_URL`, `DGRAPH_USER`
- `AGENT_URL`, `MASTRA_URL` (deprecated alias)
- `PYTHON_API_URL`
- `WHATSAPP_BRIDGE_URL`
- `WEB_INBOUND_URL`
- `WA_MAX_SESSIONS` (Baileys bridge concurrent sessions; default `20`)
- `FIREBASE_PROJECT_ID`
- `FIREBASE_AUTH_EMULATOR_HOST` (Development only)
- `FIREBASE_STORAGE_EMULATOR_HOST` (Development only)
- `FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST` (Development only)
- `NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_HOST` (Development only)
- `NEXT_PUBLIC_LOGROCKET_APP_ID`
- `NEXT_PUBLIC_ALLOW_WA_SIMULATE` (**must be `0` on Production**)

### Secrets

- `SESSION_SECRET`
- `FIREBASE_SERVICE_ACCOUNT_JSON` (Production Storage; never commit)
- `WHATSAPP_BRIDGE_TOKEN`
- `DGRAPH_PASSWORD`
- `DGRAPH_GROOT_PASSWORD`
- `DGRAPH_WEB_PASSWORD`
- `DGRAPH_LANGGRAPH_PASSWORD`
- `DGRAPH_MASTRA_PASSWORD`
- `DGRAPH_WA_PASSWORD`

### Local / test only (not required in Vercel)

- `E2E_AUTH`, `PLAYWRIGHT`, `E2E_WA_MOCK_PORT`, `STORE_PATH`, `JOBS_PATH`, `PREFILLS_PATH`, `PORT`, `WA_AUTH_DIR`

## Oracle pull workflow

On `oracle-a1` under `/opt/hr-assist`, after linking the same Vercel project (or using a scoped token):

```bash
vercel env pull /opt/hr-assist/.env.vercel --environment=production --yes
# Merge into Compose env, then:
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Production Secrets may not appear in `vercel env pull`; set those once via dashboard or `vercel env add … production` on a trusted machine, then keep Vercel as the catalog.

## Safety

- Never put secrets in `NEXT_PUBLIC_*`.
- Production must keep `NEXT_PUBLIC_ALLOW_WA_SIMULATE=0` (also enforced in `docker-compose.prod.yml`).
- Rotate Dgraph / session / WA bridge secrets in Vercel if the host still uses local placeholders.
