# Prod live — https://hr-sazon.raggen.ai/

Fecha: 2026-12-11 (re-probed)

## Estado: **UP**

| Check | Resultado (probed) |
|-------|-----------|
| DNS A `hr-sazon` | `163.192.154.69` |
| Caddy | `hr-sazon.raggen.ai`: `/lg*` → `127.0.0.1:4113`, else → `127.0.0.1:3010` |
| Compose | `/opt/hr-assist` (`Sazon-HR`) |
| `/login` | 200 |
| `/graph` (sin sesión) | 307 → `/login` |
| `/graph` (con sesión) | 307 → `smith.langchain.com/studio/?baseUrl=https://hr-sazon.raggen.ai/lg` |
| `/lg/ok` | 200 `{"ok":true}` |
| Agent graph | `inbound` via `POST /lg/assistants/search` |

## Notas

- Host `:4111` = `litiger-mastra`. HR LangGraph publica `127.0.0.1:4113→4111`.
- Auth emulator **off** en prod.
