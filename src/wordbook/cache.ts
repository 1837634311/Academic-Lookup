import {
  appendWordToContent,
  extractWordsFromContent,
  normalizeWordKey,
  removeWordFromContent,
} from "./content.ts";
import type {
  CreateWordbookInput,
  Wordbook,
  WordbookProvider,
  WordbookSnapshot,
} from "./types.ts";

export interface WordbookManagerOptions {
  provider: WordbookProvider;
  loadSnapshot?: () => WordbookSnapshot | null | Promise<WordbookSnapshot | null>;
  saveSnapshot?: (snapshot: WordbookSnapshot) => void | Promise<void>;
}

export type StarDefaultResult =
  | {
      status: "added";
      word: string;
      bookIds: string[];
      isStarred: boolean;
    }
  | {
      status: "not_indexed";
      word: string;
      reason?: string;
      bookIds: string[];
      isStarred: boolean;
    };

export class WordbookManager {
  private provider: WordbookProvider;
  private readonly loadSnapshot?: WordbookManagerOptions["loadSnapshot"];
  private readonly saveSnapshot?: WordbookManagerOptions["saveSnapshot"];

  private books = new Map<string, Wordbook>();
  private bookOrder: string[] = [];
  private wordSets = new Map<string, Set<string>>();
  private syncedAt = 0;
  private readonly writeQueues = new Map<string, Promise<unknown>>();

  constructor(options: WordbookManagerOptions) {
    this.provider = options.provider;
    this.loadSnapshot = options.loadSnapshot;
    this.saveSnapshot = options.saveSnapshot;
  }

  setProvider(provider: WordbookProvider): void {
    this.provider = provider;
  }

  getSyncedAt(): number {
    return this.syncedAt;
  }

  async initFromCache(): Promise<boolean> {
    if (!this.loadSnapshot) return false;
    const snapshot = await this.loadSnapshot();
    if (!snapshot) return false;
    this.hydrateFromSnapshot(snapshot);
    return true;
  }

  hydrateFromSnapshot(snapshot: WordbookSnapshot): void {
    this.books.clear();
    this.bookOrder = [];
    this.wordSets.clear();

    for (const book of snapshot.wordbooks) {
      this.books.set(book.id, book);
      this.bookOrder.push(book.id);
      this.wordSets.set(book.id, extractWordsFromContent(book.content));
    }

    this.syncedAt = snapshot.syncedAt;
  }

  private async persist(): Promise<void> {
    if (!this.saveSnapshot) return;
    await this.saveSnapshot({
      wordbooks: this.getOrderedWordbooks(),
      syncedAt: this.syncedAt,
    });
  }

  async syncAll(): Promise<Wordbook[]> {
    const remoteBooks = await this.provider.listWordbooks();
    this.books.clear();
    this.bookOrder = [];
    this.wordSets.clear();

    for (const book of remoteBooks) {
      this.books.set(book.id, book);
      this.bookOrder.push(book.id);
      this.wordSets.set(book.id, extractWordsFromContent(book.content));
    }

    this.syncedAt = Date.now();
    await this.persist();
    return this.getOrderedWordbooks();
  }

  getOrderedWordbooks(defaultBookId?: string): Wordbook[] {
    const all = this.bookOrder
      .map((id) => this.books.get(id))
      .filter((b): b is Wordbook => b !== undefined);

    if (!defaultBookId || !this.books.has(defaultBookId)) {
      return all;
    }

    const defaultBook = this.books.get(defaultBookId)!;
    return [defaultBook, ...all.filter((b) => b.id !== defaultBookId)];
  }

  getMembership(word: string): string[] {
    const key = normalizeWordKey(word);
    if (!key) return [];

    const result: string[] = [];
    for (const id of this.bookOrder) {
      const set = this.wordSets.get(id);
      if (set?.has(key)) {
        result.push(id);
      }
    }
    return result;
  }

  isStarred(word: string): boolean {
    return this.getMembership(word).length > 0;
  }

  async starToDefault(word: string, defaultBookId: string): Promise<StarDefaultResult> {
    const check = await this.provider.checkWordAvailable(word);
    if (!check.available) {
      return {
        status: "not_indexed",
        word: word.trim(),
        reason: check.reason,
        bookIds: this.getMembership(word),
        isStarred: this.isStarred(word),
      };
    }

    const canonicalWord = check.spelling || word.trim();
    const res = await this.setWordInBook(canonicalWord, defaultBookId, true);
    return {
      status: "added",
      word: canonicalWord,
      bookIds: res.bookIds,
      isStarred: res.isStarred,
    };
  }

  async checkWordAvailable(word: string) {
    return this.provider.checkWordAvailable(word);
  }

  private enqueueForBook<T>(bookId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.writeQueues.get(bookId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(task);
    const settled = next.finally(() => {
      if (this.writeQueues.get(bookId) === settled) {
        this.writeQueues.delete(bookId);
      }
    });
    this.writeQueues.set(bookId, settled);
    return next;
  }

  async setWordInBook(
    word: string,
    bookId: string,
    included: boolean,
  ): Promise<{ bookIds: string[]; isStarred: boolean; changed: boolean }> {
    return this.enqueueForBook(bookId, async () => {
      if (typeof this.provider.setWordInWordbook === "function") {
        const existing = this.books.get(bookId) ?? (await this.provider.getWordbook(bookId));
        const mutation = included
          ? appendWordToContent(existing.content, word)
          : removeWordFromContent(existing.content, word);

        if (mutation.changed) {
          await this.provider.setWordInWordbook(bookId, word, included);
        }

        const finalBook: Wordbook = {
          ...existing,
          content: mutation.content,
        };
        if (!this.books.has(finalBook.id)) {
          this.bookOrder.push(finalBook.id);
        }
        this.books.set(finalBook.id, finalBook);
        this.wordSets.set(finalBook.id, extractWordsFromContent(finalBook.content));
        this.syncedAt = Date.now();
        await this.persist();

        return {
          bookIds: this.getMembership(word),
          isStarred: this.isStarred(word),
          changed: mutation.changed,
        };
      }

      // 每次增删前先拉取远端最新内容合并，避免覆盖手机端等其他客户端的修改
      const latest = await this.provider.getWordbook(bookId);
      const mutation = included
        ? appendWordToContent(latest.content, word)
        : removeWordFromContent(latest.content, word);

      let finalBook = latest;
      if (mutation.changed) {
        finalBook = await this.provider.updateWordbook(bookId, {
          title: latest.title,
          content: mutation.content,
          brief: latest.brief,
          status: latest.status,
          tags: latest.tags,
        });
      }

      if (!this.books.has(finalBook.id)) {
        this.bookOrder.push(finalBook.id);
      }
      this.books.set(finalBook.id, finalBook);
      this.wordSets.set(finalBook.id, extractWordsFromContent(finalBook.content));
      this.syncedAt = Date.now();
      await this.persist();

      return {
        bookIds: this.getMembership(word),
        isStarred: this.isStarred(word),
        changed: mutation.changed,
      };
    });
  }

  async createWordbook(input: CreateWordbookInput): Promise<Wordbook> {
    const created = await this.provider.createWordbook(input);
    if (!this.books.has(created.id)) {
      this.bookOrder.push(created.id);
    }
    this.books.set(created.id, created);
    this.wordSets.set(created.id, extractWordsFromContent(created.content));
    this.syncedAt = Date.now();
    await this.persist();
    return created;
  }
}
