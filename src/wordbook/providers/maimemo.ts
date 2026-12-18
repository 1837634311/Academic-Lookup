import {
  type CreateWordbookInput,
  type UpdateWordbookPatch,
  type Wordbook,
  WordbookError,
  type WordbookProvider,
  type WordbookStatus,
  type WordCheckResult,
} from "../types.ts";

export const MAIMEMO_API_BASE_URL = "https://open.maimemo.com/open/api/v1";
const DEFAULT_TIMEOUT_MS = 10000;
// 墨墨开放 API 服务端校验 limit <= 10
const LIST_PAGE_LIMIT = 10;
const MAX_LIST_PAGES = 50;

export interface MaimemoProviderOptions {
  token: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

function normalizeToken(raw: string): string {
  return raw.trim().replace(/^Bearer\s+/i, "").trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return value;
}

function asStatus(value: unknown): WordbookStatus | undefined {
  if (value === "PUBLISHED" || value === "UNPUBLISHED") {
    return value;
  }
  return undefined;
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === "string");
}

function parseWordbook(raw: unknown, fallbackContent = ""): Wordbook {
  if (!isRecord(raw)) {
    throw new WordbookError("API_ERROR", "墨墨 API 返回的云词本格式无效");
  }
  const id = asString(raw.id);
  const title = asString(raw.title);
  if (!id || title === undefined) {
    throw new WordbookError("API_ERROR", "墨墨云词本缺少 id 或 title 字段");
  }

  const brief = asString(raw.brief);
  const status = asStatus(raw.status);
  const tags = asStringArray(raw.tags);
  const content = typeof raw.content === "string" ? raw.content : fallbackContent;
  const updatedAt =
    asString(raw.updated_time) ?? asString(raw.updated_at) ?? asString(raw.updatedAt);

  return {
    id,
    title,
    ...(brief !== undefined ? { brief } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(tags !== undefined ? { tags } : {}),
    content,
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!isRecord(payload)) return fallback;
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    const first = payload.errors[0];
    if (typeof first === "string") return first;
    if (isRecord(first) && typeof first.msg === "string") return first.msg;
    if (isRecord(first) && typeof first.message === "string") return first.message;
  }
  if (typeof payload.message === "string" && payload.message.trim()) {
    return payload.message;
  }
  if (typeof payload.error === "string" && payload.error.trim()) {
    return payload.error;
  }
  return fallback;
}

function unwrapData(payload: unknown): Record<string, unknown> {
  if (!isRecord(payload)) return {};
  if (isRecord(payload.data)) return payload.data;
  return payload;
}

export class MaimemoWordbookProvider implements WordbookProvider {
  readonly providerId = "maimemo";
  readonly displayName = "墨墨背单词";

