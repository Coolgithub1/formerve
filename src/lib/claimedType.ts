import { typeByCode } from "@/lib/algorithm/personalityTypes";

// The type a visitor says they are, when the thumb in the trench coat asks "Do ya know your type?"
// before the quiz. Kept in localStorage so the results page can hold them to it ("Told ya.").

export const CLAIMED_TYPE_KEY = "scrollmi-claimed-type";

/** Uppercase four-letter code, or null for anything that isn't one of the 16 types. */
function normalize(code: string | null | undefined): string | null {
  if (!code) return null;
  const upper = code.trim().toUpperCase();
  return typeByCode(upper) ? upper : null;
}

/** The claimed type (e.g. "INTJ"), or null: none claimed, a mangled value, on the server, or storage blocked. */
export function getClaimedType(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return normalize(window.localStorage.getItem(CLAIMED_TYPE_KEY));
  } catch {
    return null; // storage disabled (private mode, blocked cookies)
  }
}

/** Store a claim, or forget it with null. Anything that isn't one of the 16 codes is forgotten too. */
export function setClaimedType(code: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const valid = normalize(code);
    if (valid) window.localStorage.setItem(CLAIMED_TYPE_KEY, valid);
    else window.localStorage.removeItem(CLAIMED_TYPE_KEY);
  } catch {
    // storage disabled: the claim just isn't remembered
  }
}

// A results link can be shared, so the results page only holds the visitor to their claim when
// it's showing the result of the quiz they just took here (not a friend's link).
const OWN_RESULT_KEY = "scrollmi-own-result";

/** Called as the quiz hands over its result: this result is the visitor's own. */
export function markOwnResult(code: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(OWN_RESULT_KEY, code.toUpperCase());
  } catch {
    // storage disabled: no comparison on the results page
  }
}

/** The claim to compare with a result: only when that result is the visitor's own. */
export function getClaimedTypeFor(resultCode: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    if (window.sessionStorage.getItem(OWN_RESULT_KEY) !== resultCode.toUpperCase()) return null;
  } catch {
    return null;
  }
  return getClaimedType();
}
