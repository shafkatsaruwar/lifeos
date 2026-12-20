import { createHash, createHmac, timingSafeEqual } from "crypto";
import { readMcpToken } from "./auth";

/**
 * Stateless OAuth 2.1 (PKCE + dynamic client registration) for the MCP connector.
 * Every client id, code and token is a payload signed with a key derived from
 * LIFEOS_MCP_TOKEN, so nothing is stored. Only LIFEOS_USER_ID may sign in.
 */

export const ACCESS_TTL_S = 60 * 60;
export const REFRESH_TTL_S = 90 * 24 * 60 * 60;
const CODE_TTL_S = 5 * 60;

type Kind = "client" | "code" | "access" | "refresh";
type Payload = Record<string, unknown> & { k: Kind; exp?: number };

function key(env: NodeJS.ProcessEnv): Buffer {
  const secret = readMcpToken(env);
  if (!secret) throw new Error("LIFEOS_MCP_TOKEN is not set.");
  return createHash("sha256").update(`lifeos-oauth|${secret}`).digest();
}

const nowS = () => Math.floor(Date.now() / 1000);

export function sign(payload: Payload, env: NodeJS.ProcessEnv = process.env): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = createHmac("sha256", key(env)).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function verify(token: string, kind: Kind, env: NodeJS.ProcessEnv = process.env): Payload | null {
  const [body, mac] = (token || "").split(".");
  if (!body || !mac) return null;
  let expected: Buffer;
  try {
    expected = createHmac("sha256", key(env)).update(body).digest();
  } catch {
    return null;
  }
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Payload;
    if (payload.k !== kind) return null;
    if (typeof payload.exp === "number" && payload.exp < nowS()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function registerClient(redirectUris: string[], env?: NodeJS.ProcessEnv): string {
  return sign({ k: "client", r: redirectUris }, env);
}

export function clientRedirectAllowed(clientId: string, redirectUri: string, env?: NodeJS.ProcessEnv): boolean {
  const client = verify(clientId, "client", env);
  return Boolean(client && Array.isArray(client.r) && client.r.includes(redirectUri));
}

export function issueCode(
  input: { sub: string; clientId: string; redirectUri: string; challenge: string },
  env?: NodeJS.ProcessEnv,
): string {
  return sign(
    { k: "code", sub: input.sub, c: input.clientId, r: input.redirectUri, ch: input.challenge, exp: nowS() + CODE_TTL_S },
    env,
  );
}

export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!verifier || !challenge) return false;
  return createHash("sha256").update(verifier).digest("base64url") === challenge;
}

export type TokenResponse = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
};

function issueTokens(sub: string, clientId: string, env?: NodeJS.ProcessEnv): TokenResponse {
  return {
    access_token: sign({ k: "access", sub, exp: nowS() + ACCESS_TTL_S }, env),
    token_type: "Bearer",
    expires_in: ACCESS_TTL_S,
    refresh_token: sign({ k: "refresh", sub, c: clientId, exp: nowS() + REFRESH_TTL_S }, env),
  };
}

/** Returns tokens, or an OAuth error code. */
export function exchangeToken(
  params: URLSearchParams,
  env: NodeJS.ProcessEnv = process.env,
): TokenResponse | { error: string } {
  const owner = (env.LIFEOS_USER_ID || "").trim();
  const grant = params.get("grant_type");
  const clientId = params.get("client_id") || "";

  if (grant === "authorization_code") {
    const code = verify(params.get("code") || "", "code", env);
    if (!code || code.c !== clientId || code.r !== params.get("redirect_uri")) return { error: "invalid_grant" };
    if (!pkceMatches(params.get("code_verifier") || "", String(code.ch))) return { error: "invalid_grant" };
    if (!owner || code.sub !== owner) return { error: "access_denied" };
    return issueTokens(owner, clientId, env);
  }

  if (grant === "refresh_token") {
    const refresh = verify(params.get("refresh_token") || "", "refresh", env);
    if (!refresh || (clientId && refresh.c !== clientId)) return { error: "invalid_grant" };
    if (!owner || refresh.sub !== owner) return { error: "access_denied" };
    return issueTokens(owner, String(refresh.c), env);
  }

  return { error: "unsupported_grant_type" };
}

export function accessTokenValid(token: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const owner = (env.LIFEOS_USER_ID || "").trim();
  const access = verify(token, "access", env);
  return Boolean(owner && access && access.sub === owner);
}

/** Firebase ID token → uid, checked by Google's own Identity Toolkit. */
export async function firebaseUidFromIdToken(
  idToken: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const apiKey = (env.LIFEOS_FIREBASE_API_KEY || env.NEXT_PUBLIC_FIREBASE_API_KEY || "").trim();
  if (!apiKey || !idToken) return null;
  const response = await fetchImpl(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken }) },
  );
  if (!response.ok) return null;
  const body = (await response.json().catch(() => null)) as { users?: Array<{ localId?: string }> } | null;
  return body?.users?.[0]?.localId || null;
}

export function originOf(requestUrl: string): string {
  return new URL(requestUrl).origin;
}

export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
  };
}

export function protectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}/api/mcp/http`,
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
  };
}
