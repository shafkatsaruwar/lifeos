import { createHash } from "crypto";
import { applyPatch, closeLock, enterPin, isOpen, normalizeFinance, PHONE_AWAY_MS, signedInJustNow, startPin, touchLock, type FinanceLock, type PinTask } from "../lib/finance";

const digest = async (text: string) => createHash("sha256").update(text).digest("hex");
const T = Date.parse("2026-12-29T18:00:00Z");

/** Types PINs one after another, like a person would. */
async function type(task: PinTask, pins: string[], lock?: FinanceLock, now = T) {
  let state = startPin(task);
  for (const pin of pins) {
    const next = await enterPin(task, state, pin, lock, digest, now);
    if ("done" in next) return next;
    state = next;
  }
  return state;
}
async function set(pin: string) {
  const result = await type("set", [pin, pin]);
  return normalizeFinance(applyPatch({}, (result as { patch: object }).patch as never)).settings.lock!;
}
beforeEach(closeLock);

it("saves a PIN without saving the PIN", async () => {
  const lock = await set("4071");
  expect(JSON.stringify(lock)).not.toContain("4071");
  expect((await set("4071")).hash).not.toBe(lock.hash);
  expect(await type("set", ["1111"])).toMatchObject({ step: "new", error: expect.stringMatching(/easy/) });
  expect(await type("set", ["1234"])).toMatchObject({ step: "new" });
  expect(await type("set", ["4071", "4072"])).toMatchObject({ step: "new", error: expect.stringMatching(/match/) });
});

it("starts locked, opens with the PIN, and locks after a minute away", async () => {
  const lock = await set("4071");
  closeLock();
  expect(isOpen(lock, PHONE_AWAY_MS, T)).toBe(false);
  expect(isOpen(undefined, PHONE_AWAY_MS, T)).toBe(true);
  expect(await type("open", ["4070"], lock)).toMatchObject({ error: "That's not it. Try again." });
  expect(await type("open", ["4071"], lock)).toEqual({ done: true, patch: undefined });
  expect(isOpen(lock, PHONE_AWAY_MS, T + 59_000)).toBe(true);
  touchLock(T + 50_000);
  expect(isOpen(lock, PHONE_AWAY_MS, T + 100_000)).toBe(true);
  expect(isOpen(lock, PHONE_AWAY_MS, T + 111_000)).toBe(false);
  // A PIN changed on another device locks this one.
  expect(isOpen(await set("9031"), PHONE_AWAY_MS, T)).toBe(true);
  expect(isOpen(lock, PHONE_AWAY_MS, T)).toBe(false);
});

it("slows down guessing, even with the right PIN", async () => {
  const lock = await set("4071");
  for (let i = 0; i < 4; i += 1) await type("open", ["0001"], lock);
  expect(await type("open", ["0001"], lock)).toMatchObject({ error: "That's not it. Wait 30 seconds and try again." });
  expect(await type("open", ["4071"], lock, T + 29_000)).toMatchObject({ error: "Too many tries. Wait 1 second." });
  expect(await type("open", ["0001"], lock, T + 31_000)).toMatchObject({ error: expect.stringMatching(/Wait 60 seconds/) });
  expect(await type("open", ["4071"], lock, T + 95_000)).toMatchObject({ done: true });
});

it("asks for the old PIN to change it or turn it off", async () => {
  const lock = await set("4071");
  expect(await type("change", ["0001", "5082", "5082"], lock)).not.toHaveProperty("done");
  const changed = await type("change", ["4071", "5082", "5082"], lock);
  expect(changed).toMatchObject({ done: true, patch: { "settings/lock": { hash: expect.any(String) } } });
  expect(await type("remove", ["4071"], lock)).toMatchObject({ patch: { "settings/lock": null } });
});

it("lets you reset it only right after signing in", () => {
  expect(signedInJustNow("Tue, 29 Dec 2026 17:58:00 GMT", T)).toBe(true);
  expect(signedInJustNow("Tue, 29 Dec 2026 17:50:00 GMT", T)).toBe(false);
  expect(signedInJustNow(undefined, T)).toBe(false);
});
