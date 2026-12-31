import type { Entitlement } from "./entitlement";

export type Redeemed = { ok: true; entitlement: Entitlement } | { ok: false; error: string };

/** Asks the server about a promo code. The codes live there, never in the app. Shared by the website and the phone. */
export async function redeemPromoCode(code: string, getToken: () => Promise<string | null | undefined>, base = ""): Promise<Redeemed> {
  if (!code.trim()) return { ok: false, error: "Enter a promo code." };
  try {
    const token = await getToken();
    if (!token) return { ok: false, error: "Sign in first." };
    const response = await fetch(`${base}/api/promo`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ code }),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && data?.entitlement) return { ok: true, entitlement: data.entitlement };
    return { ok: false, error: data?.error || "Couldn't check that code. Try again." };
  } catch {
    return { ok: false, error: "Couldn't check that code. Check your connection." };
  }
}
