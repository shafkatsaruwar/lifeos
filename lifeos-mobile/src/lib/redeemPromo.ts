import { redeemPromoCode } from "../../../lib/billing/redeem";
import { API_BASE } from "./api";
import { auth } from "./firebase";

/** The codes are checked by the server. */
export const redeemPromo = (code: string) => redeemPromoCode(code, async () => auth?.currentUser?.getIdToken(), API_BASE);
