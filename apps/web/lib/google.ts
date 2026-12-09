import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Session } from "./auth";
import { sessionFromFirebaseClaims } from "./claims";
import { sessionFromEmulatorIdToken } from "./emulator-token";

const keys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

export async function sessionFromIdToken(idToken: string): Promise<Session> {
  const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || (emulator ? "hr-challenge-hr" : "");
  if (emulator) return sessionFromEmulatorIdToken(idToken, projectId || "hr-challenge-hr", emulator);
  if (!projectId) throw new Error("firebase");
  const { payload } = await jwtVerify(idToken, keys, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });
  const email = typeof payload.email === "string" ? payload.email : "";
  const uid = typeof payload.sub === "string" ? payload.sub : "";
  if (!email || !uid) throw new Error("identity");
  const name = typeof payload.name === "string" && payload.name ? payload.name : email;
  const photoURL = typeof payload.picture === "string" && payload.picture ? payload.picture : undefined;
  return sessionFromFirebaseClaims(payload, { uid, email, name, photoURL });
}
