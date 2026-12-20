import { NextRequest, NextResponse } from "next/server";
import { originOf, protectedResourceMetadata } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  return NextResponse.json(protectedResourceMetadata(originOf(request.url)), {
    headers: { "Access-Control-Allow-Origin": "*" },
  });
}
