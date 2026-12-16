import {
  LOCKED_REQUIRED_FIELDS,
  normalizeRequiredFields,
  type ScreeningFieldId,
} from "@sazon/screening";

/** Candidate override wins when present; otherwise the linked job list. */
export function effectiveRequiredFields(
  candidateFields: unknown,
  jobFields: unknown,
): ScreeningFieldId[] {
  if (Array.isArray(candidateFields)) return normalizeRequiredFields(candidateFields);
  return normalizeRequiredFields(jobFields ?? [...LOCKED_REQUIRED_FIELDS]);
}
