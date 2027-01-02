import * as Crypto from "expo-crypto";
import { useEffect, useState } from "react";

/** SHA-256 of the owner's email, same as `lib/owner.ts` on the website, so the address itself isn't in the code. */
const OWNER = "6c2397d4b6dbcaddb1532ddcd51fd729aec0b4aba3c074163ca1b579845df0de";

/** False until it's sure. */
export function useIsOwner(email?: string | null): boolean {
  const [owner, setOwner] = useState<string | null>(null);
  useEffect(() => {
    if (!email) return;
    let current = true;
    Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, email.trim().toLowerCase())
      .then((hash) => current && setOwner(hash === OWNER ? email : null))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [email]);
  return Boolean(email) && owner === email;
}
