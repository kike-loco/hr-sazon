<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/logo-dark.svg">
  <img src="./assets/readme/logo.svg" width="88" height="88" alt="HR-Sazón">
</picture>

# HR-Sazón

**Nuria** filtra candidatos de reparto para Grupo Sazón.

[![Live](https://img.shields.io/badge/🌐_live-hr--sazon.raggen.ai-f97316?style=for-the-badge)](https://hr-sazon.raggen.ai)
[![Local](https://img.shields.io/badge/💻_local-WA_fake_ON-0ea5e9?style=for-the-badge)](#-local-vs-prod)
[![Prod](https://img.shields.io/badge/🔒_prod-WA_real-22c55e?style=for-the-badge)](#-local-vs-prod)

`/` → `/login` · Google · board · chat · jobs · Graph

<img src="./assets/readme/login-prod.png" alt="Login" width="100%">

</div>

---

## ⚡ Arranque en 4 líneas

```bash
cp .env.example .env
scripts/docker-pull.sh
docker compose up --build
node scripts/seed-local.mjs
```

→ [http://127.0.0.1:3010/login](http://127.0.0.1:3010/login) · Auth emulator `9099` · Storage `9199`

| | Puerto | Rol |
| :---: | :---: | --- |
| 🖥️ | **3010** | App Next |
| 🔥 | **9099 / 9199** | Firebase Auth / Storage |
| 📱 | **8088** | Bridge WA (solo sesión real) |

---

## ⚠️ Local vs prod

> [!WARNING]
> **En local no hay que pulsar nada para “vincular” WhatsApp.**
>
> `NEXT_PUBLIC_ALLOW_WA_SIMULATE=1` viene **activado por defecto**:
>
> | | Local | Prod |
> | --- | :---: | :---: |
> | WA Web | Fake, ya linked | Real (Baileys) |
> | Botón “Simular vínculo” | No existe / no hace falta | N/A |
> | FAB **Dummy** | Visible | Oculto |
> | Toggle **Auto** en chat | Visible | Visible (WA real) |
> | Env | `…_SIMULATE=1` | `…_SIMULATE=0` |
>
> Prod (Compose overlay / Vercel) fuerza `0`. **No copies** el `.env` local a Oracle.

---

## 🧰 Comandos

<table>
<tr>
<td>

**Día a día**

```bash
docker compose up --build
npm run dev          # + firebase arriba
npm test
node scripts/seed-local.mjs
```

</td>
<td>

**Producción**

```bash
docker compose \
  -f docker-compose.yml \
  -f docker-compose.prod.yml \
  up --build -d
```

</td>
</tr>
</table>

---

## 📚 Docs

[deploy](docs/deploy.md) · [env](docs/vercel-env.md) · [ACL](docs/acl.md) · [proceso](docs/proceso.md) · [inbound graph](docs/inbound-graph.md)

<div align="center">

`packages/screening` · Next · Dgraph · LangGraph · Baileys

</div>
