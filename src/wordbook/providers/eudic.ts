import { extractWordsFromContent, normalizeWordKey } from "../content.ts";
import {
  type CreateWordbookInput,
  type UpdateWordbookPatch,
  type Wordbook,
  WordbookError,
  type WordbookProvider,
  type WordCheckResult,
} from "../types.ts";

export const EUDIC_API_BASE_URL = "https://api.frdic.com/api/open/v1";
const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_LANGUAGE = "en";
const WORD_PAGE_SIZE = 100;
const MAX_WORD_PAGES = 50;

export interface EudicProviderOptions {
  token: string;
  language?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

function normalizeEudicToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const match = /^NIS\s+(.+)$/i.exec(trimmed);
  if (match) {
    return `NIS ${match[1].trim()}`;
  }
  return `NIS ${trimmed}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!isRecord(payload)) return fallback;
  if (typeof payload.message === "string" && payload.message.trim()) {
    return payload.message;
  }
  if (typeof payload.msg === "string" && payload.msg.trim()) {
    return payload.msg;
  }
  if (typeof payload.error === "string" && payload.error.trim()) {
    return payload.error;
  }
  return fallback;
}

function parseCategory(raw: unknown): { id: string; title: string } {
  if (!isRecord(raw)) {
    throw new WordbookError("API_ERROR", "欧路词典 API 返回的生词本格式无效");
  }
  const id = asString(raw.id);
  const title = asString(raw.name) ?? asString(raw.title);
  if (!id || title === undefined) {
    throw new WordbookError("API_ERROR", "欧路词典生词本缺少 id 或 name 字段");
  }
  return { id, title };
}

function extractWordStrings(payload: unknown): string[] {
  const list = isRecord(payload) && Array.isArray(payload.data)
    ? payload.data
    : Array.isArray(payload)
      ? payload
      : [];

  const words: string[] = [];
  for (const item of list) {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed) words.push(trimmed);
    } else if (isRecord(item)) {
      const word = asString(item.word) ?? asString(item.name);
      if (word?.trim()) words.push(word.trim());
    }
  }
  return words;
}

export class EudicWordbookProvider implements WordbookProvider {
  readonly providerId = "eudic";
  readonly displayName = "欧路词典";

  private readonly authHeader: string;
  private readonly language: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: EudicProviderOptions) {
    this.authHeader = normalizeEudicToken(options.token);
    this.language = options.language?.trim() || DEFAULT_LANGUAGE;
    this.baseUrl = (options.baseUrl ?? EUDIC_API_BASE_URL).replace(/\/+$/, "");
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  private async request(
    path: string,
    init: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {},
  ): Promise<{ status: number; payload: unknown }> {
    if (!this.authHeader) {
      throw new WordbookError("AUTH_REQUIRED", "请先配置欧路词典开放 API Token");
    }

    const url = `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    const AbortControllerCtor =
      typeof globalThis.AbortController === "function"
        ? globalThis.AbortController
        : undefined;
    const controller = AbortControllerCtor ? new AbortControllerCtor() : undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
        Authorization: this.authHeader,
      };
      let bodyStr: string | undefined;
      if (init.body !== undefined) {
        headers["Content-Type"] = "application/json";
        bodyStr = JSON.stringify(init.body);
      }

      let response: Response;
      if (controller) {
        if (this.timeoutMs > 0) {
          timer = setTimeout(() => {
            controller.abort(new Error(`Eudic API timed out after ${this.timeoutMs}ms`));
          }, this.timeoutMs);
        }
        response = await this.fetchImpl(url, {
          method: init.method ?? "GET",
          headers,
          body: bodyStr,
          signal: controller.signal,
        });
      } else {
        const fetchPromise = this.fetchImpl(url, {
          method: init.method ?? "GET",
          headers,
          body: bodyStr,
        });
        response =
          this.timeoutMs > 0 && typeof setTimeout === "function"
            ? await Promise.race([
                fetchPromise,
                new Promise<never>((_resolve, reject) => {
                  timer = setTimeout(() => {
                    reject(new Error(`Eudic API timed out after ${this.timeoutMs}ms`));
                  }, this.timeoutMs);
                }),
              ])
            : await fetchPromise;
      }

      let payload: unknown = undefined;
      const text = await response.text();
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          payload = { message: text };
        }
      }

      if (response.status === 401 || response.status === 403) {
        throw new WordbookError(
          "AUTH_INVALID",
          extractErrorMessage(payload, "欧路词典 API Token 无效或已过期"),
          response.status,
        );
      }

      if (response.status === 429) {
        throw new WordbookError(
          "RATE_LIMITED",
          extractErrorMessage(payload, "欧路词典 API 请求过于频繁，请稍后再试"),
          429,
        );
      }

      if (response.status === 404) {
        throw new WordbookError(
          "NOT_FOUND",
          extractErrorMessage(payload, "请求的欧路词典生词本或资源不存在"),
          404,
        );
      }

      if (!response.ok) {
        throw new WordbookError(
          "API_ERROR",
          extractErrorMessage(
            payload,
            `欧路词典 API 请求失败 (${response.status} ${response.statusText})`,
          ),
          response.status,
        );
      }

      return { status: response.status, payload };
    } catch (error) {
      if (error instanceof WordbookError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new WordbookError("NETWORK", `网络请求失败：${message}`);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  private async listCategories(): Promise<Array<{ id: string; title: string }>> {
    const { payload } = await this.request(
      `/studylist/category?language=${encodeURIComponent(this.language)}`,
    );
    const list = isRecord(payload) && Array.isArray(payload.data)
      ? payload.data
      : Array.isArray(payload)
        ? payload
        : [];
    return list.map(parseCategory);
  }

  private async listWordsInCategory(categoryId: string): Promise<string[]> {
    const words: string[] = [];
    for (let page = 0; page < MAX_WORD_PAGES; page++) {
      const { payload } = await this.request(
        `/studylist/words?language=${encodeURIComponent(this.language)}&category_id=${encodeURIComponent(categoryId)}&page=${page}&page_size=${WORD_PAGE_SIZE}&sort=asc`,
      );
      const batch = extractWordStrings(payload);
      words.push(...batch);
      if (batch.length < WORD_PAGE_SIZE) {
        break;
      }
    }
    return words;
  }

  private async addWords(categoryId: string, words: string[]): Promise<void> {
    const cleaned = words.map((w) => w.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    await this.request("/studylist/words", {
      method: "POST",
      body: {
        language: this.language,
        category_id: categoryId,
        items: cleaned.map((word) => ({ word, star: 1 })),
      },
    });
  }

  private async removeWords(categoryId: string, words: string[]): Promise<void> {
    const cleaned = words.map((w) => w.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    await this.request("/studylist/words", {
      method: "DELETE",
      body: {
        language: this.language,
        category_id: categoryId,
        words: cleaned,
      },
    });
  }

  async testConnection(): Promise<{ ok: boolean; message?: string }> {
    try {
      await this.listCategories();
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async checkWordAvailable(word: string): Promise<WordCheckResult> {
    const trimmed = word.trim();
    if (!trimmed) {
      return {
        available: false,
        spelling: "",
        reason: "单词不能为空",
      };
    }
    return {
      available: true,
      spelling: trimmed,
    };
  }

  async listWordbooks(): Promise<Wordbook[]> {
    const categories = await this.listCategories();
    const books: Wordbook[] = [];
    for (const cat of categories) {
      const words = await this.listWordsInCategory(cat.id);
      books.push({
        id: cat.id,
        title: cat.title,
        content: words.join("\n"),
      });
    }
    return books;
  }

  async getWordbook(id: string): Promise<Wordbook> {
    const categories = await this.listCategories();
    const target = categories.find((c) => c.id === id);
    if (!target) {
      throw new WordbookError("NOT_FOUND", `未找到欧路词典生词本 (${id})`, 404);
    }
    const words = await this.listWordsInCategory(id);
    return {
      id: target.id,
      title: target.title,
      content: words.join("\n"),
    };
  }

  async createWordbook(input: CreateWordbookInput): Promise<Wordbook> {
    const { payload } = await this.request("/studylist/category", {
      method: "POST",
      body: {
        language: this.language,
        name: input.title.trim(),
      },
    });

    const data = isRecord(payload) && isRecord(payload.data) ? payload.data : payload;
    const created = parseCategory(data);
    const initialWords = input.content ? Array.from(extractWordsFromContent(input.content)) : [];
    if (initialWords.length > 0) {
      await this.addWords(created.id, initialWords);
    }

    return {
      id: created.id,
      title: created.title,
      content: initialWords.join("\n"),
    };
  }

  async setWordInWordbook(
    bookId: string,
    word: string,
    included: boolean,
  ): Promise<{ changed: boolean }> {
    const trimmed = word.trim();
    if (!trimmed) {
      return { changed: false };
    }
    if (included) {
      await this.addWords(bookId, [trimmed]);
    } else {
      await this.removeWords(bookId, [trimmed]);
    }
    return { changed: true };
  }

  async updateWordbook(id: string, patch: UpdateWordbookPatch): Promise<Wordbook> {
    const current = await this.getWordbook(id);
    const nextTitle = patch.title.trim();
    if (nextTitle && nextTitle !== current.title) {
      await this.request("/studylist/category", {
        method: "PATCH",
        body: {
          language: this.language,
          id,
          name: nextTitle,
        },
      });
    }

    const currentWords = extractWordsFromContent(current.content);
    const targetWords = extractWordsFromContent(patch.content);

    const toAdd: string[] = [];
    for (const line of patch.content.split(/\r?\n/)) {
      const trimmed = line.trim();
      const key = normalizeWordKey(trimmed);
      if (trimmed && key && !currentWords.has(key)) {
        toAdd.push(trimmed);
      }
    }

    const toRemove: string[] = [];
    for (const line of current.content.split(/\r?\n/)) {
      const trimmed = line.trim();
      const key = normalizeWordKey(trimmed);
      if (trimmed && key && !targetWords.has(key)) {
        toRemove.push(trimmed);
      }
    }

    if (toAdd.length > 0) {
      await this.addWords(id, toAdd);
    }
    if (toRemove.length > 0) {
      await this.removeWords(id, toRemove);
    }

    return {
      id,
      title: nextTitle || current.title,
      content: patch.content,
    };
  }

  async deleteWordbook(id: string): Promise<void> {
    await this.request("/studylist/category", {
      method: "DELETE",
      body: {
        language: this.language,
        id,
      },
    });
  }
}
