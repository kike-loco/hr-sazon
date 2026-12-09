# Auth, Dgraph ACL y custom claims

## Topología

| Servicio | Rol | Auth |
| --- | --- | --- |
| `auth` | Firebase Auth emulator / proyecto real | identidad de recruiters |
| `dgraph` | Alpha con ACL (`--acl_secret_file`) | usuarios de servicio `hr-web`, `hr-mastra`, `hr-wa` |
| `web` | Next.js + `app/api/**` (microservicios) | verifica Firebase; habla a Dgraph con ACL de servicio |
| `mastra` | workflows / turnos | credenciales de servicio Dgraph (+ Auth host si hace falta) |
| `wa` | sesión viva WhatsApp Web (Baileys) | `WHATSAPP_BRIDGE_TOKEN` compartido con `web`; Auth host cableado |

`dgraph-zero` y `dgraph-acl-init` son infraestructura (coordinador + bootstrap de grupos/usuarios/schema).

## Preferir Dgraph ACL

Alpha arranca con ACL (`--acl secret-file=…`, superflag de v24). **ACL es feature Enterprise de Dgraph**; sin licencia Alpha puede arrancar pero las mutaciones Guardian fallan — en ese caso Next sigue aplicando claims (tenant/owner) y el cliente HTTP ya manda `X-Dgraph-AccessToken` cuando hay `DGRAPH_USER`/`DGRAPH_PASSWORD`.

`dgraph-acl-init` (groot) aplica el schema RDF y crea:

- grupos `acl-web`, `acl-mastra`, `acl-wa` con permiso completo (7) sobre `Candidate.*` y `dgraph.type`
- usuarios `hr-web`, `hr-mastra`, `hr-wa` (xid distinto del grupo) con contraseñas de entorno

Los contenedores envían `X-Dgraph-AccessToken` tras `/login`. Sin token, Alpha niega query/mutate/alter.

## Custom claims de Firebase

El ID token puede traer:

| Claim | Uso |
| --- | --- |
| `organizationId` / `orgId` | tenant; default `hr-challenge` |
| `role` | capacidad de dashboard (`reclutador`, …) |
| `recruiterId` | dueño del candidato; default = `uid` |

Next (`apps/web/lib/claims.ts`) mapea claims → `Session`. Las rutas en `app/api/**` filtran/autorizan por `recruiterId` + `organizationId`. Eso extiende el ACL de predicados de Dgraph cuando el aislamiento multi-tenant aún no vive solo en grupos Dgraph.

Más adelante, un job Guardian puede mapear `organizationId` → membresía de grupo Dgraph sin cambiar las APIs de Next.

## WhatsApp

`wa` mantiene la sesión Baileys en volumen `wa_auth`. Reutiliza el mismo Auth (emulador/proyecto) vía red Docker y el token compartido con `web`. Inbound: `wa` → `http://web:3010/api/wa/*`. Outbound/QR/status: `web` → `http://wa:8080`.
