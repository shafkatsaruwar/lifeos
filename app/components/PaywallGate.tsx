"use client";

import { useState } from "react";
import type { Entitlement } from "@/lib/billing/entitlement";
import { redeemPromoCode } from "@/lib/billing/redeem";
import { getClientAuth } from "@/lib/firebase";
import {
  SUBSCRIPTION_CANCEL_INSTRUCTIONS,
  SUBSCRIPTION_OFFERS,
  SUBSCRIPTION_PRODUCT_NAME,
  SUBSCRIPTION_RENEWAL_TERMS,
} from "@/lib/legal/subscriptionTerms";

type Props = {
  onUnlock: (entitlement: Entitlement) => void;
  onSubscribe?: (offerId: string) => void;
  onClose?: () => void;
  subscribeBusy?: boolean;
  subscribeNote?: string;
};

/** Modal paywall for paid hubs (Work, Study Abroad, Finance). */
export function PaywallGate({
  onUnlock,
  onSubscribe,
  onClose,
  subscribeBusy,
  subscribeNote,
}: Props) {
  const [promo, setPromo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const applyPromo = async () => {
    setBusy(true);
    setError("");
    const result = await redeemPromoCode(promo, async () => getClientAuth()?.currentUser?.getIdToken());
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onUnlock(result.entitlement);
  };

  return (
    <div
      className="paywall-layer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paywall-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div
        className="paywall-card"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="paywall-card-head">
          <p className="eyebrow">LifeOS Pro</p>
          {onClose ? (
            <button type="button" className="paywall-text-btn" onClick={onClose} aria-label="Close">
              Not now
            </button>
          ) : null}
        </div>
        <h1 id="paywall-title">Unlock more hubs</h1>
        <p className="paywall-lead">
          Home and School stay free. Pro unlocks Work, Study Abroad, and Finance.
        </p>

        <div className="paywall-offers">
          {SUBSCRIPTION_OFFERS.map((offer) => {
            const disclosureId = `paywall-disclosure-${offer.id}`;
            return (
              <div key={offer.id} className="paywall-offer-block">
                <button
                  type="button"
                  className="paywall-offer"
                  disabled={!offer.available || subscribeBusy}
                  aria-describedby={disclosureId}
                  onClick={() => onSubscribe?.(offer.id)}
                >
                  <strong>{offer.label}</strong>
                  <span>{offer.priceLabel}</span>
                </button>
                <p id={disclosureId} className="paywall-legal paywall-legal-inline">
                  <strong>Renewal.</strong>{" "}
                  {offer.period === "lifetime"
                    ? "One-time purchase — does not auto-renew."
                    : SUBSCRIPTION_RENEWAL_TERMS}{" "}
                  <strong>Cancel.</strong> {SUBSCRIPTION_CANCEL_INSTRUCTIONS}
                </p>
              </div>
            );
          })}
        </div>

        {subscribeNote ? <p className="paywall-note">{subscribeNote}</p> : null}

        <div className="paywall-promo">
          <label htmlFor="lifeos-promo-code">Promo code</label>
          <div className="paywall-promo-row">
            <input
              id="lifeos-promo-code"
              value={promo}
              onChange={(event) => {
                setPromo(event.target.value);
                if (error) setError("");
              }}
              placeholder="Enter promo code"
              autoComplete="off"
              spellCheck={false}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void applyPromo();
                }
              }}
            />
            <button type="button" className="primary" disabled={busy || !promo.trim()} onClick={() => void applyPromo()}>
              Redeem
            </button>
          </div>
          {error ? <p className="paywall-error" role="alert">{error}</p> : null}
        </div>

        <p className="paywall-footnote">
          {SUBSCRIPTION_PRODUCT_NAME} · <a href="/legal/dmca">Legal</a>
        </p>
      </div>
    </div>
  );
}
