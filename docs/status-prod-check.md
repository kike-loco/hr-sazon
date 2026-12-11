# Prod check — https://hr-sazon.raggen.ai/ (2026-12-09)

## Verdict: **roto** — DNS apunta a Vercel sin deployment

| Check | Result |
|-------|--------|
| DNS `hr-sazon.raggen.ai` | A → `64.29.17.1`, `216.198.79.1` (**Vercel edge**) |
| NS `raggen.ai` | `ns1.vercel-dns.com` / `ns2.vercel-dns.com` |
| HTTPS `hr-sazon.raggen.ai` | **404** `DEPLOYMENT_NOT_FOUND` (header `server: Vercel`) |
| DNS `hr.raggen.ai` (legacy) | A → `163.192.154.69` (oracle) |
| HTTPS `hr.raggen.ai` | **OK** (307 → `/login`, login 200) |
| Caddy en host `:3010` | No verificado (SSH sin acceso desde este entorno) |
| Compose `Sazon-HR` en host | No verificado (mismo blocker SSH) |

## Causa raíz

El registro `hr-sazon` se creó en el DNS de Vercel como si fuera un proyecto Vercel, pero **esta app no se despliega en Vercel** — corre en `oracle-a1` detrás de Caddy. Por eso Vercel responde “deployment not found”.

## Fix (orden)

1. **DNS (panel Vercel → dominio `raggen.ai`)**  
   - Cambiar `hr-sazon` de A Vercel → **A `163.192.154.69`** (igual que `hr`).  
   - Quitar CNAME/alias a `.vercel.app` si existe.
2. **Caddy en el host** (merge `deploy/hr.caddy`): site `hr-sazon.raggen.ai` → `127.0.0.1:3010`; opcional redirect 301 de `hr.raggen.ai`.
3. **Env + stack**: `PUBLIC_ORIGIN=https://hr-sazon.raggen.ai`, `docker compose up --build -d` (`name: Sazon-HR`).
4. **Firebase**: añadir `hr-sazon.raggen.ai` a authorized domains.
5. **Smoke**: `/login`, `/candidatos`, `/jobs`, `/graph` → Studio, `api` + langgraph `/health`.

## Mientras tanto

Usar **https://hr.raggen.ai/** (sigue vivo).
