/** LifeOS hub entitlement — promo unlock + paid plans for paid hubs only. */

export const PROMO_ACCESS_MS = 365 * 24 * 60 * 60 * 1000;

/** Hubs that require LifeOS Pro. Home (Life) and School stay free. */
export const PAID_HUB_NAMES = ["Work", "Study Abroad", "Treasury"] as const;

export type PaidHubName = (typeof PAID_HUB_NAMES)[number];

export const PAID_HUB_ENABLE_KEYS = [
  "enableWorkOS",
  "enableStudyAbroad",
  "enableTreasuryOS",
] as const;

export type PaidHubEnableKey = (typeof PAID_HUB_ENABLE_KEYS)[number];

export type EntitlementStatus = "none" | "promo" | "pro";

export type EntitlementSource = "promo" | "stripe" | "app_store";

export type Entitlement = {
  status: EntitlementStatus;
  /** ISO timestamp when access ends (promo / timed pro). Omit for lifetime. */
  expiresAt?: string;
  unlockedAt?: string;
  source?: EntitlementSource;
  /** Saved by older versions. Not used. */
  promoCode?: string;
};

export type SettingsWithEntitlement = {
  entitlement?: Entitlement | null;
};

export function isPaidHub(name: string): boolean {
  return (PAID_HUB_NAMES as readonly string[]).includes(name);
}

export function isPaidHubEnableKey(key: string): key is PaidHubEnableKey {
  return (PAID_HUB_ENABLE_KEYS as readonly string[]).includes(key);
}

export function isEntitled(
  entitlement?: Entitlement | null,
  now: Date = new Date(),
): boolean {
  if (!entitlement || entitlement.status === "none") return false;
  if (!entitlement.expiresAt) {
    // Untimed pro / lifetime promo — treat as entitled.
    return entitlement.status === "pro" || entitlement.status === "promo";
  }
  const ends = Date.parse(entitlement.expiresAt);
  if (Number.isNaN(ends)) return false;
  return ends > now.getTime();
}

/** What a promo code unlocks. The codes themselves are only on the server: app/api/promo. */
export function promoEntitlement(kind: "year" | "lifetime", now: Date = new Date()): Entitlement {
  const unlockedAt = now.toISOString();
  if (kind === "lifetime") return { status: "pro", source: "promo", unlockedAt };
  return { status: "promo", source: "promo", unlockedAt, expiresAt: new Date(now.getTime() + PROMO_ACCESS_MS).toISOString() };
}

export function redeemSuccessMessage(entitlement: Entitlement): string {
  if (!entitlement.expiresAt && (entitlement.status === "pro" || entitlement.status === "promo")) {
    return "LifeOS Pro unlocked for life.";
  }
  return "Paid hubs unlocked for one year.";
}

/** Human label for Settings / paywall status chip. */
export function entitlementStatusLabel(
  entitlement?: Entitlement | null,
  now: Date = new Date(),
): string {
  if (!isEntitled(entitlement, now)) return "Locked";
  if (!entitlement?.expiresAt) {
    return "LifeOS Pro · Lifetime";
  }
  if (entitlement.status === "promo") {
    const until = new Date(entitlement.expiresAt).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    return `Founder access · until ${until}`;
  }
  const until = new Date(entitlement.expiresAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `LifeOS Pro · until ${until}`;
}

export function formatEntitlementExpiry(
  entitlement?: Entitlement | null,
): string | null {
  if (!entitlement?.expiresAt) return null;
  const ends = Date.parse(entitlement.expiresAt);
  if (Number.isNaN(ends)) return null;
  return new Date(ends).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/** One-time lifetime Pro (no expiry). */
export function grantLifetimeAccess(
  source: EntitlementSource = "stripe",
  now: Date = new Date(),
): Entitlement {
  return {
    status: "pro",
    source,
    unlockedAt: now.toISOString(),
  };
}

export function canAccessPaidHubs(
  entitlement?: Entitlement | null,
  now: Date = new Date(),
): boolean {
  return isEntitled(entitlement, now);
}

/**
 * Whether a hub should appear in the sidebar / tab bar.
 * Matches Settings → Hubs toggle display: Pro hubs need entitlement AND enable !== false.
 * Free hubs (Life/School/Career) only need enable !== false.
 */
export function isHubVisibleInNav(
  name: string,
  options: {
    entitlement?: Entitlement | null;
    enableLifeOS?: boolean;
    enableSchoolOS?: boolean;
    enableWorkOS?: boolean;
    enableCareerOS?: boolean;
    enableStudyAbroad?: boolean;
    enableTreasuryOS?: boolean;
  },
  now: Date = new Date(),
): boolean {
  const unlocked = canAccessPaidHubs(options.entitlement, now);
  if (name === "Life" || name === "Home" || name === "Dashboard") return options.enableLifeOS !== false;
  if (name === "School") return options.enableSchoolOS !== false;
  if (name === "Career") return options.enableCareerOS !== false;
  if (name === "Work") return unlocked && options.enableWorkOS !== false;
  if (name === "Study Abroad") return unlocked && options.enableStudyAbroad !== false;
  if (name === "Treasury") return unlocked && options.enableTreasuryOS !== false;
  return true;
}
