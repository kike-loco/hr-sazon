# Integración con un ATS

Diseño, sin conector real. El kanban ya es la cola. Un ATS entraría como otro cliente del mismo contrato.

## Eventos que saldrían

- `candidate.upsert` cuando se crea el token o se guarda un campo.
- `candidate.stage_changed` cuando el código o un recruiter mueve la columna. El cuerpo lleva `status`, `reason` y `score`.
- `interview.held` con el hueco elegido.

## Contrato

`POST /ats/webhook` con `Idempotency-Key` igual al id del candidato más el estado. El ATS responde 2xx. Si no, se reintenta tres veces y el fallo queda en la ficha, sin tumbar el chat.

El token del perfil no viaja al ATS. Sí viajan el teléfono, la ciudad, la licencia y el resumen.

## Qué no hace este repo

No hay OAuth ni mapeo de campos de un vendor concreto. El siguiente paso, si un cliente lo pide, es un adaptador por vendor detrás de esta misma forma.
