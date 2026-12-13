#!/usr/bin/env node
import { chatCompletion, parseJsonLoose } from "./llm.mjs";

export async function judgePathWithLlm(result, preflight) {
  const transcript = result.turns
    .map((t, i) => `Turn ${i + 1}\nU: ${t.user}\nNuria: ${t.reply}\n(missing=${t.missing ?? "none"})`)
    .join("\n\n");
  const ref = preflight?.referenceReplies?.length
    ? `Referencia preflight:\n${preflight.referenceReplies.map((r, i) => `${i + 1}. ${r}`).join("\n")}`
    : "";
  const prompt = `Eres auditor de calidad de chat de reclutamiento WhatsApp (MX).
${ref}

Transcript real:
${transcript}

¿El flujo es apropiado? Falla si: tono robótico extremo, pide dato ya dado, ignora estatus con perfil incompleto de forma incorrecta (status_ok con gaps), repite misma pregunta sin avance, más de una intención confusa por turno.
JSON: { "appropriate": boolean, "reasons": string[], "severity": "low"|"medium"|"high" }`;
  const res = await chatCompletion({
    messages: [{ role: "user", content: prompt }],
    temperature: 0.1,
    max_tokens: 512,
  });
  return parseJsonLoose(res.choices[0].message.content);
}