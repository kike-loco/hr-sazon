import type { JWTPayload } from "jose";
import { ORGANIZATION_ID, RECRUITER_ROLE, type Session } from "./auth";

/**
 * Map Firebase ID-token custom claims into the app session.
 * These claims bridge into Dgraph ACL usage at the Next.js API layer:
 * - organizationId / orgId → tenant scope (filter + future Dgraph group mapping)
 * - role → capability (reclutador, admin, …)
 * - recruiterId → owner key (defaults to Firebase uid)
 */
function asString(value: unknown): string {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

export function sessionFromFirebaseClaims(
  payload: JWTPayload,
  identity: { uid: string; email: string; name: string; photoURL?: string },
): Session {
  const organizationId =
    asString(payload.organizationId) || asString(payload.orgId) || ORGANIZATION_ID;
  const role = asString(payload.role) || RECRUITER_ROLE;
  return {
    uid: identity.uid,
    email: identity.email,
    name: identity.name,
    organizationId,
    photoURL: identity.photoURL,
    role,
  };
}

/** Prefer explicit recruiterId claim; otherwise Firebase uid. */
export function recruiterIdFromSession(session: Session, payload?: JWTPayload): string {
  const claimed = payload ? asString(payload.recruiterId) : "";
  return claimed || session.uid;
}

/**
 * Dgraph ACL service accounts (Compose) vs Firebase claims:
 * - Containers authenticate to Alpha as hr-web / hr-mastra / hr-wa (predicate ACL).
 * - Recruiters authenticate with Firebase; Next route handlers enforce claim-derived
 *   organizationId + recruiterId on Candidate rows before mutate/query results return.
 */
/** ACL group names (distinct from user xids hr-web / hr-mastra / hr-wa). */
export const DGRAPH_ACL_GROUPS = {
  web: "acl-web",
  mastra: "acl-mastra",
  wa: "acl-wa",
} as const;
