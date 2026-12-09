export const ORGANIZATION_ID = "hr-challenge";

/** App role for recruiters signed into the dashboard. */
export const RECRUITER_ROLE = "reclutador";

export type Session = {
  uid: string;
  email: string;
  name: string;
  organizationId: string;
  /** Google/Firebase profile photo when the ID token includes `picture`. */
  photoURL?: string;
  /** Dashboard role; defaults to reclutador. */
  role?: string;
};

const secret = process.env.SESSION_SECRET ?? "sazon-session";

async function hmac(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return [...new Uint8Array(sig)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function encode(session: Session): string {
  const bytes = new TextEncoder().encode(JSON.stringify(session));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decode(payload: string): Session | null {
  try {
    const padded = payload.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes)) as Session;
    if (!data.uid || !data.email) return null;
    return {
      uid: data.uid,
      email: data.email,
      name: data.name || data.email,
      organizationId: data.organizationId || ORGANIZATION_ID,
      photoURL: typeof data.photoURL === "string" && data.photoURL ? data.photoURL : undefined,
      role: typeof data.role === "string" && data.role ? data.role : RECRUITER_ROLE,
    };
  } catch {
    return null;
  }
}

export async function signSession(session: Session): Promise<string> {
  const payload = encode(session);
  return `${payload}.${await hmac(payload)}`;
}

export async function readSession(cookie: string | undefined): Promise<Session | null> {
  if (!cookie?.includes(".")) return null;
  const [payload, mac] = cookie.split(".");
  if (!payload || !mac || (await hmac(payload)) !== mac) return null;
  return decode(payload);
}

export const e2eSession: Session = {
  uid: "e2e",
  email: "recruiter@hr-challenge.test",
  name: "Recruiter",
  organizationId: ORGANIZATION_ID,
  role: RECRUITER_ROLE,
};

export function sessionFor(uid: string): Session {
  return {
    uid,
    email: `${uid}@hr-challenge.test`,
    name: uid,
    organizationId: ORGANIZATION_ID,
    role: RECRUITER_ROLE,
  };
}
