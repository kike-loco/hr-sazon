import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from "firebase/auth";

const emulatorHost = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST?.trim() ?? "";

const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.app.created",
] as const;

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export function firebaseReady(): boolean {
  if (emulatorHost) return true;
  return Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId);
}

function clientConfig() {
  if (!emulatorHost) {
    return {
      apiKey: firebaseConfig.apiKey,
      authDomain: firebaseConfig.authDomain,
      projectId: firebaseConfig.projectId,
      appId: firebaseConfig.appId,
    };
  }
  return {
    apiKey: firebaseConfig.apiKey || "local",
    authDomain: "127.0.0.1",
    projectId: firebaseConfig.projectId || "hr-challenge-hr",
    appId: firebaseConfig.appId || "local",
  };
}

function emulatorUrl(): string {
  const bare = emulatorHost.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return `http://${bare}`;
}

function authClient(app: FirebaseApp) {
  const auth = getAuth(app);
  if (!emulatorHost || typeof window === "undefined") return auth;
  connectAuthEmulator(auth, emulatorUrl(), { disableWarnings: true });
  return auth;
}

function googleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of CALENDAR_SCOPES) provider.addScope(scope);
  provider.setCustomParameters({ prompt: "consent", access_type: "offline" });
  return provider;
}

export type GoogleSignInResult = {
  idToken: string;
  googleAccessToken?: string;
};

/** Google popup with Calendar scopes; returns Firebase ID token + Google OAuth access token. */
export async function googleSignIn(): Promise<GoogleSignInResult> {
  const config = clientConfig();
  const app = getApps()[0] ?? initializeApp(config);
  const auth = authClient(app);
  const result = await signInWithPopup(auth, googleProvider());
  const idToken = await result.user.getIdToken();
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const googleAccessToken = credential?.accessToken?.trim() || undefined;
  return { idToken, googleAccessToken };
}

/** @deprecated Prefer googleSignIn for Calendar scopes. */
export async function googleIdToken(): Promise<string> {
  const { idToken } = await googleSignIn();
  return idToken;
}

/** Clear Firebase client auth so the next login re-prompts Calendar consent. */
export async function firebaseSignOut(): Promise<void> {
  if (typeof window === "undefined") return;
  const apps = getApps();
  if (!apps[0]) return;
  await signOut(authClient(apps[0]));
}
