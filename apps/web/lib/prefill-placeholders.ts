/** Tokens recruiters can embed in Prefill templates (`{{name}}`). */
export const PREFILL_PLACEHOLDERS = [
  {
    key: "candidateName",
    example: "{{candidateName}}",
    descriptionKey: "placeholderCandidateName",
  },
  {
    key: "recruiterName",
    example: "{{recruiterName}}",
    descriptionKey: "placeholderRecruiterName",
  },
  {
    key: "organization",
    example: "{{organization}}",
    descriptionKey: "placeholderOrganization",
  },
  {
    key: "candidatePhone",
    example: "{{candidatePhone}}",
    descriptionKey: "placeholderCandidatePhone",
  },
  {
    key: "status",
    example: "{{status}}",
    descriptionKey: "placeholderStatus",
  },
] as const;

export type PrefillPlaceholderKey = (typeof PREFILL_PLACEHOLDERS)[number]["key"];

export type PrefillVars = Partial<Record<PrefillPlaceholderKey, string>>;

const TOKEN = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g;

/** Replace `{{tokens}}` with vars; unknown tokens stay as-is. */
export function interpolatePrefill(template: string, vars: PrefillVars): string {
  return template.replace(TOKEN, (match, raw: string) => {
    const key = raw as PrefillPlaceholderKey;
    const value = vars[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    return match;
  });
}
