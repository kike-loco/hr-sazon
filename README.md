<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/logo-dark.svg">
  <img src="./assets/readme/logo.svg" width="88" height="88" alt="HR-Sazón">
</picture>

# HR-Sazón

**Nuria** screens delivery-rider candidates for Grupo Sazón.

[![Live](https://img.shields.io/badge/live-hr--sazon.raggen.ai-f97316?style=for-the-badge)](https://hr-sazon.raggen.ai)
[![Local](https://img.shields.io/badge/local-WA%20dummy%20ON-0ea5e9?style=for-the-badge)](#local-vs-production)
[![Prod](https://img.shields.io/badge/prod-WA%20real-22c55e?style=for-the-badge)](#local-vs-production)
[![Stack](https://img.shields.io/badge/stack-Next.js%20%7C%20Dgraph%20%7C%20LangGraph-8b5cf6?style=for-the-badge)](#architecture)

Google sign-in · kanban board · recruiter chat · jobs · Graph Studio

<img src="./assets/readme/login-prod.png" alt="HR-Sazón login" width="100%">

</div>

---

## Quick start (local)

```bash
cp .env.example .env
scripts/docker-pull.sh
docker compose up --build
node scripts/seed-local.mjs
```

Open [http://127.0.0.1:3010/login](http://127.0.0.1:3010/login) — Auth emulator on `9099`, Storage on `9199`.

| Port | Service |
| :---: | --- |
| **3010** | Next.js app |
| **9099 / 9199** | Firebase Auth / Storage emulators |
| **8088** | WhatsApp bridge (real session only) |

---

## Local vs production

> [!WARNING]
> **Local WhatsApp is simulated by default** (`NEXT_PUBLIC_ALLOW_WA_SIMULATE=1`).
> No QR scan and no “link” click — the board unlocks automatically.
>
> | | Local | Production |
> | --- | :---: | :---: |
> | WhatsApp | Dummy link (sessionStorage) | Live Baileys session |
> | Dummy FAB | Visible | Hidden |
> | Auto replies (chat toggle) | Available | Available (real channel) |
> | Env | `NEXT_PUBLIC_ALLOW_WA_SIMULATE=1` | Forced `0` |
>
> Production Compose / Vercel sets `NEXT_PUBLIC_ALLOW_WA_SIMULATE=0`.
> Do **not** copy a local `.env` onto the Oracle host.

---

## Architecture

High-level runtime for recruiter UI, candidate store, screening agent, and WhatsApp:

```mermaid
flowchart LR
  subgraph Client
    Browser[Recruiter browser]
  end

  subgraph Edge["App edge"]
    Web[Next.js web<br/>:3010]
    Caddy[Caddy / TLS<br/>prod only]
  end

  subgraph Data
    Dgraph[(Dgraph ACL)]
    FB[(Firebase Auth<br/>+ Storage)]
  end

  subgraph Agents
    LG[LangGraph agent<br/>inbound graph]
    WA[WhatsApp bridge<br/>Baileys]
  end

  Browser --> Web
  Caddy --> Web
  Web --> Dgraph
  Web --> FB
  Web --> LG
  WA -->|inbound| Web
  Web -->|outbound| WA
  LG --> Dgraph
```

**Local extras:** Firebase emulators, WhatsApp dummy link, Dummy panel (seed candidate / inbound / auto mode).  
**Production:** real WA bridge, no dummy UI, Graph Studio at `/lg`.

---

## Agent workflow (`inbound`)

Screening turn when a candidate message arrives (WhatsApp or in-app). Studio: `graph_id=inbound`.

```mermaid
flowchart TB
  startNode([START]) --> ingest
  ingest --> prompt_guard
  prompt_guard -->|block| safe_refuse
  prompt_guard -->|ok| load_profile
  load_profile --> load_thread --> load_job_reqs --> merge_context
  merge_context --> extract_patch_fast --> apply_patch --> confirm_extract
  confirm_extract --> gap_fast --> req_delta_check

  req_delta_check -->|new required fields| draft_req_delta --> confirm_req_delta --> humanize_smart
  req_delta_check -->|still missing| draft_ask --> confirm_ask --> humanize_smart
  req_delta_check -->|complete| intent_route

  intent_route -->|status| draft_status_ok --> confirm_status_ok --> humanize_smart
  intent_route -->|other| draft_smalltalk --> humanize_smart

  humanize_smart --> ai_scan
  ai_scan -->|retry| humanize_smart
  ai_scan -->|pass| output_guard
  output_guard -->|fail| safe_refuse
  output_guard -->|ok| cadence_plan
  safe_refuse --> cadence_plan
  cadence_plan --> wa_presence_send --> persist_seen_reqs --> finalize --> endNode([END])
```

Voice notes are transcribed **before** the graph (`confirm_audio`), then the transcript enters the same `inbound` path. Full notes: [docs/inbound-graph.md](docs/inbound-graph.md).

---

## Commands

| Command | Purpose |
| --- | --- |
| `docker compose up --build` | Local full stack |
| `npm run dev` | Next on host (start `firebase` first) |
| `npm test` | Workspace tests |
| `node scripts/seed-local.mjs` | Demo jobs / prefills / candidates |

**Production (Oracle + Caddy):**

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

---

## Docs

| Doc | Topic |
| --- | --- |
| [docs/deploy.md](docs/deploy.md) | Host & Caddy |
| [docs/vercel-env.md](docs/vercel-env.md) | Environment keys |
| [docs/acl.md](docs/acl.md) | Auth & Dgraph ACL |
| [docs/proceso.md](docs/proceso.md) | Screening process |
| [docs/inbound-graph.md](docs/inbound-graph.md) | LangGraph turn |

Domain rules live in `packages/screening`.
