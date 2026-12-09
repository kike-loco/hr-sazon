# Despliegue

La app vive en `/opt/hr-assist` en `oracle-a1`. Solo el puerto 3010 sale al host. Caddy en `/opt/caddy/Caddyfile` hace de TLS para `hr.raggen.ai`.

Dgraph de este servicio tiene tope de 1 GB, ACL activo, y no usa el Dgraph de Raggen. En el host de producción solo se publica 3010 (web); Auth/Dgraph/Mastra/WA quedan en la red Docker. Detalle ACL/claims: `docs/acl.md`.

DNS: registro A de `hr.raggen.ai` a `163.192.154.69`, en el mismo sitio de Vercel donde ya están `api` y `filamento`.

La sesión de WhatsApp se copia del volumen `wa_auth` de `mythunter-wa-bridge`. Si la sesión murió, el bridge enseña un QR.