  private readonly token: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: MaimemoProviderOptions) {
    this.token = normalizeToken(options.token);
    this.baseUrl = (options.baseUrl ?? MAIMEMO_API_BASE_URL).replace(/\/+$/, "");
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  private async request(
    path: string,
    init: { method?: "GET" | "POST" | "DELETE"; body?: unknown; allow404?: boolean } = {},
  ): Promise<{ status: number; payload: unknown }> {
    if (!this.token) {
      throw new WordbookError("AUTH_REQUIRED", "请先配置墨墨开放 API Token");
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
        Authorization: `Bearer ${this.token}`,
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
            controller.abort(new Error(`Maimemo API timed out after ${this.timeoutMs}ms`));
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
                    reject(new Error(`Maimemo API timed out after ${this.timeoutMs}ms`));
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

      if (response.status === 404 && init.allow404) {
        return { status: 404, payload };
      }

      if (response.status === 401 || response.status === 403) {
        throw new WordbookError(
          "AUTH_INVALID",
          extractErrorMessage(payload, "墨墨 API Token 无效或已过期"),
          response.status,
        );
      }

      if (response.status === 429) {
        throw new WordbookError(
          "RATE_LIMITED",
          extractErrorMessage(payload, "墨墨 API 请求过于频繁，请稍后再试"),
          429,
        );
      }

      if (response.status === 404) {
        throw new WordbookError(
          "NOT_FOUND",
          extractErrorMessage(payload, "请求的墨墨云词本或资源不存在"),
          404,
        );
      }

      if (!response.ok) {
        throw new WordbookError(
          "API_ERROR",
          extractErrorMessage(
            payload,
            `墨墨 API 请求失败 (${response.status} ${response.statusText})`,
          ),
          response.status,
        );
      }

      if (isRecord(payload) && payload.success === false) {
        throw new WordbookError(
          "API_ERROR",
          extractErrorMessage(payload, "墨墨 API 返回失败"),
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

  async testConnection(): Promise<{ ok: boolean; message?: string }> {
    try {
      await this.request("/notepads?limit=1&offset=0");
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, message };
    }
  }

  async checkWordAvailable(word: string): Promise<WordCheckResult> {
    const trimmed = word.trim();
    if (!trimmed) {
      return { available: false, spelling: "", reason: "单词不能为空" };
    }

    const { status, payload } = await this.request(
      `/vocabulary?spelling=${encodeURIComponent(trimmed)}`,
      { allow404: true },
    );

    if (status === 404) {
      return { available: false, spelling: trimmed, reason: "墨墨词库未收录该词" };
    }

    const data = unwrapData(payload);
    const rawVoc = data.voc ?? data.vocabulary;
    const voc = Array.isArray(rawVoc) ? rawVoc[0] : rawVoc;

    if (!isRecord(voc)) {
      return { available: false, spelling: trimmed, reason: "墨墨词库未收录该词" };
    }

    const spelling = asString(voc.spelling)?.trim() || trimmed;
    const vocId = asString(voc.voc_id) ?? asString(voc.id);

    return {
      available: true,
      spelling,
      ...(vocId ? { vocId } : {}),
    };
  }

  async listWordbooks(): Promise<Wordbook[]> {
    const collected: Wordbook[] = [];
    const seenIds = new Set<string>();

    for (let page = 0; page < MAX_LIST_PAGES; page++) {
      const offset = page * LIST_PAGE_LIMIT;
      const { payload } = await this.request(
        `/notepads?limit=${LIST_PAGE_LIMIT}&offset=${offset}`,
      );
      const data = unwrapData(payload);
      const rawList = Array.isArray(data.notepads)
        ? data.notepads
        : Array.isArray(payload)
          ? payload
          : [];

      if (rawList.length === 0) break;

      for (const item of rawList) {
        if (!isRecord(item)) continue;
        const id = asString(item.id);
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);

        if (typeof item.content === "string") {
          collected.push(parseWordbook(item));
        } else {
          const full = await this.getWordbook(id);
          collected.push(full);
        }
      }

      if (rawList.length < LIST_PAGE_LIMIT) {
        break;
      }
    }

    return collected;
  }

  async getWordbook(id: string): Promise<Wordbook> {
    const { payload } = await this.request(`/notepads/${encodeURIComponent(id)}`);
    const data = unwrapData(payload);
    const rawNotepad = data.notepad ?? data;
    return parseWordbook(rawNotepad);
  }

  async createWordbook(input: CreateWordbookInput): Promise<Wordbook> {
    const title = input.title.trim();
    if (!title) {
      throw new WordbookError("API_ERROR", "云词本名称不能为空");
    }

    // 墨墨服务端拒绝 content 为空字符串，创建或清空时保留一个注释行占位
    const payloadContent = input.content?.trim() ? input.content : `# ${title}`;

    const { payload } = await this.request("/notepads", {
      method: "POST",
      body: {
        notepad: {
          title,
          content: payloadContent,
          brief: input.brief ?? "",
          status: input.status ?? "UNPUBLISHED",
          tags: input.tags ?? ["自用"],
        },
      },
    });
    const data = unwrapData(payload);
    const rawNotepad = data.notepad ?? data;
    return parseWordbook(rawNotepad, payloadContent);
  }

  async updateWordbook(id: string, patch: UpdateWordbookPatch): Promise<Wordbook> {
    const payloadContent = patch.content.trim()
      ? patch.content
      : `# ${patch.title.trim() || "生词"}`;

    const { payload } = await this.request(`/notepads/${encodeURIComponent(id)}`, {
      method: "POST",
      body: {
        notepad: {
          title: patch.title,
          content: payloadContent,
          brief: patch.brief ?? "",
          status: patch.status ?? "UNPUBLISHED",
          tags: patch.tags ?? [],
        },
      },
    });
    const data = unwrapData(payload);
    const rawNotepad = data.notepad ?? data;
    return parseWordbook(rawNotepad, payloadContent);
  }

  async deleteWordbook(id: string): Promise<void> {
    await this.request(`/notepads/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }
}
