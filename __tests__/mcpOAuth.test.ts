import { createHash } from "crypto";
import {
  accessTokenValid,
  clientRedirectAllowed,
  exchangeToken,
  issueCode,
  registerClient,
  sign,
  verify,
} from "@/lib/mcp/oauth";

const env = { LIFEOS_MCP_TOKEN: "secret-a", LIFEOS_USER_ID: "owner-uid" } as unknown as NodeJS.ProcessEnv;
const otherEnv = { ...env, LIFEOS_MCP_TOKEN: "secret-b" } as NodeJS.ProcessEnv;
const redirect = "https://claude.ai/api/mcp/auth_callback";
const verifier = "a-long-random-pkce-verifier-string-1234567890";
const challenge = createHash("sha256").update(verifier).digest("base64url");

function codeParams(code: string, clientId: string, extra: Record<string, string> = {}) {
  return new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: clientId,
    redirect_uri: redirect,
    code_verifier: verifier,
    ...extra,
  });
}

describe("MCP OAuth", () => {
  test("signed payloads reject tampering, wrong kind and wrong key", () => {
    const token = sign({ k: "access", sub: "owner-uid" }, env);
    expect(verify(token, "access", env)?.sub).toBe("owner-uid");
    expect(verify(token, "refresh", env)).toBeNull();
    expect(verify(token, "access", otherEnv)).toBeNull();
    expect(verify(token.replace(/^./, "x"), "access", env)).toBeNull();
    expect(verify(sign({ k: "access", exp: 1 }, env), "access", env)).toBeNull();
  });

  test("client ids only allow their own redirect URIs", () => {
    const clientId = registerClient([redirect], env);
    expect(clientRedirectAllowed(clientId, redirect, env)).toBe(true);
    expect(clientRedirectAllowed(clientId, "https://evil.example/cb", env)).toBe(false);
  });

  test("full code flow gives a working access token and refresh", () => {
    const clientId = registerClient([redirect], env);
    const code = issueCode({ sub: "owner-uid", clientId, redirectUri: redirect, challenge }, env);
    const tokens = exchangeToken(codeParams(code, clientId), env);
    if ("error" in tokens) throw new Error(tokens.error);
    expect(accessTokenValid(tokens.access_token, env)).toBe(true);

    const refreshed = exchangeToken(
      new URLSearchParams({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: clientId }),
      env,
    );
    expect("access_token" in refreshed).toBe(true);
  });

  test("wrong PKCE verifier, redirect or user is refused", () => {
    const clientId = registerClient([redirect], env);
    const code = issueCode({ sub: "owner-uid", clientId, redirectUri: redirect, challenge }, env);
    expect(exchangeToken(codeParams(code, clientId, { code_verifier: "nope" }), env)).toEqual({ error: "invalid_grant" });
    expect(exchangeToken(codeParams(code, clientId, { redirect_uri: "https://x.example" }), env)).toEqual({ error: "invalid_grant" });

    const strangerCode = issueCode({ sub: "stranger", clientId, redirectUri: redirect, challenge }, env);
    expect(exchangeToken(codeParams(strangerCode, clientId), env)).toEqual({ error: "access_denied" });
    expect(accessTokenValid(sign({ k: "access", sub: "stranger" }, env), env)).toBe(false);
  });
});
