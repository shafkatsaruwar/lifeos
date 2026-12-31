/** @jest-environment node */
import { POST } from "@/app/api/promo/route";
import { redeemPromoCode } from "@/lib/billing/redeem";

jest.mock("@/lib/kept/server", () => ({
  requireKeptAuth: async (request: Request) => {
    if (request.headers.get("authorization") !== "Bearer good") throw new Error("Sign in first.");
    return { uid: "u", idToken: "good" };
  },
}));

const ask = (code: unknown, token = "good") => POST(new Request("http://x/api/promo", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ code }) }) as never);

afterEach(() => {
  delete process.env.LIFEOS_YEAR_CODE;
  delete process.env.LIFEOS_LIFETIME_CODE;
});

it("only takes the codes in the server's settings, from someone signed in", async () => {
  process.env.LIFEOS_YEAR_CODE = "a-whole-year";
  process.env.LIFEOS_LIFETIME_CODE = "forever-and-ever";
  expect((await (await ask(" a-whole-year ")).json()).entitlement.status).toBe("promo");
  expect((await (await ask("forever-and-ever")).json()).entitlement.status).toBe("pro");
  expect((await ask("nope")).status).toBe(400);
  expect((await ask("a-whole-year", "bad")).status).toBe(401);
});
it("no codes set, or one that's easy to guess, means no code works", async () => {
  for (const code of ["", undefined, "undefined", null]) expect((await ask(code)).status).toBe(400);
  process.env.LIFEOS_YEAR_CODE = "short";
  expect((await ask("short")).status).toBe(400);
});
it("the app says what went wrong", async () => {
  const token = async () => "good";
  expect(await redeemPromoCode("  ", token)).toEqual({ ok: false, error: "Enter a promo code." });
  expect(await redeemPromoCode("x", async () => null)).toEqual({ ok: false, error: "Sign in first." });
  const real = global.fetch;
  global.fetch = (async () => { throw new Error("offline"); }) as never;
  expect(await redeemPromoCode("x", token)).toMatchObject({ ok: false, error: expect.stringMatching(/connection/) });
  global.fetch = (async (_: string, init: RequestInit) => ask(JSON.parse(String(init.body)).code)) as never;
  process.env.LIFEOS_YEAR_CODE = "a-whole-year";
  expect(await redeemPromoCode("a-whole-year", token)).toMatchObject({ ok: true, entitlement: { status: "promo" } });
  global.fetch = real;
});
