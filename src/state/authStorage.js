export const REMEMBER_EMAIL_KEY = "imperio-v2-remembered-email";
export const KEEP_SESSION_KEY = "imperio-v2-keep-session";
export const RECOVERY_KEY = "imperio-v2-password-recovery";

export function authStorage(local, tab, recoveryLink = false) {
  return {
    getItem(key) {
      return tab.getItem(key) ?? local.getItem(key);
    },
    setItem(key, value) {
      const keep = !recoveryLink && !tab.getItem(RECOVERY_KEY) && local.getItem(KEEP_SESSION_KEY) === "yes";
      (keep ? tab : local).removeItem(key);
      (keep ? local : tab).setItem(key, value);
    },
    removeItem(key) {
      local.removeItem(key);
      tab.removeItem(key);
    }
  };
}
