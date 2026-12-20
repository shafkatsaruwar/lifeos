import { NextRequest, NextResponse } from "next/server";
import { clientRedirectAllowed, firebaseUidFromIdToken, issueCode } from "@/lib/mcp/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The sign-in page posts the user's Firebase ID token here and gets the redirect back to Claude. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, string> | null;
  const clientId = body?.client_id || "";
  const redirectUri = body?.redirect_uri || "";
  const challenge = body?.code_challenge || "";

  if (!clientRedirectAllowed(clientId, redirectUri)) {
    return NextResponse.json({ error: "This connection link is not valid. Start again from Claude." }, { status: 400 });
  }
  if (!challenge || body?.code_challenge_method !== "S256") {
    return NextResponse.json({ error: "Missing PKCE challenge." }, { status: 400 });
  }

  const uid = await firebaseUidFromIdToken(body?.id_token || "");
  const owner = (process.env.LIFEOS_USER_ID || "").trim();
  if (!uid || !owner || uid !== owner) {
    return NextResponse.json({ error: "This Google account can't connect this LifeOS." }, { status: 403 });
  }

  const target = new URL(redirectUri);
  target.searchParams.set("code", issueCode({ sub: uid, clientId, redirectUri, challenge }));
  if (body?.state) target.searchParams.set("state", body.state);
  return NextResponse.json({ redirect: target.toString() });
}
