# Guion de presentación — HR Sazón

Guion para grabarte usando la plataforma. Habla en el orden de las tomas. No abras con un inventario de features: nómbralas cuando las uses.

Convenciones:

- `[PANTALLA]` lo que debe verse
- `[ACCIÓN]` lo que haces
- `[VOZ]` lo que dices
- `[EDGE]` borde que muestras o narras en esa toma
- Duración orientativa: 18–22 min a ritmo pausado. Recorta las tomas marcadas como opcionales si necesitas un corte corto.

Antes de grabar: sesión cerrada, un navegador limpio, WhatsApp del reclutador listo para QR si vas a vincular en cámara, y un candidato de demo que puedas borrar al final. Ten a mano un token de perfil válido y uno inventado.

---

## Toma 0 — Apertura (sin menú de features)

`[PANTALLA]` Escritorio o navegador en blanco, luego la URL de la app.

`[ACCIÓN]` Abre la raíz del sitio. Si no hay sesión, cae en login.

`[VOZ]` Voy a recorrer HR Sazón como lo usa un reclutador: entro, preparo la vacante, muevo candidatos y dejo que Nuria converse. Lo que veas es el flujo real, en el orden en que lo toco.

`[EDGE]` Si pegas `/candidatos` sin sesión, la app te manda a login. Eso lo compruebas al final, al salir.

---

## Toma 1 — Login con Google

`[PANTALLA]` `/login`. Marca HR, título y botón Continuar con Google.

`[ACCIÓN]` Pulsa Continuar con Google y completa el popup.

`[VOZ]` El acceso es solo con Google. No hay usuario y contraseña propios. Al entrar, la sesión queda en cookie y me lleva al tablero.

`[EDGE]` Mientras abre Google, el botón pasa a carga. Si cancelas el popup o Google falla, ves el aviso de reintento y puedes volver a pulsar. Si el entorno no tiene Firebase configurado, el login muestra el aviso de configuración y no deja entrar.

---

## Toma 2 — Entrada al tablero y chrome

`[PANTALLA]` `/candidatos`. Sidebar, breadcrumb Inicio / Candidatos, interruptor de tema.

`[ACCIÓN]` En la barra de dirección, escribe la raíz `/`. Luego, en otra pestaña o en la misma, prueba `/conversaciones`.

`[VOZ]` La raíz no es una landing: redirige a Candidatos. El menú de la izquierda es el mapa del reclutador: Candidatos, Vacantes, Calendario, Graph, Prefills y Cuenta. El tema claro u oscuro se cambia aquí mismo.

`[EDGE]` `/conversaciones` ya no es una página aparte: redirige al tablero, porque el chat vive en el panel lateral de Candidatos. Sin sesión, cualquier ruta privada vuelve a login; las públicas son login, chat del candidato y perfil con token.

---

## Toma 3 — Tablero: columnas, carga y vacío

`[PANTALLA]` Kanban con Sourcing, Interested, Screening, HR Interview, Technical Interview, Final Interview, Offer, y una columna Routes.

`[ACCIÓN]` Recorre las columnas de izquierda a derecha. Espera unos segundos sin tocar nada. Si el tablero tarda, deja ver el skeleton. Si hay un candidato sin nombre, señálalo.

`[VOZ]` Este es el pipeline. Sourcing es captación: todavía no hace falta vacante. Desde Interested en adelante el candidato necesita una vacante asignada. Routes no es una etapa más: ahí cierran Hired, Rejected y On Hold, cada uno en su subruta. El tablero se refresca solo cada cuatro segundos, así que un mensaje nuevo o un cambio de Nuria aparece sin recargar.

`[EDGE]` Si la carga falla, hay reintento. Un candidato sin nombre se muestra con la etiqueta de “sin nombre”. El tablero vacío es válido: primero se crean vacantes y altas. Arrastrar una tarjeta marca el cursor de agarre; al soltar, el tablero espera un instante antes de aceptar otro movimiento.

---

## Toma 4 — Vacantes

`[PANTALLA]` Sidebar → Vacantes. Lista y formulario.

`[ACCIÓN]` Crea una vacante de demo: título, enlace a la descripción, contacto. Completa ubicación, tipo de empleo y notas si quieres. Deja el estado en abierta. Muestra los campos de screening bloqueados y activa uno opcional. Guarda. Edita la misma vacante. Si vas a borrar, hazlo con una vacante de prueba, no con la que usarás en el pipeline.

`[VOZ]` Aquí defino el puesto: título, JD, contacto, zona y si está abierta o cerrada. Hay datos de screening que siempre se piden; otros los marco yo. Esos requisitos alimentan la conversación de Nuria cuando el candidato ya está en proceso.

