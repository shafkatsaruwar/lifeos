import {
  canAccessPaidHubs,
  entitlementStatusLabel,
  grantLifetimeAccess,
  isEntitled,
  isHubVisibleInNav,
  isPaidHub,
  promoEntitlement,
  redeemSuccessMessage,
} from "../lib/billing/entitlement";
import { SUBSCRIPTION_OFFERS } from "../lib/legal/subscriptionTerms";

describe("entitlement / promo", () => {
  const now = new Date("2026-10-13T12:00:00.000Z");

  it("a year code lasts a year", () => {
    const entitlement = promoEntitlement("year", now);
    expect(entitlement.status).toBe("promo");
    expect(canAccessPaidHubs(entitlement, now)).toBe(true);
    const expires = Date.parse(entitlement.expiresAt!);
    expect(expires - now.getTime()).toBe(365 * 24 * 60 * 60 * 1000);
    expect(isEntitled(entitlement, new Date(expires + 1))).toBe(false);
    expect(redeemSuccessMessage(entitlement)).toMatch(/one year/i);
  });

  it("a lifetime code never ends", () => {
    const entitlement = promoEntitlement("lifetime", now);
    expect(entitlement).toMatchObject({ status: "pro", source: "promo" });
    expect(canAccessPaidHubs(entitlement, new Date("2099-01-01T00:00:00.000Z"))).toBe(true);
    expect(entitlementStatusLabel(entitlement, now)).toMatch(/Lifetime/i);
    expect(redeemSuccessMessage(entitlement)).toMatch(/for life/i);
  });

  it("people who already unlocked Pro keep it", () => {
    expect(isEntitled({ status: "pro", source: "promo", unlockedAt: "2026-01-01T00:00:00.000Z", promoCode: "an old code" }, now)).toBe(true);
  });

  it("treats Home/School as free and Work/Study Abroad/Treasury as paid hubs", () => {
    expect(isPaidHub("Life")).toBe(false);
    expect(isPaidHub("School")).toBe(false);
    expect(isPaidHub("Work")).toBe(true);
    expect(isPaidHub("Study Abroad")).toBe(true);
    expect(isPaidHub("Treasury")).toBe(true);
  });

  it("supports lifetime Pro without expiry", () => {
    const life = grantLifetimeAccess("stripe", now);
    expect(canAccessPaidHubs(life, now)).toBe(true);
    expect(entitlementStatusLabel(life, now)).toMatch(/Lifetime/i);
  });

  it("prices Pro at 4.99 / 49.99 / 99.99", () => {
    expect(SUBSCRIPTION_OFFERS.map((o) => o.priceLabel)).toEqual([
      "$4.99/month",
      "$49.99/year",
      "$99.99 once",
    ]);
  });

  it("hides Pro hubs from nav when locked even if enable flags are still true", () => {
    const legacyOn = {
      enableLifeOS: true,
      enableSchoolOS: true,
      enableCareerOS: true,
      enableWorkOS: true,
      enableStudyAbroad: true,
      enableTreasuryOS: true,
    };
    expect(isHubVisibleInNav("Life", legacyOn, now)).toBe(true);
    expect(isHubVisibleInNav("Home", legacyOn, now)).toBe(true);
    expect(isHubVisibleInNav("School", legacyOn, now)).toBe(true);
    expect(isHubVisibleInNav("Career", legacyOn, now)).toBe(true);
    expect(isHubVisibleInNav("Work", legacyOn, now)).toBe(false);
    expect(isHubVisibleInNav("Study Abroad", legacyOn, now)).toBe(false);
    expect(isHubVisibleInNav("Treasury", legacyOn, now)).toBe(false);

    const entitled = { ...legacyOn, entitlement: grantLifetimeAccess("promo", now) };
    expect(isHubVisibleInNav("Work", entitled, now)).toBe(true);
    expect(isHubVisibleInNav("Work", { ...entitled, enableWorkOS: false }, now)).toBe(false);
    expect(isHubVisibleInNav("Career", { ...legacyOn, enableCareerOS: false }, now)).toBe(false);
  });
});
