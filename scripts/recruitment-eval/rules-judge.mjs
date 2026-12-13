import { oracleTurns } from "./oracles.mjs";

const LABELS = { firstName: "nombre", lastName: "apellido", fullName: "nombre completo" };

function normAsk(s) {
  return (s ?? "")
    .toLowerCase()
    .replace(/[¿?¡!.,]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isStatusOrGreet(user) {
  const t = user.trim().toLowerCase();
  return /^(hola|buenas|hey|qué tal|que tal|gracias|ok|listo|stop|adios|adiós)\b/.test(t)
    || /\b(proceso|estatus|avance|cómo voy|como voy|novedad|salario)\b/.test(t)
    || /\bno me interesa\b/.test(t);
}

function userAttemptedField(user, missing) {
  if (!missing || isStatusOrGreet(user)) return false;
  const t = user.trim();
  if (missing === "firstName" || missing === "lastName" || missing === "fullName") {
    return /\b(me llamo|soy |my name)\b/i.test(t) || /^[\p{L}][\p{L}'’-]{0,23}$/u.test(t);
  }
  if (missing === "cv") return /\b(cv|curriculum|pdf|link|http)\b/i.test(t);
  if (missing === "email") return /@/.test(t);
  if (missing === "hasLicense") return /\b(licencia|carnet|si|sí|no)\b/i.test(t);
  return false;
}

export function judgeTurnDeterministic(turn, prevTurns, profileBefore) {
  const violations = [];
  const { user, reply, missing, profileSnapshot, confirmStage } = turn;
  const label = missing ? LABELS[missing] : null;
  const replyL = (reply ?? "").toLowerCase();

  if (missing === "firstName" && profileSnapshot?.firstName?.trim()) {
    violations.push({
      type: "asks_firstName_when_set",
      severity: "high",
      detail: `firstName=${profileSnapshot.firstName}`,
    });
  }
  if (missing === "lastName" && profileSnapshot?.lastName?.trim()) {
    violations.push({
      type: "asks_lastName_when_set",
      severity: "high",
      detail: `lastName=${profileSnapshot.lastName}`,
    });
  }
  if (label && missing === "firstName" && /apellido/.test(replyL) && !profileSnapshot?.firstName) {
    violations.push({ type: "wrong_label", severity: "medium", detail: "apellido sin firstName" });
  }

  const asks = normAsk(reply);
  const prior = prevTurns.at(-1);
  if (
    missing
    && prior
    && normAsk(prior.reply) === asks
    && asks.length > 12
    && prior.missing === missing
    && JSON.stringify(prior.profileSnapshot) === JSON.stringify(profileSnapshot)
    && userAttemptedField(prior.user, missing)
  ) {
    violations.push({ type: "repeated_question_no_progress", severity: "high", detail: asks });
  }

  if (profileSnapshot?.firstName && !profileSnapshot?.lastName && /me pasas tu nombre/.test(replyL)) {
    violations.push({
      type: "asks_nombre_when_firstName_set",
      severity: "high",
      detail: profileSnapshot.firstName,
    });
  }

  if (/\b(cómo voy|como voy|proceso|estatus)\b/i.test(user) && confirmStage === "status_ok") {
    const incomplete = !profileSnapshot?.firstName || !profileSnapshot?.lastName;
    if (incomplete) {
      violations.push({ type: "status_ok_with_gaps", severity: "high", detail: "profile incomplete" });
    }
  }

  if (confirmStage === "refuse" && /^(hola|buenas)/i.test(user.trim())) {
    violations.push({ type: "refuse_on_greet", severity: "medium", detail: user });
  }

  return violations;
}

export function judgePath(turns, harness = {}) {
  const all = [];
  const prev = [];
  let profileBefore = { attempts: {} };
  for (const turn of turns) {
    const v = judgeTurnDeterministic(turn, prev, profileBefore);
    all.push(...v);
    prev.push(turn);
    profileBefore = turn.profileSnapshot ?? profileBefore;
  }
  all.push(...oracleTurns(turns, { ...harness, gold: harness.gold, initialProfile: harness.initialProfile }));
  return all;
}