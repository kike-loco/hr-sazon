import { decodeJwt, decodeProtectedHeader, importX509, jwtVerify, type JWTPayload } from "jose";
import type { Session } from "./auth";
import { sessionFromFirebaseClaims } from "./claims";

function claims(payload: JWTPayload, projectId: string): Session {
  const issuer = `https://securetoken.google.com/${projectId}`;
  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (payload.iss !== issuer || !audience.includes(projectId)) throw new Error("identity");
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp < now) throw new Error("expired");
  const email = typeof payload.email === "string" ? payload.email : "";
  const sub = typeof payload.sub === "string" ? payload.sub : "";
  const userId = typeof payload.user_id === "string" ? payload.user_id : "";
  const uid = sub || userId;
  if (!email || !uid) throw new Error("identity");
  const name = typeof payload.name === "string" && payload.name ? payload.name : email;
  const photoURL = typeof payload.picture === "string" && payload.picture ? payload.picture : undefined;
  return sessionFromFirebaseClaims(payload, { uid, email, name, photoURL });
}

async function emulatorCertificates(host: string): Promise<Record<string, string>> {
  const response = await fetch(
    `http://${host}/www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`,
    { signal: AbortSignal.timeout(3000) },
  );
  if (!response.ok) throw new Error("emulator-keys");
  const body = (await response.json()) as Record<string, string>;
  if (!body || typeof body !== "object") throw new Error("emulator-keys");
  return body;
}

export async function sessionFromEmulatorIdToken(idToken: string, projectId: string, host: string): Promise<Session> {
  const bare = host.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const header = decodeProtectedHeader(idToken);
  if (header.alg === "none") return claims(decodeJwt(idToken), projectId);
  const certs = await emulatorCertificates(bare);
  const kid = typeof header.kid === "string" ? header.kid : "";
  const pem = (kid && certs[kid]) || Object.values(certs).find((value) => value.includes("BEGIN CERTIFICATE"));
  if (!pem) throw new Error("emulator-keys");
  const key = await importX509(pem, typeof header.alg === "string" ? header.alg : "RS256");
  const { payload } = await jwtVerify(idToken, key, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });
  return claims(payload, projectId);
}
