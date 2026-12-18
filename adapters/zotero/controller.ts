import {
  buildYoudaoAudioUrl,
  type CreateWordbookInput,
  EudicWordbookProvider,
  lookupWord,
  MaimemoWordbookProvider,
  type StarDefaultResult,
  type Wordbook,
  WordbookManager,
  type WordbookProvider,
  type WordCheckResult,
  type WordLookupResult,
} from "../../src/index.ts";
import { createZoteroFetch } from "./http.ts";
import { bindPreferencesPane } from "./preferences.ts";
import {
  loadCachedSnapshot,
  loadPluginSettings,
  type PluginSettings,
  saveCachedSnapshot,
  savePluginSettings,
} from "./prefs.ts";
import "./zotero-globals.d.ts";

export interface StarState {
  providerName: string;
  hasToken: boolean;
  defaultWordbookId: string;
  isStarred: boolean;
  bookIds: string[];
  wordbooks: Wordbook[];
}

export const WORDBOOK_MENUPOPUP_ID = "academic-lookup-book-menu";

export class AcademicLookupController {
  private settings: PluginSettings;
  private readonly fetchImpl: typeof fetch;
  private provider: WordbookProvider;
  private readonly manager: WordbookManager;
  private activeAudio: HTMLAudioElement | null = null;
  private initialized = false;
  private paneId = "academic-lookup@zotero.local";
  private prefObservers: unknown[] = [];

  constructor() {
    this.settings = loadPluginSettings();
    this.fetchImpl = createZoteroFetch();
    this.provider = this.createProvider(this.settings);
    this.manager = new WordbookManager({
      provider: this.provider,
      loadSnapshot: () => loadCachedSnapshot(this.settings.wordbookProvider),
      saveSnapshot: (snapshot) => saveCachedSnapshot(snapshot, this.settings.wordbookProvider),
    });
  }

  private createProvider(settings: PluginSettings): WordbookProvider {
    if (settings.wordbookProvider === "eudic") {
      return new EudicWordbookProvider({
        token: settings.eudicToken,
        fetch: this.fetchImpl,
      });
    }
    return new MaimemoWordbookProvider({
      token: settings.token,
      fetch: this.fetchImpl,
    });
  }

  getActiveToken(settings: PluginSettings = this.settings): string {
    return settings.wordbookProvider === "eudic" ? settings.eudicToken : settings.token;
  }

  getActiveDefaultWordbookId(settings: PluginSettings = this.settings): string {
    return settings.wordbookProvider === "eudic"
      ? settings.eudicDefaultWordbookId
      : settings.defaultWordbookId;
  }

  private setActiveDefaultWordbookId(id: string): void {
    if (this.settings.wordbookProvider === "eudic") {
      this.saveSettings({ eudicDefaultWordbookId: id });
    } else {
      this.saveSettings({ defaultWordbookId: id });
    }
  }

  getProviderDisplayName(): string {
    return this.provider.displayName;
  }

  setPaneId(id: string): void {
    if (id) {
      this.paneId = id;
    }
  }

  openPreferences(): void {
    try {
      Zotero.Utilities?.Internal?.openPreferences?.(this.paneId);
    } catch (error) {
      this.logError("Failed to open preferences", error);
    }
  }

  initPreferencesPane(doc: Document): void {
    try {
      bindPreferencesPane(doc, this);
    } catch (error) {
      this.logError("Failed to initialize preferences pane", error);
    }
  }

  private registerPrefObservers(): void {
    if (
      this.prefObservers.length > 0 ||
      typeof Zotero === "undefined" ||
      typeof Zotero.Prefs?.registerObserver !== "function"
    ) {
      return;
    }

    const keys = [
      "extensions.academicLookup.wordbookProvider",
      "extensions.academicLookup.token",
      "extensions.academicLookup.defaultWordbookId",
      "extensions.academicLookup.eudicToken",
      "extensions.academicLookup.eudicDefaultWordbookId",
      "extensions.academicLookup.triggerMode",
      "extensions.academicLookup.accent",
      "extensions.academicLookup.preferredDomains",
    ];

    for (const key of keys) {
      try {
        const observerId = Zotero.Prefs.registerObserver(
          key,
          () => {
            const prevProvider = this.settings.wordbookProvider;
            const prevToken = this.getActiveToken(this.settings);
            this.settings = loadPluginSettings();
            const nextToken = this.getActiveToken(this.settings);
            if (this.settings.wordbookProvider !== prevProvider || nextToken !== prevToken) {
              this.provider = this.createProvider(this.settings);
              this.manager.setProvider(this.provider);
              if (this.settings.wordbookProvider !== prevProvider) {
                this.manager.hydrateFromSnapshot(
                  loadCachedSnapshot(this.settings.wordbookProvider) ?? {
                    wordbooks: [],
                    syncedAt: 0,
                  },
                );
              }
            }
          },
          true,
        );
        if (observerId !== undefined) {
          this.prefObservers.push(observerId);
        }
      } catch (error) {
        this.logError(`Failed to observe preference ${key}`, error);
      }
    }
  }

  private unregisterPrefObservers(): void {
    if (
      this.prefObservers.length === 0 ||
      typeof Zotero === "undefined" ||
      typeof Zotero.Prefs?.unregisterObserver !== "function"
    ) {
      this.prefObservers = [];
      return;
    }
    for (const observerId of this.prefObservers) {
      try {
        Zotero.Prefs.unregisterObserver(observerId);
      } catch {
        // ignore
      }
    }
    this.prefObservers = [];
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    this.settings = loadPluginSettings();
    this.registerPrefObservers();

    try {
      await this.manager.initFromCache();
    } catch (error) {
      this.logError("Failed to hydrate wordbook cache", error);
    }

    if (this.getActiveToken().trim()) {
      this.syncWordbooks().catch((error) => {
        this.logError("Background wordbook sync failed", error);
      });
    }
  }

