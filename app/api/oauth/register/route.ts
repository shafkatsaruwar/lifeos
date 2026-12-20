import { NextRequest, NextResponse } from "next/server";
import { registerClient } from "@/lib/mcp/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" };

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

/** Dynamic client registration (RFC 7591). The client id itself carries the redirect URIs. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { redirect_uris?: unknown; client_name?: unknown } | null;
  const uris = Array.isArray(body?.redirect_uris)
    ? body!.redirect_uris.filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u))
    : [];
  if (!uris.length) {
    return NextResponse.json({ error: "invalid_redirect_uri" }, { status: 400, headers: CORS });
  }
  return NextResponse.json(
    {
      client_id: registerClient(uris),
      client_name: typeof body?.client_name === "string" ? body.client_name : undefined,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: CORS },
  );
}
