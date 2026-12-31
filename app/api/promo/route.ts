import { NextRequest, NextResponse } from "next/server";
import { promoEntitlement } from "@/lib/billing/entitlement";
import { requireKeptAuth } from "@/lib/kept/server";

/** Too short and somebody could guess it. */
const SHORTEST = 10;

const matches = (typed: string, code?: string) => Boolean(code && code.trim().length >= SHORTEST && typed === code.trim());

/** Checks a promo code against the ones in the server's settings. With none set, no code works. */
export async function POST(request: NextRequest) {
  try {
    await requireKeptAuth(request);
  } catch {
    return NextResponse.json({ error: "Sign in again, then retry." }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const typed = typeof body?.code === "string" ? body.code.trim() : "";
  if (matches(typed, process.env.LIFEOS_LIFETIME_CODE)) return NextResponse.json({ entitlement: promoEntitlement("lifetime") });
  if (matches(typed, process.env.LIFEOS_YEAR_CODE)) return NextResponse.json({ entitlement: promoEntitlement("year") });
  return NextResponse.json({ error: "That promo code isn’t valid." }, { status: 400 });
}
