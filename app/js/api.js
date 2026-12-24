// Talks to the Teacher's Pet server, the same one the iPhone app uses. Both values below are public:
// a publishable key only lets the app ask to sign in. Recall.ai and Claude keys never leave the server.
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
// On this Mac the test page runs beside a small relay (web/dev.py) that passes requests on to the server.
export const SERVER = LOCAL ? location.origin : "https://mpuzcwxhltktnonhxqgs.supabase.co";
const KEY = "sb_publishable_0hk2PaT7VgJvKfFdGFg7Ww_j5UZmh8P";
const SESSION = "tp.session";

export class ServerError extends Error {
  constructor(message, status = 0, code = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Each browser signs in quietly with its own anonymous account, kept on this device.
let session = null;
try { session = JSON.parse(localStorage.getItem(SESSION) || "null"); } catch { session = null; }
let renewing = null;

function store(response) {
  session = {
    accessToken: response.access_token,
    refreshToken: response.refresh_token,
    expiresAt: Date.now() + response.expires_in * 1000,
    userID: response.user?.id,
  };
  localStorage.setItem(SESSION, JSON.stringify(session));
  return session;
}

async function auth(path, body) {
  const response = await send(`${SERVER}/auth/v1/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: KEY },
    body: JSON.stringify(body),
  });
  return store(response);
}

async function renew() {
  if (session?.refreshToken) {
    try {
      return await auth("token?grant_type=refresh_token", { refresh_token: session.refreshToken });
    } catch (error) {
      if (![400, 401, 403].includes(error.status)) throw error;
      // The sign-in is gone (removed on the server): start a new one.
    }
  }
  return auth("signup", {});
}

export async function token() {
  if (session && session.expiresAt - Date.now() > 60_000) return session.accessToken;
  if (!renewing) renewing = renew().finally(() => { renewing = null; });
  return (await renewing).accessToken;
}

/** Opens another account on this browser with the one-time token the server gave after an email code.
 *  Returns the sign-in it replaced, so the server can bring that account's classes across. */
export async function openAccount(tokenHash) {
  const previous = session;
  await auth("verify", { type: "magiclink", token_hash: tokenHash });
  return previous;
}

/** Forgets this browser's sign-in (signing out, or after the account was deleted). */
export function resetSession() {
  session = null;
  localStorage.removeItem(SESSION);
}

async function send(url, init) {
  let response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ServerError("Couldn't reach the Teacher's Pet server. Check your internet connection.");
  }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    const message = data?.error?.message ?? data?.msg ?? data?.message ?? `The server answered ${response.status}. Try again.`;
    throw new ServerError(message, response.status, data?.error?.code ?? data?.error_code ?? null);
  }
  return data;
}

async function call(method, path, body) {
  for (let attempt = 1; ; attempt++) {
    const headers = { authorization: `Bearer ${await token()}`, apikey: KEY };
    if (body !== undefined) headers["content-type"] = "application/json";
    try {
      return await send(`${SERVER}/functions/v1/api/${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      if (error.status === 401 && attempt === 1) {
        if (session) session.expiresAt = 0;
        continue;
      }
      throw error;
    }
  }
}

export const api = {
  get: (path) => call("GET", path),
  post: (path, body = {}) => call("POST", path, body),
  patch: (path, body) => call("PATCH", path, body),
  delete: (path) => call("DELETE", path),

  /** Puts a file into the one-time upload link the server gave. */
  async upload(file, link, contentType) {
    await send(link, { method: "PUT", headers: { "content-type": contentType, apikey: KEY }, body: file });
  },
};
