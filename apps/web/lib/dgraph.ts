/**
 * Dgraph HTTP client with optional ACL login (X-Dgraph-AccessToken).
 * Service credentials come from DGRAPH_USER / DGRAPH_PASSWORD (Compose: hr-web).
 * App-level tenancy still uses Firebase custom claims in Next route handlers.
 */

const dgraphUrl = process.env.DGRAPH_URL?.replace(/\/$/, "");

type TokenCache = { accessJWT: string; refreshJWT: string; expiresAt: number };

let cache: TokenCache | null = null;

function credentials(): { user: string; password: string } | null {
  const user = process.env.DGRAPH_USER?.trim();
  const password = process.env.DGRAPH_PASSWORD?.trim();
  if (!user || !password) return null;
  return { user, password };
}

async function login(userid: string, password: string): Promise<TokenCache> {
  if (!dgraphUrl) throw new Error("dgraph url");
  const response = await fetch(`${dgraphUrl}/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userid, password }),
  });
  if (!response.ok) throw new Error(`dgraph login ${response.status}`);
  const body = (await response.json()) as {
    data?: { accessJWT?: string; refreshJWT?: string };
    accessJWT?: string;
    refreshJWT?: string;
  };
  const accessJWT = body.data?.accessJWT ?? body.accessJWT;
  const refreshJWT = body.data?.refreshJWT ?? body.refreshJWT ?? "";
  if (!accessJWT) throw new Error("dgraph login token");
  // Access tokens are short-lived; refresh a minute early.
  return { accessJWT, refreshJWT, expiresAt: Date.now() + 8 * 60 * 1000 };
}

async function refresh(refreshJWT: string): Promise<TokenCache> {
  if (!dgraphUrl) throw new Error("dgraph url");
  const response = await fetch(`${dgraphUrl}/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refreshJWT }),
  });
  if (!response.ok) throw new Error(`dgraph refresh ${response.status}`);
  const body = (await response.json()) as {
    data?: { accessJWT?: string; refreshJWT?: string };
    accessJWT?: string;
    refreshJWT?: string;
  };
  const accessJWT = body.data?.accessJWT ?? body.accessJWT;
  const nextRefresh = body.data?.refreshJWT ?? body.refreshJWT ?? refreshJWT;
  if (!accessJWT) throw new Error("dgraph refresh token");
  return { accessJWT, refreshJWT: nextRefresh, expiresAt: Date.now() + 8 * 60 * 1000 };
}

async function accessToken(): Promise<string | undefined> {
  const creds = credentials();
  if (!creds || !dgraphUrl) return undefined;
  if (cache && cache.expiresAt > Date.now()) return cache.accessJWT;
  if (cache?.refreshJWT) {
    try {
      cache = await refresh(cache.refreshJWT);
      return cache.accessJWT;
    } catch {
      cache = null;
    }
  }
  cache = await login(creds.user, creds.password);
  return cache.accessJWT;
}

export function dgraphConfigured(): boolean {
  return Boolean(dgraphUrl);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientNetworkError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.message} ${error.cause ?? ""}` : String(error);
  return /ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|fetch failed|socket|network/i.test(msg);
}

export async function dgraphFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!dgraphUrl) throw new Error("dgraph url");
  const maxAttempts = 4;
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const token = await accessToken();
      const headers = new Headers(init.headers);
      if (token) headers.set("X-Dgraph-AccessToken", token);
      const response = await fetch(`${dgraphUrl}${path}`, { ...init, headers });
      if (response.status === 401 && credentials()) {
        cache = null;
        const retryToken = await accessToken();
        const retryHeaders = new Headers(init.headers);
        if (retryToken) retryHeaders.set("X-Dgraph-AccessToken", retryToken);
        return fetch(`${dgraphUrl}${path}`, { ...init, headers: retryHeaders });
      }
      if ((response.status === 502 || response.status === 503) && attempt < maxAttempts - 1) {
        await sleep(250 * (attempt + 1) * (attempt + 1));
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (!isTransientNetworkError(error) || attempt === maxAttempts - 1) throw error;
      await sleep(250 * (attempt + 1) * (attempt + 1));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
