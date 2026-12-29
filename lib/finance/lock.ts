import { newId } from "./records";
import type { FinanceLock, FinancePatch } from "./types";

/**
 * Keeps people who pick up your unlocked phone or laptop out of Finance.
 * It's a lock on the screen. It doesn't encrypt what's saved in your account.
 */
export const PIN_LENGTH = 4;
/** On the phone: a minute away from Finance locks it. */
export const PHONE_AWAY_MS = 60_000;
/** On the website: five minutes without a tap or a key. */
export const WEB_IDLE_MS = 5 * 60_000;
/** Forgot it? Signing in again shows it's you, for this long. */
export const FRESH_SIGN_IN_MS = 5 * 60_000;
const FREE_TRIES = 5;
const MAX_WAIT_MS = 15 * 60_000;

export type Digest = (text: string) => Promise<string>;

// Memory only, so it always starts locked.
let openHash = "";
let seenAt = 0;
let wrong = 0;
let blockedUntil = 0;

export const isOpen = (lock: FinanceLock | undefined, limit: number, now = Date.now()) =>
  !lock || (openHash === lock.hash && now - seenAt < limit);
export const touchLock = (now = Date.now()) => { seenAt = now; };
export const closeLock = () => { openHash = ""; };
export function openLock(lock: FinanceLock, now = Date.now()) {
  openHash = lock.hash;
  seenAt = now;
  wrong = 0;
  blockedUntil = 0;
}

async function makeLock(pin: string, digest: Digest): Promise<FinanceLock> {
  const salt = newId() + newId();
  return { salt, hash: await digest(`${salt}:${pin}`) };
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const waitText = (ms: number) => (ms > 60_000 ? plural(Math.ceil(ms / 60_000), "minute") : plural(Math.ceil(ms / 1000), "second"));
const tooEasy = (pin: string) => /^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin);

export type PinTask = "open" | "set" | "change" | "remove";
export type PinStep = "current" | "new" | "repeat";
export type PinState = { step: PinStep; first?: string; error?: string };
export const startPin = (task: PinTask): PinState => ({ step: task === "set" ? "new" : "current" });
export const PIN_PROMPT: Record<PinStep, string> = { current: "Enter your PIN", new: "Pick a 4-digit PIN", repeat: "Type it once more" };

/** One finished PIN entry. Gives the next step, or `done` with what to save. */
export async function enterPin(
  task: PinTask,
  state: PinState,
  pin: string,
  lock: FinanceLock | undefined,
  digest: Digest,
  now = Date.now(),
): Promise<PinState | { done: true; lock?: FinanceLock; patch?: FinancePatch }> {
  if (state.step === "current") {
    if (!lock) return { done: true };
    if (now < blockedUntil) return { step: "current", error: `Too many tries. Wait ${waitText(blockedUntil - now)}.` };
    if ((await digest(`${lock.salt}:${pin}`)) !== lock.hash) {
      wrong += 1;
      const wait = wrong < FREE_TRIES ? 0 : Math.min(30_000 * 2 ** (wrong - FREE_TRIES), MAX_WAIT_MS);
      blockedUntil = now + wait;
      return { step: "current", error: wait ? `That's not it. Wait ${waitText(wait)} and try again.` : "That's not it. Try again." };
    }
    openLock(lock, now);
    if (task === "change") return { step: "new" };
    return { done: true, patch: task === "remove" ? { "settings/lock": null } : undefined };
  }
  if (state.step === "new") return tooEasy(pin) ? { step: "new", error: "That one's easy to guess. Pick another." } : { step: "repeat", first: pin };
  if (pin !== state.first) return { step: "new", error: "Those didn't match. Start over." };
  const next = await makeLock(pin, digest);
  openLock(next, now);
  return { done: true, lock: next, patch: { "settings/lock": next } };
}

/** `lastSignIn` is the time Firebase gives for the account. */
export const signedInJustNow = (lastSignIn: string | undefined, now = Date.now()) => {
  const at = Date.parse(lastSignIn ?? "");
  return Number.isFinite(at) && now - at < FRESH_SIGN_IN_MS;
};
