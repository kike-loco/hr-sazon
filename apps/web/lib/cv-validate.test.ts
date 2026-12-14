import assert from "node:assert/strict";
import { test } from "node:test";
import { extractPdfText, scoreCvText, validateCvBuffer } from "./cv-validate.ts";

test("scoreCvText accepts resume-like text", () => {
  const r = scoreCvText(
    "Juan Pérez — Experiencia laboral en Rappi. Educación: preparatoria. Skills: moto y GPS. Curriculum vitae 2024.",
  );
  assert.equal(r.ok, true);
  assert.ok(r.score >= 35);
});

test("scoreCvText rejects invoice-like text", () => {
  const r = scoreCvText(
    "Factura A-123 RFC: XAXX010101000 Subtotal 1000 IVA 160 Total 1160 Recibo de pago.",
  );
  assert.equal(r.ok, false);
});

test("scoreCvText rejects too short", () => {
  assert.equal(scoreCvText("hola").ok, false);
});

test("validateCvBuffer txt resume", () => {
  const buf = Buffer.from(
    "Maria Lopez CV Experiencia: 3 años delivery. Educación secundaria. Habilidades: bicicleta.",
    "utf8",
  );
  const r = validateCvBuffer("cv.txt", buf);
  assert.equal(r.ok, true);
});

test("extractPdfText pulls parenthetical strings", () => {
  const fake = Buffer.from("%PDF-1.4\nBT (Experiencia laboral Rappi) Tj ET", "latin1");
  const text = extractPdfText(fake);
  assert.match(text, /Experiencia|Rappi/i);
});
