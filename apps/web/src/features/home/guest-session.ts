import { openGuestSessionSchema, type GuestRecognition } from "@ollu/contracts";
import { requestJson } from "@/lib/api";
import { searchFingerprint } from "./search-fingerprint";

export async function openSession(signal: AbortSignal) {
  const request = async () => {
    const storageKey = "ollu.browser-key";
    let recognition: GuestRecognition | undefined;
    try {
      const saved = localStorage.getItem(storageKey);
      const fingerprint = await searchFingerprint();
      if (fingerprint) recognition = {
        fingerprint, browserKey: openGuestSessionSchema.shape.browserKey.safeParse(saved).data,
      };
    } catch {
      // Storage may be disabled. The HttpOnly cookie still works independently.
    }
    const { browserKey, ...session } = await requestJson("/guest/session", openGuestSessionSchema, {
      method: "POST", credentials: "include",
      ...(recognition && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(recognition) }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
    });
    try {
      if (browserKey) localStorage.setItem(storageKey, browserKey);
    } catch {
      // Quota or privacy settings may prevent future recognition.
    }
    return session;
  };
  // Serialize first visits in concurrent tabs until the browser has stored the cookie.
  return navigator.locks
    ? navigator.locks.request("ollu.guest", { signal }, request)
    : request();
}
