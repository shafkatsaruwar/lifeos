import { NextRequest, NextResponse } from "next/server";
import { authServerMetadata, originOf } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  return NextResponse.json(authServerMetadata(originOf(request.url)), {
    headers: { "Access-Control-Allow-Origin": "*" },
  });
}