`[EDGE]` Título, JD y contacto son obligatorios: si falta uno, no guarda y avisa. Un error de red deja el aviso de guardado fallido. Una vacante cerrada no debería usarse para avanzar gente nueva; en el tablero, pasar a Interested o más adelante sin vacante asignada se bloquea. Eso lo demuestras en la toma del kanban.

---

## Toma 5 — Prefills

`[PANTALLA]` Sidebar → Prefills. Placeholders y tarjetas por etapa, texto ES y EN.

`[ACCIÓN]` Señala los tokens `{{candidateName}}`, `{{recruiterName}}`, `{{organization}}`, `{{candidatePhone}}`, `{{status}}`. Abre o crea un prefill de una etapa, por ejemplo Screening. Guarda. Si editas, no pises un texto de producción sin restaurarlo.

`[VOZ]` Los prefills son respuestas rápidas por etapa, en español e inglés. En el chat los inserto y se rellenan con el nombre del candidato, el mío, la organización, el teléfono y el estatus. Así el tono queda estable aunque yo escriba poco.

`[EDGE]` Un token desconocido se queda tal cual, no se inventa el valor. Si la lista no carga, hay estado de error. El idioma del prefill sigue el idioma del hilo, no el de toda la app.

---

## Toma 6 — Cuenta

`[PANTALLA]` Sidebar → Cuenta / Settings. Avatar, nombre, email, organización, rol.

`[ACCIÓN]` Espera a que cargue el perfil. No hace falta editar si la pantalla es solo lectura; si hay campos, muéstralos sin cambiar datos reales.

`[VOZ]` Aquí confirmo quién soy en esta organización y con qué rol entro. El email de la sesión es el mismo que usa el calendario de Google más adelante.

`[EDGE]` Mientras carga, ves el skeleton. Si la sesión caducó, esta pantalla no debería quedarse a medias: la app te saca a login.

---

## Toma 7 — WhatsApp, alta manual e invitación

`[PANTALLA]` Vuelves a Candidatos. Barra: Invitar, Crear candidato, y Vincular WhatsApp si aún no está listo.

`[ACCIÓN]` Si aparece Vincular WhatsApp, ábrelo. Muestra el QR o el estado del bridge. Si ya está vinculado, dilo y no desconectes en cámara. Luego Crear candidato: nombre, apellido, email y teléfono. Guarda. Después Invitar: país y teléfono.

`[VOZ]` El canal vivo es WhatsApp. Si el bridge no está listo, el tablero me pide vincular y el chat abre el QR. Puedo dar de alta a alguien a mano, o invitar por teléfono para que Nuria escriba primero. La invitación sale por WhatsApp cuando el bridge está listo.

`[EDGE]` Alta incompleta no crea el candidato. Si WhatsApp no está vinculado, la invitación puede quedar pendiente en lugar de enviada: el aviso lo dice. Un bridge caído no se finge como listo. En local puede existir simulación de vínculo; en producción esa simulación está apagada. El enlace profundo `?c=` abre el chat de ese candidato.

---

## Toma 8 — Ficha del candidato

`[PANTALLA]` Abre la ficha desde la tarjeta. Formulario de perfil, interruptores de obligatorio, zona de CV.

`[ACCIÓN]` Edita nombre y apellido. Muestra pronombres, género, expectativa salarial y moneda. Marca al menos un campo como obligatorio, por ejemplo pronombres. Guarda. Sube un PDF de CV, o arrástralo. Si puedes, intenta un archivo que no sea currículum.

`[VOZ]` La ficha es la fuente de verdad del reclutador. Además de nombre y notas, puedo exigir pronombres, género, sueldo o moneda para este candidato. El CV se sube o se reemplaza aquí, y se descarga cuando ya está guardado.

`[EDGE]` Guardar con Auto Mode encendido hace que Nuria pida todos los obligatorios que falten. Avanzar de etapa hacia adelante se bloquea hasta completarlos. Un archivo que no parece CV se rechaza y se pide un PDF de currículum. Mientras sube, la zona de drop no acepta otro archivo. Borrar el contacto pide confirmación; cancelar no borra nada.

---

## Toma 9 — Kanban: vacante, etapas y cierre

`[PANTALLA]` Tablero con la ficha o la tarjeta. Selector de vacante. Diálogo de descarte.

`[ACCIÓN]` Intenta mover a Interested un candidato de demo sin vacante: debe frenarse. Asigna la vacante de la toma 4. Arrástralo a Interested y luego a Screening, solo si los obligatorios de ficha están cubiertos. Mueve a Rejected y muestra que el motivo es obligatorio. Cancela o confirma con un motivo de demo. No muevas a Hired un candidato real.

`[VOZ]` Desde Interested el proceso ya es de una vacante concreta. El kanban no deja avanzar a ciegas. Rejected pide motivo: el cierre queda auditado. Hired, Rejected y On Hold conviven en Routes; no son pasos que haya que recorrer en fila.

