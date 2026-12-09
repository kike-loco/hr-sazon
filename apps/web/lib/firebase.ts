import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithPopup } from "firebase/auth";

const emulatorHost = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST?.trim() ?? "";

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

export async function googleIdToken(): Promise<string> {
  const config = clientConfig();
  const app = getApps()[0] ?? initializeApp(config);
  const result = await signInWithPopup(authClient(app), new GoogleAuthProvider());
  return result.user.getIdToken();
}
