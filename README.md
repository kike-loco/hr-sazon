<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/logo-dark.svg">
    <img src="./assets/readme/logo.svg" width="72" height="72" alt="HR-Sazón">
  </picture>
</p>

<h1 align="center">HR-Sazón</h1>

<p align="center">
  <strong>Nuria</strong> filtra candidatos de reparto para Grupo Sazón.<br>
  <a href="https://hr-sazon.raggen.ai"><code>hr-sazon.raggen.ai</code></a>
  · login con Google · board · chat · jobs · Graph Studio
</p>

<p align="center">
  <img alt="local" src="https://img.shields.io/badge/local-WA%20fake%20%2B%20dummy-0ea5e9?style=flat-square">
  <img alt="prod" src="https://img.shields.io/badge/prod-WA%20real-22c55e?style=flat-square">
  <img alt="stack" src="https://img.shields.io/badge/stack-Next%20%7C%20Dgraph%20%7C%20LangGraph-8b5cf6?style=flat-square">
</p>

<img src="./assets/readme/login-prod.png" alt="Login" width="100%">

---

## Arranque local

```bash
cp .env.example .env
scripts/docker-pull.sh
docker compose up --build
node scripts/seed-local.mjs
```

Abre [http://127.0.0.1:3010/login](http://127.0.0.1:3010/login) → Google en el emulador Auth (`9099`).

| Puerto | Qué |
| --- | --- |
| `3010` | App |
| `9099` / `9199` | Firebase Auth / Storage |
| `8088` | Bridge WA (solo si usas sesión real) |

---

> [!WARNING]
> **Local ≠ producción.** En local `NEXT_PUBLIC_ALLOW_WA_SIMULATE=1` por defecto:
>
> - **WA Web falso** — el vínculo se marca solo; no hace falta escanear QR.
> - **Panel Dummy** (FAB abajo a la derecha) — candidato, inbound y auto respuestas.
> - **Toggle Auto** en el chat — el agente responde por el mismo workflow de prod.
>
> En **prod** Compose/Vercel fuerza `NEXT_PUBLIC_ALLOW_WA_SIMULATE=0`: sin dummy, sin simulación, WhatsApp real. No copies el `.env` local a Oracle.

---

## Comandos rápidos

| | |
| --- | --- |
| `docker compose up --build` | Stack local |
| `npm run dev` | Next en host (con `firebase` arriba) |
| `npm test` | Tests |
| `node scripts/seed-local.mjs` | Jobs / prefills / demos |

Prod (Oracle + Caddy):

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

Más detalle: [deploy](docs/deploy.md) · [env](docs/vercel-env.md) · [ACL](docs/acl.md) · [proceso](docs/proceso.md)