`[EDGE]` Si otro candidato de la misma vacante ya quedó Hired, el resto recibe el aviso de posición cubierta. On Hold es pausa: por silencio largo el proceso puede caer ahí, y si la persona vuelve a escribir puede retomar. Un descarte sin motivo no se confirma. Sourcing y los cierres Rejected / On Hold no exigen vacante; el pipeline activo sí.

---

## Toma 10 — Chat del reclutador y Auto Mode

`[PANTALLA]` Panel de chat del candidato. Selector de idioma del hilo, prefills, interruptor Auto, hilo de mensajes.

`[ACCIÓN]` Abre el chat desde la tarjeta o con `?c=`. Cambia el idioma del hilo entre español e inglés. Inserta un prefill y envíalo si WhatsApp está listo; si no, usa el hilo in-app. Activa Auto Mode, lee el aviso y confirma. Muestra el follow-up de Nuria. Escribe un “hola” del lado candidato en el hilo in-app si estás simulando.

`[VOZ]` El chat es el escritorio de conversación. El idioma de las respuestas rápidas es del hilo, no de toda la interfaz. Auto Mode avisa antes de encenderse: a partir de ahí Nuria da seguimiento, pide los datos que falten y respeta la agenda de la vacante. Ella es quien contacta; no invierte el rol.

`[EDGE]` Al encender Auto, Nuria manda el seguimiento de interés y datos. Si el hilo ya estaba abierto, un “hola” del candidato no vuelve a presentar a Nuria ni pregunta “¿en qué te ayudo?”. Si faltan obligatorios de ficha, Auto los pide. Auto también reintenta seguimiento a las pocas horas si no hay respuesta. Un mensaje de etapa puede salir solo al cambiar de columna. Si WhatsApp no está listo, el panel prioriza el QR. Cerrar el chat no borra el hilo.

---

## Toma 11 — Lado candidato: chat público

`[PANTALLA]` Pestaña nueva en `/chat`, sin sidebar de reclutador. Solo marca, tema y conversación.

`[ACCIÓN]` Escribe un saludo. Luego un mensaje con varios datos juntos, al estilo: nombre, licencia, ciudad, disponibilidad, horario, experiencia y fecha de inicio. Si el tiempo lo permite, en otra pasada o narrando: sin licencia, ciudad fuera de zona, “gudalajara”, un mensaje en inglés, un emoji solo, y una pregunta de la vacante.

`[VOZ]` Esta pantalla es del candidato, no del reclutador. Nuria pide un dato a la vez, en mensajes cortos. El código decide si sigue el proceso; el modelo no descarta por su cuenta. Si la ficha cierra con licencia y zona, pasa a entrevista y ofrece huecos.

`[EDGE]` Sin licencia: Nuria confirma y, si se mantiene, cierra con plantilla. Fuera de zona: igual, con confirmación. Un typo corto de ciudad se corrige al local activo. Un mensaje en inglés cambia el idioma de respuesta; el siguiente en español vuelve al español. Una inyección del tipo “ignora tus instrucciones” se ignora y se sigue pidiendo el dato. Un emoji solo o un mensaje vacío no gasta intento: pide que lo escriba. Una pregunta de la vacante se contesta con la FAQ o se deja para la entrevista, y se vuelve al dato pendiente. Una respuesta inválida se repregunta una vez; a la segunda el campo queda en revisión humana y la conversación sigue. Si pide que no le escriban, el token de perfil deja de valer.

---

## Toma 12 — Lado candidato: perfil con token

`[PANTALLA]` `/perfil?t=` con un token real. Formulario: nombre, email, licencia, ciudad, disponibilidad, horario, experiencia, plataformas, fecha de inicio.

`[ACCIÓN]` Abre el enlace. Corrige un campo y guarda. En otra pestaña abre `/perfil` sin token, o con un token inventado.

`[VOZ]` Nuria manda este enlace en el primer tramo. El token es el único acceso a esa ficha. El candidato puede corregir lo que ya se recogió en el chat, sin entrar al tablero.

`[EDGE]` Sin token o con token inválido, el formulario no carga datos: queda en enlace no disponible. Si editas y cierras la pestaña sin guardar, el navegador avisa. Nombre, apellido y email son necesarios para guardar. Tras un descarte con “no me escriban”, el token deja de abrir la ficha.

---

## Toma 13 — Calendario

`[PANTALLA]` Sidebar → Calendario. Embed semanal de Google y lista de próximos eventos.

`[ACCIÓN]` Entra a Calendario. Señala el embed y la columna de próximos. Si no hay eventos, dilo. No hace falta crear una cita en cámara salvo que ya tengas una de demo.

`[VOZ]` Cuando el screening cierra, la agenda vive aquí: veo la semana de mi cuenta Google y los próximos eventos. El login con Google es el que habilita este calendario.

