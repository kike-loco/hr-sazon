# Prod live — https://hr-sazon.raggen.ai/

Fecha: 2026-12-12 (re-probed)

## Estado: **UP**

| Check | Resultado (probed) |
|-------|-----------|
| `/lg/ok` + Origin Studio | 200, **una** `Access-Control-Allow-Origin: https://smith.langchain.com` |
| Browser `fetch('/lg/ok')` from Studio | 200 |
| Studio UI | Graph **inbound** visible; assistant id present |
| `http://smith.langchain.com/...` | 301 → https (avoid; use https) |
| `/graph` sin sesión | 307 → `/login` |
| Banner `LANGSMITH_API_KEY` | Visible hasta que el host `.env` tenga la key (no hay key en Vercel/secrets hoy) |

## Notas

- Host `:4111` = litiger-mastra. HR Agent Server: `127.0.0.1:4113→4111`, Caddy `/lg*`.
- CORS solo en el Agent Server (no duplicar en Caddy).
- Studio allowlist: añadir `hr-sazon.raggen.ai` una vez por workspace/browser.
