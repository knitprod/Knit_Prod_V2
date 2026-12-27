export type ThemeMode = 'light' | 'dark';

export interface UiPreferences {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  columnWidths: Record<string, Record<string, number>>;
}

const PREFS_KEY = 'epyllion_v2_ui_prefs';

const DEFAULT_PREFS: UiPreferences = {
  theme: 'light',
  sidebarCollapsed: false,
  columnWidths: {},
};

/**
 * Only harmless UI preferences are stored in localStorage.
 * Business records, tokens, and user profiles stay strictly in RAM.
 */
export function loadUiPreferences(): UiPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      columnWidths:
        parsed.columnWidths && typeof parsed.columnWidths === 'object'
          ? parsed.columnWidths
          : {},
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveUiPreferences(prefs: UiPreferences): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyThemeToDom(theme: ThemeMode): void {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

/**
 * Scrubs any legacy browser storage keys holding business data or credentials.
 */
export function purgeLegacyBusinessStorage(): void {
  try {
    const keepKeys = new Set([PREFS_KEY]);
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (
        k &&
        !keepKeys.has(k) &&
        !k.startsWith('ui_cols_') &&
        /supabase|epyllion|knit|ledger|user|token|auth|db/i.test(k)
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
    window.sessionStorage.clear();
  } catch {
    // Ignore storage access issues
  }
}