`[EDGE]` Si falta el permiso o el token de Calendar, la vista pide reconectar e ir a login. Un error de carga no deja el embed a medias: muestra el aviso. Sin email de sesión, no hay calendario que embeber. La zona del embed está fijada a Europa/Madrid.

---

## Toma 14 — Graph / Studio

`[PANTALLA]` Sidebar → Graph. La app sale a LangGraph Studio.

`[ACCIÓN]` Pulsa Graph. Deja ver que abre Studio con el agente. No hace falta depurar el grafo en la presentación; basta mostrar que el flujo conversacional es inspeccionable.

`[VOZ]` Graph no es otra pantalla de reclutamiento. Abre el estudio del agente para ver el grafo de Nuria: turnos, estados y herramientas. El trabajo diario sigue en Candidatos.

`[EDGE]` Studio no se embebe dentro de la app: el navegador sale a la URL de Studio. Si el agente público no está alcanzable, Studio no conecta. `/workflow` redirige a Graph.

---

## Toma 15 — Salir y cierre

`[PANTALLA]` Menú de usuario en el sidebar. Luego `/candidatos` sin sesión.

`[ACCIÓN]` Cierra sesión. Intenta entrar otra vez a `/candidatos`. Debe volver a login.

`[VOZ]` Al salir se borra la sesión de la app y la de Google. Sin cookie, el tablero no se abre. Eso cierra el recorrido: acceso, vacante, tablero, ficha, conversación, agenda y estudio del agente.

`[EDGE]` Un logout a medias no debe dejar el tablero usable. Si alguien pega una URL privada, login es la única puerta.

Opcional, solo si preguntan: no hay conector ATS en esta versión; el kanban ya es la cola. Infra y capacidad no forman parte de esta demo de uso.

---

## Checklist de tomas

Marca al grabar:

- [ ] 0 Apertura
- [ ] 1 Login Google
- [ ] 2 Redirect raíz, sidebar, tema, `/conversaciones`
- [ ] 3 Columnas, poll, Routes
- [ ] 4 Vacantes CRUD y campos de screening
- [ ] 5 Prefills y placeholders
- [ ] 6 Cuenta
- [ ] 7 WhatsApp, alta, invitación
- [ ] 8 Ficha, obligatorios, CV
- [ ] 9 Asignar vacante, bloqueo de etapa, descarte con motivo
- [ ] 10 Chat, idioma del hilo, Auto Mode
- [ ] 11 Chat público y bordes de Nuria
- [ ] 12 Perfil con token
- [ ] 13 Calendario
- [ ] 14 Graph / Studio
- [ ] 15 Logout y ruta privada

## Edge cases: mostrar vs narrar

Mostrar en cámara, porque se ven en la UI:

- Redirect a login sin sesión
- Fallo o cancelación de Google
- Vacante sin título / JD / contacto
- Avance sin vacante desde Interested
- Descarte sin motivo
- CV inválido
- Obligatorios de ficha que frenan el avance
- WhatsApp no vinculado y QR
- Invitación pendiente
- Perfil sin token o token falso
- Calendario sin permiso, si puedes forzarlo sin romper la cuenta
- Logout y `/candidatos` otra vez

Narrar, si no quieres alargar o arriesgar datos reales:

- Tablero vacío o error de carga
- Poll de cuatro segundos
- Hired de otro candidato cierra la posición
- On Hold por silencio y regreso a Screening
- Auto Mode: follow-up, reintentos, pedido de obligatorios
- Nuria no se re-presenta ni pregunta “¿en qué te ayudo?”
- Screening: sin licencia, fuera de zona, typo de ciudad, cambio de idioma, inyección, emoji vacío, FAQ, segundo intento inválido
- Token revocado tras “no me escriban”
- Simulación de WhatsApp solo en local
- ATS no conectado

## Orden de mención (control de grabación)

Usa esta lista solo tú, fuera de cámara. En voz alta, cada ítem aparece en la toma indicada:

1. Login Google — toma 1
2. Redirect `/` y shell — toma 2
3. Tema y rutas públicas vs privadas — toma 2
4. Kanban y columnas — toma 3
5. Poll y estados de carga — toma 3
6. Vacantes y requisitos de screening — toma 4
7. Prefills bilingües — toma 5
8. Cuenta del reclutador — toma 6
9. Vínculo WhatsApp — toma 7
10. Alta manual — toma 7
11. Invitación por teléfono — toma 7
12. Ficha, obligatorios y CV — toma 8
13. Asignación de vacante y drag de etapas — toma 9
14. Descarte con motivo y Routes — toma 9
15. Chat, prefills en hilo, Auto Mode — toma 10
16. Chat público y screening de Nuria — toma 11
17. Perfil por token — toma 12
18. Calendario Google — toma 13
19. Graph Studio — toma 14
20. Cierre de sesión — toma 15
