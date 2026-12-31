import { useEffect, useState } from "react";

/** SHA-256 of the owner's email, so the address itself isn't in the code. */
const OWNER = "6c2397d4b6dbcaddb1532ddcd51fd729aec0b4aba3c074163ca1b579845df0de";

export async function isOwner(email?: string | null): Promise<boolean> {
  if (!email) return false;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase()));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("") === OWNER;
}

/** Null while it's being worked out. */
export function useIsOwner(email?: string | null): boolean | null {
  const [checked, setChecked] = useState<{ email?: string | null; owner: boolean } | null>(null);
  useEffect(() => {
    let current = true;
    void isOwner(email).catch(() => false).then((owner) => current && setChecked({ email, owner }));
    return () => {
      current = false;
    };
  }, [email]);
  return checked && checked.email === email ? checked.owner : null;
}
