# Fase 0 — Confirmación (HR-Sazón)

Fecha: 2026-12-09

| Área | Estado | Notas |
|------|--------|-------|
| Login Google + cookie sesión | existe | Firebase `hr-challenge-hr`, emulator en compose |
| `/candidatos` kanban + Rutas | existe | pipeline 7 + outcomes (hired/rejected/on_hold) |
| Chat sidemenu / ficha / invite | existe | board + recruiter-chat + Dialog ficha |
| `/jobs`, `/prefills`, `/settings`, `/graph` | existe | |
| i18n EN/ES + flags | existe | next-intl |
| Sileo + LogRocket | existe | `nwo88k/hr-assist` via env |
| `/perfil?t=` | existe | campos parciales (antes de schema Fase 1) |
| APIs TS `apps/web/app/api/**` | existe | candidates, invite, jobs, prefills, chat, wa, perfil, session, workflow |
| Compose auth/dgraph/mastra/web/wa | existe | nombres `hrassist-*-1` (sin container_name) |
| Bridge Baileys + QR | existe | `services/wa-bridge`, puerto 8088 |
| Dominio prod `hr.raggen.ai` | existe | oracle-a1 :3010 + Caddy; DNS A → 163.192.154.69 |
| Python API / LangGraph | N/A | a construir en Fase 1 |
| Branding HR-Sazón + rampa colores | N/A | a construir |
| Modal crear candidato | N/A | a construir |

**Blockers:** ninguno para iniciar Fase 1 en local. Cutover prod depende de acceso SSH/DNS a `oracle-a1` y panel DNS Vercel.
