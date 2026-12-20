import { NextRequest, NextResponse } from "next/server";
import { exchangeToken } from "@/lib/mcp/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" };

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(request: NextRequest) {
  const params = new URLSearchParams(await request.text());
  const result = exchangeToken(params);
  const headers = { ...CORS, "Cache-Control": "no-store" };
  if ("error" in result) return NextResponse.json(result, { status: 400, headers });
  return NextResponse.json(result, { headers });
}
