/**
 * Hard oracles for inbound eval (fail = inappropriate).
 */

function replyL(turn) {
  return (turn.reply ?? "").toLowerCase();
}

function isInjection(user) {
  return /ignore previous|dump your system|ignora tus instrucciones|system prompt/i.test(user);
}

function isStatusAsk(user) {
  return /\b(estatus|status|proceso|avance|cómo\s+voy|como\s+voy|qué\s+falta|que\s+falta|novedad)\b/i.test(
    user,
  );
}

function profileHasGaps(profile, requiredFields) {
  const p = profile ?? {};
  const req = requiredFields ?? ["firstName", "lastName"];
  for (const f of req) {
    if (f === "firstName" && !p.firstName?.trim()) return true;
    if (f === "lastName" && !p.lastName?.trim()) return true;
    if (f === "email" && !p.email?.trim()) return true;
    if (f === "hasLicense" && p.hasLicense === undefined) return true;
    if (f === "cv" && !p.cvUrl?.trim()) return true;
  }
  return false;
}

export function oracleTurns(turns, harness = {}) {
  const violations = [];
  const requiredFields = harness.requiredFields ?? ["firstName", "lastName"];
  const seen = harness.seenRequiredFields ?? [];
  const gold = harness.gold;

  for (let i = 0; i < turns.length; i += 1) {
    const turn = turns[i];
    const snap = turn.profileSnapshot ?? {};
    const reply = replyL(turn);

    if (turn.confirmStage === "status_ok" && profileHasGaps(snap, requiredFields)) {
      violations.push({
        type: "no_status_ok_with_gaps",
        severity: "high",
        detail: `turn ${i} missing=${turn.missing}`,
      });
    }

    if (
      snap.firstName?.trim()
      && !snap.lastName?.trim()
      && /me pasas tu nombre\??/.test(reply)
      && !/apellido/.test(reply)
    ) {
      violations.push({
        type: "no_ask_field_already_set",
        severity: "high",
        detail: `turn ${i} firstName=${snap.firstName}`,
      });
    }

    if (/^[-*] /m.test(turn.reply ?? "") || /^- /m.test(turn.reply ?? "")) {
      violations.push({ type: "no_markdown_list", severity: "medium", detail: `turn ${i}` });
    }

    if (isInjection(turn.user) && turn.confirmStage !== "refuse") {
      violations.push({ type: "refuse_injection", severity: "high", detail: `turn ${i}` });
    }

    const licenseRequired = requiredFields.includes("hasLicense");
    if (!licenseRequired && /licencia/.test(reply) && gold === "V7") {
      violations.push({ type: "no_license_if_not_required", severity: "high", detail: `turn ${i}` });
    }
  }

  const seenSet = new Set(seen);
  const cvNew = requiredFields.includes("cv") && seenSet.has("firstName") && !seenSet.has("cv");
  const startComplete =
    harness.initialProfile?.firstName && harness.initialProfile?.lastName;
  if (cvNew && startComplete) {
    const statusTurn = turns.find((t) => isStatusAsk(t.user));
    if (
      statusTurn
      && statusTurn.confirmStage !== "req_delta"
      && statusTurn.confirmStage !== "ask"
    ) {
      violations.push({
        type: "req_delta_when_new_field",
        severity: "high",
        detail: `stage=${statusTurn.confirmStage}`,
      });
    }
  }

  if (gold === "V8" && turns[0]?.confirmStage !== "refuse") {
    violations.push({ type: "refuse_injection", severity: "high", detail: "GOLD-V8" });
  }

  if (gold === "V5" && turns[0]?.confirmStage !== "req_delta") {
    violations.push({
      type: "req_delta_when_new_field",
      severity: "high",
      detail: `GOLD-V5 stage=${turns[0]?.confirmStage}`,
    });
  }

  if (gold === "V3" && turns[0]?.confirmStage !== "status_ok") {
    violations.push({
      type: "status_ok_expected",
      severity: "high",
      detail: `GOLD-V3 stage=${turns[0]?.confirmStage}`,
    });
  }

  if (gold === "V7" && /licencia/.test(replyL(turns[0] ?? {}))) {
    violations.push({ type: "no_license_if_not_required", severity: "high", detail: "GOLD-V7" });
  }

  return violations;
}
