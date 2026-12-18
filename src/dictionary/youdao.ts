import type {
  AiDefinition,
  BasicMeaning,
  BilingualExample,
  LookupOptions,
  SpecialDomainMeaning,
  SpecialExample,
  SpecialTerm,
  WordLookupResult,
  WordPhonetic,
} from "./types.ts";

export const YOUDAO_JSONAPI_URL = "https://dict.youdao.com/jsonapi";
export const YOUDAO_DICTS_CONFIG = JSON.stringify({
  count: 99,
  dicts: [["ec", "special", "simple", "aiDefinition", "blng_sents_part"]],
});
export const DEFAULT_TIMEOUT_MS = 8000;
export const DEFAULT_MAX_BILINGUAL_EXAMPLES = 3;

function toArray<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeQuery(input: string): string {
  return input.trim().replace(/\s+/g, " ");
}

function stripHtmlTags(text: string): string {
  return text.replace(/<[^>]+>/g, "").trim();
}

function extractHighlights(rawContent: string): string[] {
  const highlights: string[] = [];
  const regex =
    /<span\b[^>]*class=["'][^"']*highlight-important[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi;

  for (const match of rawContent.matchAll(regex)) {
    const text = stripHtmlTags(match[1] ?? "");
    if (text) {
      highlights.push(text);
    }
  }

  return highlights;
}

function getNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function firstNonEmptyString(...values: unknown[]): string | undefined {
  for (const v of values) {
    if (Array.isArray(v)) {
      for (const item of v) {
        const s = getNonEmptyString(item);
        if (s) return s;
      }
    } else {
      const s = getNonEmptyString(v);
      if (s) return s;
    }
  }
  return undefined;
}

/**
 * 构建有道 jsonapi 查词 URL，请求基础释义 (ec)、专业领域 (special)、音标 (simple)、AI 释义与双语例句。
 */
export function buildYoudaoLookupUrl(word: string): string {
  const normalized = normalizeQuery(word);
  if (!normalized) {
    throw new Error("Query word must not be empty");
  }

  const url = new URL(YOUDAO_JSONAPI_URL);
  url.searchParams.set("jsonversion", "2");
  url.searchParams.set("client", "mobile");
  url.searchParams.set("q", normalized);
  url.searchParams.set("dicts", YOUDAO_DICTS_CONFIG);
  return url.toString();
}

/**
 * 构建有道单词发音音频 URL。
 */
export function buildYoudaoAudioUrl(word: string, accent: "us" | "uk" = "us"): string {
  const normalized = normalizeQuery(word);
  if (!normalized) {
    throw new Error("Audio word must not be empty");
  }
  const type = accent === "uk" ? 1 : 2;
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(normalized)}&type=${type}`;
}

/**
 * 解析单条基础释义字符串，拆分词性与释义内容。
 */
export function parseBasicMeaning(raw: string): BasicMeaning {
  const trimmed = raw.trim();
  const match = trimmed.match(/^([a-z]+\.(?:\/[a-z]+\.)*)\s+(.+)$/i);
  if (match && match[1] && match[2]) {
    return {
      pos: match[1],
      meaning: match[2].trim(),
      raw: trimmed,
    };
  }
  return {
    meaning: trimmed,
    raw: trimmed,
  };
}

function parseBasicMeanings(ecWord: Record<string, unknown> | undefined): BasicMeaning[] {
  if (!ecWord) return [];
  const results: BasicMeaning[] = [];

  for (const trsItem of toArray(ecWord.trs)) {
    if (!isRecord(trsItem)) continue;
    for (const trItem of toArray(trsItem.tr)) {
      if (!isRecord(trItem) || !isRecord(trItem.l)) continue;
      for (const line of toArray(trItem.l.i)) {
        const str = getNonEmptyString(line);
        if (str) {
          results.push(parseBasicMeaning(str));
        }
      }
    }
  }

  return results;
}

function parseExample(
  tr: Record<string, unknown>,
  includeExamples: boolean,
): SpecialExample | undefined {
  if (!includeExamples) return undefined;
  const rawEn = getNonEmptyString(tr.engSent);
  const rawZh = getNonEmptyString(tr.chnSent);
  if (!rawEn && !rawZh) return undefined;

  const en = rawEn ? stripHtmlTags(rawEn) : "";
  const zh = rawZh ? stripHtmlTags(rawZh) : "";
  if (!en && !zh) return undefined;

  const docTitle = getNonEmptyString(tr.docTitle);
  return docTitle ? { en, zh, docTitle } : { en, zh };
}

function parseSpecialDomains(
  specialRaw: unknown,
  options: Pick<LookupOptions, "includeExamples" | "maxSpecialEntries" | "maxSpecialTermsPerMajor">,
): { specialDomains: SpecialDomainMeaning[]; specialTotalPapers?: string } {
  if (!isRecord(specialRaw)) {
    return { specialDomains: [] };
  }

  const specialTotalPapers = getNonEmptyString(specialRaw.total);
  const includeExamples = options.includeExamples === true;
  const domains: SpecialDomainMeaning[] = [];

  for (const item of toArray(specialRaw.entries)) {
    if (!isRecord(item)) continue;
    const entry = isRecord(item.entry) ? item.entry : item;
    const major = getNonEmptyString(entry.major);
    if (!major) continue;

    const termMap = new Map<string, SpecialTerm>();

    for (const t of toArray(entry.trs)) {
      if (!isRecord(t)) continue;
      const tr = isRecord(t.tr) ? t.tr : t;
      const term = getNonEmptyString(tr.nat);
      if (!term) continue;

      const parsedCite =
        typeof tr.cite === "number"
          ? tr.cite
          : Number.parseInt(String(tr.cite ?? "0"), 10);
      const citeCount = Number.isFinite(parsedCite) && parsedCite >= 0 ? parsedCite : 0;
      const example = parseExample(tr, includeExamples);

      const existing = termMap.get(term);
      if (!existing) {
        termMap.set(term, example ? { term, citeCount, example } : { term, citeCount });
      } else {
        if (citeCount > existing.citeCount) {
          existing.citeCount = citeCount;
        }
        if (!existing.example && example) {
          existing.example = example;
        }
      }
    }

    let terms = Array.from(termMap.values()).sort((a, b) => b.citeCount - a.citeCount);
    if (
      typeof options.maxSpecialTermsPerMajor === "number" &&
      options.maxSpecialTermsPerMajor > 0
    ) {
      terms = terms.slice(0, options.maxSpecialTermsPerMajor);
    }

    if (terms.length > 0) {
      domains.push({ major, terms });
    }
  }

  const maxEntries = options.maxSpecialEntries;
  const finalDomains =
    typeof maxEntries === "number" && maxEntries > 0
      ? domains.slice(0, maxEntries)
      : domains;

  return {
    specialDomains: finalDomains,
    ...(specialTotalPapers ? { specialTotalPapers } : {}),
  };
}

function parseAiDefinition(
  aiDefRaw: unknown,
): { aiDefinition?: AiDefinition; word?: string } {
  if (!isRecord(aiDefRaw)) {
    return {};
  }

  for (const item of toArray(aiDefRaw.words)) {
    if (!isRecord(item)) continue;
    const rawContent = getNonEmptyString(item.content);
    if (!rawContent) continue;

    const content = stripHtmlTags(rawContent);
    const highlights = extractHighlights(rawContent);
    const type = getNonEmptyString(item.type);
    const suggestions = toArray(item.suggest)
      .map((s) => getNonEmptyString(s))
      .filter((s): s is string => s !== undefined);
    const word = getNonEmptyString(item.word);

    return {
      ...(word ? { word } : {}),
      aiDefinition: {
        content,
        rawContent,
        highlights,
        ...(type ? { type } : {}),
        ...(suggestions.length > 0 ? { suggestions } : {}),
      },
    };
  }

  return {};
}

function parseExamTypes(ecRaw: unknown, ecWord: Record<string, unknown> | undefined): string[] {
  const results: string[] = [];
  const seen = new Set<string>();

  const collect = (value: unknown) => {
    for (const item of toArray(value)) {
      const label = getNonEmptyString(item);
      if (label && !seen.has(label)) {
        seen.add(label);
        results.push(label);
      }
    }
  };

  if (isRecord(ecRaw)) {
    collect(ecRaw.exam_type);
  }
  if (ecWord) {
    collect(ecWord.exam_type);
  }

  return results;
}

function parseBilingualExamples(
  blngRaw: unknown,
  maxExamples: number,
): BilingualExample[] {
  if (!isRecord(blngRaw) || maxExamples <= 0) {
    return [];
  }

  const results: BilingualExample[] = [];
  for (const item of toArray(blngRaw["sentence-pair"])) {
    if (!isRecord(item)) continue;
    const rawEn = firstNonEmptyString(item.sentence, item["sentence-eng"]);
    const rawZh = getNonEmptyString(item["sentence-translation"]);
    if (!rawEn || !rawZh) continue;

    const en = stripHtmlTags(rawEn);
    const zh = stripHtmlTags(rawZh);
    if (!en || !zh) continue;

    const source = getNonEmptyString(item.source);
    results.push({
      en,
      zh,
      ...(rawEn !== en ? { rawEn } : {}),
      ...(source ? { source } : {}),
    });

    if (results.length >= maxExamples) {
      break;
    }
  }

  return results;
}

/**
 * 将有道 jsonapi 原始返回解析为结构化的基础释义、专业领域、考试标签、双语例句与 AI 释义。
 */
export function parseYoudaoResponse(
  query: string,
  data: unknown,
  options: Pick<
    LookupOptions,
    "includeExamples" | "maxSpecialEntries" | "maxSpecialTermsPerMajor" | "maxBilingualExamples"
  > = {},
): WordLookupResult {
  const normalizedQuery = normalizeQuery(query);
  if (!isRecord(data)) {
    return {
      query: normalizedQuery,
      word: normalizedQuery,
      found: false,
      examTypes: [],
      basicMeanings: [],
      specialDomains: [],
      bilingualExamples: [],
    };
  }

  const simpleWordList = isRecord(data.simple) ? toArray(data.simple.word) : [];
  const simpleWord = isRecord(simpleWordList[0]) ? simpleWordList[0] : undefined;

  const ecWordList = isRecord(data.ec) ? toArray(data.ec.word) : [];
  const ecWord = isRecord(ecWordList[0]) ? ecWordList[0] : undefined;

  const ecReturnPhrase =
    ecWord && isRecord(ecWord["return-phrase"]) && isRecord(ecWord["return-phrase"].l)
      ? ecWord["return-phrase"].l.i
      : undefined;

  const { aiDefinition, word: aiWord } = parseAiDefinition(data.aiDefinition);

  const word =
    firstNonEmptyString(simpleWord?.["return-phrase"], ecReturnPhrase, aiWord) ??
    normalizedQuery;

  const us = firstNonEmptyString(simpleWord?.usphone, ecWord?.usphone);
  const uk = firstNonEmptyString(simpleWord?.ukphone, ecWord?.ukphone);
  const phonetic: WordPhonetic | undefined =
    us || uk ? { ...(us ? { us } : {}), ...(uk ? { uk } : {}) } : undefined;

  const examTypes = parseExamTypes(data.ec, ecWord);
  const basicMeanings = parseBasicMeanings(ecWord);
  const { specialDomains, specialTotalPapers } = parseSpecialDomains(data.special, options);
  const maxBilingual = options.maxBilingualExamples ?? DEFAULT_MAX_BILINGUAL_EXAMPLES;
  const bilingualExamples = parseBilingualExamples(data.blng_sents_part, maxBilingual);

  const found =
    basicMeanings.length > 0 ||
    specialDomains.length > 0 ||
    aiDefinition !== undefined ||
    bilingualExamples.length > 0;

  return {
    query: normalizedQuery,
    word,
    found,
    ...(phonetic ? { phonetic } : {}),
    examTypes,
    basicMeanings,
    specialDomains,
    ...(specialTotalPapers ? { specialTotalPapers } : {}),
    bilingualExamples,
    ...(aiDefinition ? { aiDefinition } : {}),
  };
}

/**
 * 直接请求有道词典服务端查询单词的基础释义与专业领域释义。
 */
export async function lookupWord(
  word: string,
  options: LookupOptions = {},
): Promise<WordLookupResult> {
  const normalized = normalizeQuery(word);
  if (!normalized) {
    throw new Error("Query word must not be empty");
  }

  const url = buildYoudaoLookupUrl(normalized);
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const AbortControllerCtor =
    typeof globalThis.AbortController === "function"
      ? globalThis.AbortController
      : undefined;

  if (!AbortControllerCtor) {
    if (options.signal?.aborted) {
      throw options.signal.reason ?? new Error("Aborted");
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const fetchPromise = fetchImpl(url, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      const response =
        timeoutMs > 0 && typeof setTimeout === "function"
          ? await Promise.race([
              fetchPromise,
              new Promise<never>((_resolve, reject) => {
                timer = setTimeout(() => {
                  reject(new Error(`Youdao lookup timed out after ${timeoutMs}ms`));
                }, timeoutMs);
              }),
            ])
          : await fetchPromise;

      if (!response.ok) {
        throw new Error(
          `Youdao API request failed with HTTP ${response.status} ${response.statusText}`,
        );
      }

      const json: unknown = await response.json();
      return parseYoudaoResponse(normalized, json, options);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  const controller = new AbortControllerCtor();
  const externalSignal = options.signal;

  if (externalSignal?.aborted) {
    controller.abort(externalSignal.reason);
  }

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  let timer: ReturnType<typeof setTimeout> | undefined;
  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      controller.abort(new Error(`Youdao lookup timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  }

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(
        `Youdao API request failed with HTTP ${response.status} ${response.statusText}`,
      );
    }

    const json: unknown = await response.json();
    return parseYoudaoResponse(normalized, json, options);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}