  destroy(): void {
    this.unregisterPrefObservers();
    this.stopAudio();
    if (typeof Zotero !== "undefined") {
      try {
        Zotero.getMainWindow?.()?.document?.getElementById(WORDBOOK_MENUPOPUP_ID)?.remove();
      } catch {
        // ignore
      }
    }
    this.initialized = false;
  }

  private logError(context: string, error: unknown): void {
    try {
      const msg = error instanceof Error ? error.message : String(error);
      Zotero.debug(`[AcademicLookup] ${context}: ${msg}`);
    } catch {
      // ignore logging failures
    }
  }

  getSettings(): PluginSettings {
    return this.settings;
  }

  saveSettings(partial: Partial<PluginSettings>): PluginSettings {
    const prevProvider = this.settings.wordbookProvider;
    const prevToken = this.getActiveToken(this.settings);
    this.settings = savePluginSettings(partial);
    const nextToken = this.getActiveToken(this.settings);
    if (this.settings.wordbookProvider !== prevProvider || nextToken !== prevToken) {
      this.provider = this.createProvider(this.settings);
      this.manager.setProvider(this.provider);
      if (this.settings.wordbookProvider !== prevProvider) {
        this.manager.hydrateFromSnapshot(
          loadCachedSnapshot(this.settings.wordbookProvider) ?? {
            wordbooks: [],
            syncedAt: 0,
          },
        );
      }
    }
    return this.settings;
  }

  async testConnectionAndSync(): Promise<{
    ok: boolean;
    message: string;
    wordbooks: Wordbook[];
  }> {
    this.provider = this.createProvider(this.settings);
    this.manager.setProvider(this.provider);

    if (!this.getActiveToken().trim()) {
      return {
        ok: false,
        message: `请先输入${this.provider.displayName}开放 API Token`,
        wordbooks: this.getOrderedWordbooks(),
      };
    }

    const check = await this.provider.testConnection();
    if (!check.ok) {
      return {
        ok: false,
        message: check.message ?? "连接失败",
        wordbooks: this.getOrderedWordbooks(),
      };
    }

    const wordbooks = await this.syncWordbooks();
    return {
      ok: true,
      message: `连接成功，已同步 ${wordbooks.length} 个云词本`,
      wordbooks,
    };
  }

  async syncWordbooks(): Promise<Wordbook[]> {
    const books = await this.manager.syncAll();
    const activeDefault = this.getActiveDefaultWordbookId();
    if (activeDefault && !books.some((b) => b.id === activeDefault)) {
      this.setActiveDefaultWordbookId("");
    }
    return this.getOrderedWordbooks();
  }

  async createWordbook(input: CreateWordbookInput, setAsDefault = true): Promise<Wordbook> {
    const created = await this.manager.createWordbook(input);
    if (setAsDefault) {
      this.setActiveDefaultWordbookId(created.id);
    }
    return created;
  }

  getOrderedWordbooks(): Wordbook[] {
    return this.manager.getOrderedWordbooks(this.getActiveDefaultWordbookId());
  }

  async lookup(word: string): Promise<WordLookupResult> {
    return lookupWord(word, {
      fetch: this.fetchImpl,
      maxBilingualExamples: 3,
      includeExamples: false,
    });
  }

  async playAudio(word: string, accent: "us" | "uk", doc?: Document): Promise<void> {
    try {
      this.stopAudio();
      const url = buildYoudaoAudioUrl(word, accent);
      const mainWin =
        typeof Zotero !== "undefined" ? Zotero.getMainWindow?.() ?? undefined : undefined;
      const AudioCtor =
        mainWin?.Audio ?? doc?.defaultView?.Audio ?? (typeof Audio !== "undefined" ? Audio : undefined);
      if (!AudioCtor) {
        throw new Error("当前环境不支持 Audio 播放");
      }

      const audio = new AudioCtor(url);
      this.activeAudio = audio;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        await playPromise;
      }
    } catch (error) {
      this.logError("Audio playback failed", error);
      throw error;
    }
  }

  private stopAudio(): void {
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
      } catch {
        // ignore
      }
      this.activeAudio = null;
    }
  }

  getStarState(word: string): StarState {
    const settings = this.getSettings();
    return {
      providerName: this.provider.displayName,
      hasToken: Boolean(this.getActiveToken(settings).trim()),
      defaultWordbookId: this.getActiveDefaultWordbookId(settings),
      isStarred: this.manager.isStarred(word),
      bookIds: this.manager.getMembership(word),
      wordbooks: this.getOrderedWordbooks(),
    };
  }

  async checkWordAvailable(word: string): Promise<WordCheckResult> {
    return this.manager.checkWordAvailable(word);
  }

  async starDefault(word: string): Promise<StarDefaultResult> {
    const defaultId = this.getActiveDefaultWordbookId();
    if (!defaultId) {
      throw new Error("请先在设置中选择默认收藏词本");
    }
    return this.manager.starToDefault(word, defaultId);
  }

  async toggleBook(
    word: string,
    bookId: string,
    included: boolean,
  ): Promise<{ bookIds: string[]; isStarred: boolean; changed: boolean }> {
    return this.manager.setWordInBook(word, bookId, included);
  }
}
