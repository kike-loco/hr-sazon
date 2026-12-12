# Prod live — https://hr-sazon.raggen.ai/

Fecha: 2026-12-12 (re-probed after LangSmith key wiring)

## Estado: **UP**

| Check | Resultado (probed) |
|-------|-----------|
| `/lg/ok` + Origin Studio | 200, **una** `Access-Control-Allow-Origin: https://smith.langchain.com` |
| `/lg/info` flags | `langsmith: true` (was `false` before key) |
| Studio UI | Graph **inbound** visible; assistant id present |
| `http://smith.langchain.com/...` | 301 → https (avoid; use https) |
| `/graph` sin sesión | 307 → `/login` |
| Banner `LANGSMITH_API_KEY` | Resuelto: PAT `hr-assist-prod` en host `.env` + Vercel; `langgraph` recreado |

## Notas

- Host `:4111` = litiger-mastra. HR Agent Server: `127.0.0.1:4113→4111`, Caddy `/lg*`.
- CORS solo en el Agent Server (no duplicar en Caddy).
- Studio allowlist: añadir `hr-sazon.raggen.ai` una vez por workspace/browser.
- Org LangSmith Personal termina en `…34b728b8f6d4`. Key en `/opt/hr-assist/.env` (`LANGSMITH_API_KEY`, `LANGSMITH_TRACING=true`) y Vercel project `hr-sazon` (sensitive). No committear `.env`.
- Studio: https://smith.langchain.com/studio/?baseUrl=https://hr-sazon.raggen.ai/lg
