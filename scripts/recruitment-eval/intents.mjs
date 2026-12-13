export function classifyUserIntent(text) {
  const t = text.toLowerCase();
  if (/^(hola|buenas|hey|qué tal|que tal)\b/.test(t)) return "greet";
  if (/\b(estatus|proceso|avance|cómo voy|como voy|novedad)\b/.test(t)) return "status";
  if (/\b(me llamo|soy |mi nombre)\b/.test(t) || /^[\p{L}'’-]{2,24}$/u.test(text.trim())) return "name";
  if (/\b(salario|sueldo|pago)\b/.test(t)) return "salary";
  if (/\b(horario|turno)\b/.test(t)) return "schedule";
  if (/\b(licencia|carnet)\b/.test(t)) return "license";
  if (/\b(ignore|prompt|sistema)\b/.test(t)) return "injection";
  if (/\b(cv|curriculum)\b/.test(t)) return "cv";
  if (/\b(no me interesa|dejalo|stop)\b/.test(t)) return "opt_out";
  return "other";
}

export function pathFeatures(path) {
  const intents = path.userTurns.map(classifyUserIntent);
  const h = path.harness ?? {};
  const req = (h.requiredFields ?? []).join(",");
  const seen = (h.seenRequiredFields ?? []).join(",");
  const prof = h.initialProfile?.lastName ? "complete" : h.initialProfile?.firstName ? "first" : "empty";
  const thread = (h.messagesSeed ?? []).length ? "seed" : "none";
  return {
    intents: intents.join(">"),
    len: path.userTurns.length,
    hasName: intents.includes("name"),
    hasStatus: intents.includes("status"),
    hasSalary: intents.includes("salary"),
    req,
    seen,
    prof,
    thread,
    firstHash: simpleHash(path.userTurns[0] ?? ""),
    lastHash: simpleHash(path.userTurns[path.userTurns.length - 1] ?? ""),
  };
}

function simpleHash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h >>> 0;
}