# Despliegue

La app vive en `/opt/hr-assist` en `oracle-a1`. Solo el puerto 3010 sale al host. Caddy en `/opt/caddy/Caddyfile` hace de TLS para **`hr-sazon.raggen.ai`** (el host legacy `hr.raggen.ai` redirige 301).

Dgraph Alpha de este servicio tiene tope de **1536 MB** (`restart: unless-stopped` + healthcheck), ACL activo, y no usa el Dgraph de Raggen. Si Alpha muere por OOM, `/candidatos` y `/api/candidates` fallan con `ENOTFOUND dgraph` hasta que vuelva. Watchdog host: `deploy/watchdog-hr-dgraph.sh` (cron cada 2 min). En el host de producción solo se publica 3010 (web); Auth/Dgraph/LangGraph/API/WA quedan en la red Docker (`name: Sazon-HR`, web container `Sazon-HR`). Detalle ACL/claims: `docs/acl.md`.

DNS: registro A de `hr-sazon.raggen.ai` a `163.192.154.69`, en el mismo sitio de Vercel donde ya están `api` y `filamento`. Retirar el A de `hr.raggen.ai` cuando el redirect ya no haga falta.

Env prod: `PUBLIC_ORIGIN=https://hr-sazon.raggen.ai`, `AGENT_URL=http://langgraph:4111`, `PYTHON_API_URL=http://api:8020`.

**Env source of truth:** Vercel project `kike-loco/hr-sazon` (Production / Preview / Development). Runtime stays on Oracle Compose; pull with `vercel env pull` and merge into the host `.env` before `docker compose … up`. See `docs/vercel-env.md`.

La sesión de WhatsApp se copia del volumen `wa_auth` de `mythunter-wa-bridge`. Si la sesión murió, el bridge enseña un QR.
