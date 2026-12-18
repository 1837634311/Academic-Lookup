import type { WordbookSnapshot } from "../../src/index.ts";
import "./zotero-globals.d.ts";

export type LookupTriggerMode = "auto" | "manual";
export type PronunciationAccent = "us" | "uk";
export type WordbookProviderId = "maimemo" | "eudic";

export interface PluginSettings {
  wordbookProvider: WordbookProviderId;
  token: string;
  defaultWordbookId: string;
  eudicToken: string;
  eudicDefaultWordbookId: string;
  triggerMode: LookupTriggerMode;
  accent: PronunciationAccent;
  preferredDomains: string[];
}

const PREF_PREFIX = "extensions.academicLookup.";
const LEGACY_PREF_PREFIX = "extensions.maimemoLookup.";
const KEY_PROVIDER = `${PREF_PREFIX}wordbookProvider`;
const KEY_TOKEN = `${PREF_PREFIX}token`;
const KEY_DEFAULT_BOOK_ID = `${PREF_PREFIX}defaultWordbookId`;
const KEY_EUDIC_TOKEN = `${PREF_PREFIX}eudicToken`;
const KEY_EUDIC_DEFAULT_BOOK_ID = `${PREF_PREFIX}eudicDefaultWordbookId`;
const KEY_TRIGGER_MODE = `${PREF_PREFIX}triggerMode`;
const KEY_ACCENT = `${PREF_PREFIX}accent`;
const KEY_PREFERRED_DOMAINS = `${PREF_PREFIX}preferredDomains`;
const KEY_CACHED_SNAPSHOT = `${PREF_PREFIX}cachedSnapshot`;
const KEY_EUDIC_CACHED_SNAPSHOT = `${PREF_PREFIX}eudicCachedSnapshot`;

function getStringPref(key: string, fallback = ""): string {
  try {
    const val = Zotero.Prefs.get(key, true);
    if (typeof val === "string" && val.length > 0) {
      return val;
    }
    const legacyKey = key.replace(PREF_PREFIX, LEGACY_PREF_PREFIX);
    const legacyVal = Zotero.Prefs.get(legacyKey, true);
    return typeof legacyVal === "string" && legacyVal.length > 0 ? legacyVal : fallback;
  } catch {
    return fallback;
  }
}

function setStringPref(key: string, value: string): void {
  Zotero.Prefs.set(key, value, true);
}

export function loadPluginSettings(): PluginSettings {
  const rawProvider = getStringPref(KEY_PROVIDER, "maimemo");
  const wordbookProvider: WordbookProviderId = rawProvider === "eudic" ? "eudic" : "maimemo";
  const token = getStringPref(KEY_TOKEN, "");
  const defaultWordbookId = getStringPref(KEY_DEFAULT_BOOK_ID, "");
  const eudicToken = getStringPref(KEY_EUDIC_TOKEN, "");
  const eudicDefaultWordbookId = getStringPref(KEY_EUDIC_DEFAULT_BOOK_ID, "");
  const rawMode = getStringPref(KEY_TRIGGER_MODE, "auto");
  const triggerMode: LookupTriggerMode = rawMode === "manual" ? "manual" : "auto";
  const rawAccent = getStringPref(KEY_ACCENT, "us");
  const accent: PronunciationAccent = rawAccent === "uk" ? "uk" : "us";

  let preferredDomains: string[] = [];
  const rawDomains = getStringPref(KEY_PREFERRED_DOMAINS, "[]");
  try {
    const parsed: unknown = JSON.parse(rawDomains);
    if (Array.isArray(parsed)) {
      preferredDomains = parsed.filter((item): item is string => typeof item === "string");
    }
  } catch {
    preferredDomains = [];
  }

  return {
    wordbookProvider,
    token,
    defaultWordbookId,
    eudicToken,
    eudicDefaultWordbookId,
    triggerMode,
    accent,
    preferredDomains,
  };
}

export function savePluginSettings(partial: Partial<PluginSettings>): PluginSettings {
  if (partial.wordbookProvider !== undefined) {
    setStringPref(KEY_PROVIDER, partial.wordbookProvider === "eudic" ? "eudic" : "maimemo");
  }
  if (partial.token !== undefined) {
    setStringPref(KEY_TOKEN, partial.token.trim());
  }
  if (partial.defaultWordbookId !== undefined) {
    setStringPref(KEY_DEFAULT_BOOK_ID, partial.defaultWordbookId);
  }
  if (partial.eudicToken !== undefined) {
    setStringPref(KEY_EUDIC_TOKEN, partial.eudicToken.trim());
  }
  if (partial.eudicDefaultWordbookId !== undefined) {
    setStringPref(KEY_EUDIC_DEFAULT_BOOK_ID, partial.eudicDefaultWordbookId);
  }
  if (partial.triggerMode !== undefined) {
    setStringPref(KEY_TRIGGER_MODE, partial.triggerMode === "manual" ? "manual" : "auto");
  }
  if (partial.accent !== undefined) {
    setStringPref(KEY_ACCENT, partial.accent === "uk" ? "uk" : "us");
  }
  if (partial.preferredDomains !== undefined) {
    setStringPref(KEY_PREFERRED_DOMAINS, JSON.stringify(partial.preferredDomains));
  }
  return loadPluginSettings();
}

export function loadCachedSnapshot(
  providerId: WordbookProviderId = "maimemo",
): WordbookSnapshot | null {
  const key = providerId === "eudic" ? KEY_EUDIC_CACHED_SNAPSHOT : KEY_CACHED_SNAPSHOT;
  const raw = getStringPref(key, "");
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      Array.isArray((parsed as WordbookSnapshot).wordbooks) &&
      typeof (parsed as WordbookSnapshot).syncedAt === "number"
    ) {
      return parsed as WordbookSnapshot;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCachedSnapshot(
  snapshot: WordbookSnapshot,
  providerId: WordbookProviderId = "maimemo",
): void {
  const key = providerId === "eudic" ? KEY_EUDIC_CACHED_SNAPSHOT : KEY_CACHED_SNAPSHOT;
  setStringPref(key, JSON.stringify(snapshot));
}
