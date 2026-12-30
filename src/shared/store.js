// The browser's storage, for the little things a phone or the big screen remembers. It can be missing or
// refuse (blocked cookies, a full disk, some private windows): then it just forgets.
const safe = (area) => ({
  get(key) {
    try {
      return globalThis[area].getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      globalThis[area].setItem(key, value);
    } catch {}
  },
});

/** Kept on this device. */
export const device = safe('localStorage');
/** Kept for as long as this tab is open. */
export const tab = safe('sessionStorage');
