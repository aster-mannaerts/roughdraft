const WIDE_MODE_STORAGE_KEY = "roughdraft:wide-mode";

export function readWideModePreference(): boolean {
  try {
    return localStorage.getItem(WIDE_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeWideModePreference(wide: boolean) {
  try {
    if (wide) localStorage.setItem(WIDE_MODE_STORAGE_KEY, "1");
    else localStorage.removeItem(WIDE_MODE_STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode); the toggle still works per session.
  }
}
