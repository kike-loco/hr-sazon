# Prod live — https://hr-sazon.raggen.ai/

Fecha: 2026-12-09

## Estado: **UP**

| Check | Resultado |
|-------|-----------|
| DNS A `hr-sazon` | `163.192.154.69` (Vercel DNS zone) |
| Caddy | `hr-sazon.raggen.ai` → `127.0.0.1:3010` + TLS |
| Compose | `name: Sazon-HR` en `/opt/hr-assist` |
| Contenedores | `Sazon-HR`, `sazon-hr-langgraph`, `sazon-hr-api`, `sazon-hr-wa`, dgraph(+zero) healthy |
| Firebase authorized domain | `hr-sazon.raggen.ai` añadido |
| `/login` | 200 + brand **HR-Sazón** |
| Rutas app | `/` `/candidatos` `/jobs` `/prefills` `/settings` → 307 auth |
| `/graph` | 307 → LangGraph Studio |
| `/api/session` | 401 sin cookie |
| `/lg` (Agent Server) | 200 via Caddy |
| `/icon.svg` `/perfil` | 200 |

## Notas

- Puertos host **no** publicados para dgraph (8080) ni langgraph (4111): chocan con `raggen-dgraph` / `litiger-mastra`.
- Auth emulator **off** en prod (`docker-compose.prod.yml`).
- Si algún resolver local aún muestra IPs Vercel, es caché del wildcard `*`; `dig @1.1.1.1 hr-sazon.raggen.ai` debe devolver `163.192.154.69`.
