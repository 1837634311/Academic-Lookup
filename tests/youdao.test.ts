import { describe, expect, test } from "bun:test";
import {
  buildYoudaoAudioUrl,
  buildYoudaoLookupUrl,
  lookupWord,
  parseBasicMeaning,
  parseYoudaoResponse,
  splitSpecialDomains,
  YOUDAO_ACADEMIC_DOMAINS,
  YOUDAO_DICTS_CONFIG,
  YOUDAO_JSONAPI_URL,
} from "../src/index.ts";

const CELL_FIXTURE = {
  input: "cell",
  le: "en",
  lang: "eng",
  simple: {
    query: "cell",
    word: [
      {
        usphone: "sel",
        ukphone: "sel",
        "return-phrase": "cell",
      },
    ],
  },
  ec: {
    word: [
      {
        usphone: "sel",
        ukphone: "sel",
        "return-phrase": { l: { i: "cell" } },
        trs: [
          {
            tr: [
              {
                l: {
                  i: ["n. 细胞；小牢房；电解槽，电池"],
                },
              },
            ],
          },
          {
            tr: [
              {
                l: {
                  i: ["【名】 （Cell）（英）塞尔（人名）"],
                },
              },
            ],
          },
        ],
      },
    ],
  },
  special: {
    total: "2,447,543",
    entries: [
      {
        entry: {
          major: "生物学",
          trs: [
            { tr: { nat: "翅室", cite: "0" } },
            {
              tr: {
                nat: "细胞",
                cite: "6509",
                engSent: "Taxol metabolism in <b>cell</b> culture.",
                chnSent: "紫杉醇在<b>细胞</b>培养中的代谢。",
                docTitle: "南方红豆杉细胞紫杉醇代谢调节的研究 ",
              },
            },
            { tr: { nat: "细胞", cite: "100" } },
          ],
        },
      },
      {
        entry: {
          major: "物理学",
          trs: [
            { tr: { nat: "电池", cite: "80" } },
            { tr: { nat: "电解(电)池", cite: "0" } },
          ],
        },
      },
    ],
  },
  aiDefinition: {
    words: [
      {
        word: "cell",
        type: "A",
        content:
          'cell 作名词时，最常见的中文对应是“细胞”。它的核心含义是<span class="highlight-important">生物体的基本结构和功能单位，或被边界分开、能够独立计数或发挥作用的小单元</span>。\n\n### 这些含义有什么联系\n\n- spreadsheet cell：表格中的“单元格”',
        suggest: ["cell如何分裂", "cell和tissue有何区别"],
      },
    ],
  },
};

describe("buildYoudaoLookupUrl", () => {
  test("builds HTTPS url with normalized query and minimal dicts config", () => {
    const rawUrl = buildYoudaoLookupUrl("  gradient   descent  ");
    const parsed = new URL(rawUrl);

    expect(`${parsed.origin}${parsed.pathname}`).toBe(YOUDAO_JSONAPI_URL);
    expect(parsed.searchParams.get("jsonversion")).toBe("2");
    expect(parsed.searchParams.get("client")).toBe("mobile");
    expect(parsed.searchParams.get("q")).toBe("gradient descent");
    expect(parsed.searchParams.get("dicts")).toBe(YOUDAO_DICTS_CONFIG);
    expect(parsed.searchParams.get("dicts")).toContain("aiDefinition");
    expect(parsed.searchParams.get("dicts")).toContain("blng_sents_part");
  });

  test("throws on empty or whitespace-only input", () => {
    expect(() => buildYoudaoLookupUrl("")).toThrow("Query word must not be empty");
    expect(() => buildYoudaoLookupUrl("   \t\n  ")).toThrow(
      "Query word must not be empty",
    );
  });
});

describe("parseBasicMeaning", () => {
  test("splits standard part-of-speech prefixes", () => {
    expect(parseBasicMeaning("n. 细胞；电池")).toEqual({
      pos: "n.",
      meaning: "细胞；电池",
      raw: "n. 细胞；电池",
    });
    expect(parseBasicMeaning("vt. 认为；把…视为")).toEqual({
      pos: "vt.",
      meaning: "认为；把…视为",
      raw: "vt. 认为；把…视为",
    });
    expect(parseBasicMeaning("n./v. 测试")).toEqual({
      pos: "n./v.",
      meaning: "测试",
      raw: "n./v. 测试",
    });
  });

  test("keeps non-POS entries without pos field", () => {
    expect(parseBasicMeaning("【名】 （Cell）（英）塞尔（人名）")).toEqual({
      meaning: "【名】 （Cell）（英）塞尔（人名）",
      raw: "【名】 （Cell）（英）塞尔（人名）",
    });
  });
});

describe("parseYoudaoResponse", () => {
  test("extracts phonetics, basic meanings, and sorted/deduplicated special domains", () => {
    const result = parseYoudaoResponse("cell", CELL_FIXTURE);

    expect(result.found).toBe(true);
    expect(result.word).toBe("cell");
    expect(result.phonetic).toEqual({ us: "sel", uk: "sel" });
    expect(result.specialTotalPapers).toBe("2,447,543");
    expect(result.basicMeanings).toHaveLength(2);
    expect(result.basicMeanings[0]).toEqual({
      pos: "n.",
      meaning: "细胞；小牢房；电解槽，电池",
      raw: "n. 细胞；小牢房；电解槽，电池",
    });

    expect(result.specialDomains).toHaveLength(2);
    expect(result.specialDomains[0]).toEqual({
      major: "生物学",
      terms: [
        { term: "细胞", citeCount: 6509 },
        { term: "翅室", citeCount: 0 },
      ],
    });
    expect(result.specialDomains[1]).toEqual({
      major: "物理学",
      terms: [
        { term: "电池", citeCount: 80 },
        { term: "电解(电)池", citeCount: 0 },
      ],
    });
    expect(result.aiDefinition).toEqual({
      content:
        "cell 作名词时，最常见的中文对应是“细胞”。它的核心含义是生物体的基本结构和功能单位，或被边界分开、能够独立计数或发挥作用的小单元。\n\n### 这些含义有什么联系\n\n- spreadsheet cell：表格中的“单元格”",
      rawContent:
        'cell 作名词时，最常见的中文对应是“细胞”。它的核心含义是<span class="highlight-important">生物体的基本结构和功能单位，或被边界分开、能够独立计数或发挥作用的小单元</span>。\n\n### 这些含义有什么联系\n\n- spreadsheet cell：表格中的“单元格”',
      highlights: [
        "生物体的基本结构和功能单位，或被边界分开、能够独立计数或发挥作用的小单元",
      ],
      type: "A",
      suggestions: ["cell如何分裂", "cell和tissue有何区别"],
    });
  });

  test("includes cleaned examples only when includeExamples is true and respects limits", () => {
    const result = parseYoudaoResponse("cell", CELL_FIXTURE, {
      includeExamples: true,
      maxSpecialEntries: 1,
      maxSpecialTermsPerMajor: 1,
    });

    expect(result.specialDomains).toHaveLength(1);
    expect(result.specialDomains[0]?.terms).toHaveLength(1);
    expect(result.specialDomains[0]?.terms[0]).toEqual({
      term: "细胞",
      citeCount: 6509,
      example: {
        en: "Taxol metabolism in cell culture.",
        zh: "紫杉醇在细胞培养中的代谢。",
        docTitle: "南方红豆杉细胞紫杉醇代谢调节的研究",
      },
    });
  });

  test("handles empty string special section and unknown word safely", () => {
    const accountSample = {
      simple: { query: "account", word: [{ "return-phrase": "account" }] },
      ec: {
        word: [
          {
            trs: [{ tr: [{ l: { i: ["n. 账户"] } }] }],
          },
        ],
      },
      special: "",
    };

    const parsedAccount = parseYoudaoResponse("account", accountSample);
    expect(parsedAccount.found).toBe(true);
    expect(parsedAccount.basicMeanings[0]?.meaning).toBe("账户");
    expect(parsedAccount.specialDomains).toEqual([]);

    const unknown = parseYoudaoResponse("zzzzzznotaword", {
      input: "zzzzzznotaword",
      meta: { input: "zzzzzznotaword" },
      le: "en",
      lang: "eng",
    });
    expect(unknown).toEqual({
      query: "zzzzzznotaword",
      word: "zzzzzznotaword",
      found: false,
      examTypes: [],
      basicMeanings: [],
      specialDomains: [],
      bilingualExamples: [],
    });
  });

  test("handles XML-to-JSON single object shapes instead of arrays", () => {
    const singleObjectShape = {
      ec: {
        word: {
          "return-phrase": { l: { i: "epigenetics" } },
          trs: {
            tr: {
              l: {
                i: "n. 表观遗传学",
              },
            },
          },
        },
      },
      special: {
        entries: {
          entry: {
            major: "医药科学",
            trs: {
              tr: {
                nat: "表观遗传学",
                cite: 53,
              },
            },
          },
        },
      },
    };

    const parsed = parseYoudaoResponse("epigenetics", singleObjectShape);
    expect(parsed.found).toBe(true);
    expect(parsed.word).toBe("epigenetics");
    expect(parsed.basicMeanings).toEqual([
      { pos: "n.", meaning: "表观遗传学", raw: "n. 表观遗传学" },
    ]);
    expect(parsed.specialDomains).toEqual([
      { major: "医药科学", terms: [{ term: "表观遗传学", citeCount: 53 }] },
    ]);
  });

  test("handles empty string aiDefinition and AI-only single-object shape", () => {
    const emptyAi = parseYoudaoResponse("account", {
      ec: { word: [{ trs: [{ tr: [{ l: { i: ["n. 账户"] } }] }] }] },
      aiDefinition: "",
    });
    expect(emptyAi.found).toBe(true);
    expect(emptyAi.aiDefinition).toBeUndefined();

    const aiOnlySingleObject = parseYoudaoResponse("cell", {
      aiDefinition: {
        words: {
          word: "cell",
          content: '核心是<span class="highlight-important">基本单元</span>。',
        },
      },
    });
    expect(aiOnlySingleObject.found).toBe(true);
    expect(aiOnlySingleObject.word).toBe("cell");
    expect(aiOnlySingleObject.aiDefinition).toEqual({
      content: "核心是基本单元。",
      rawContent: '核心是<span class="highlight-important">基本单元</span>。',
      highlights: ["基本单元"],
    });
  });
});

describe("lookupWord", () => {
  test("performs GET request and returns parsed result", async () => {
    let requestedUrl = "";
    let requestedMethod = "";

    const mockFetch: typeof fetch = async (input, init) => {
      requestedUrl = String(input);
      requestedMethod = init?.method ?? "GET";
      return new Response(JSON.stringify(CELL_FIXTURE), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const result = await lookupWord("cell", { fetch: mockFetch });
    expect(requestedMethod).toBe("GET");
    expect(requestedUrl).toBe(buildYoudaoLookupUrl("cell"));
    expect(result.found).toBe(true);
    expect(result.word).toBe("cell");
  });

  test("rejects empty query without invoking fetch", async () => {
    let called = false;
    const mockFetch: typeof fetch = async () => {
      called = true;
      return new Response("{}");
    };

    await expect(lookupWord("   ", { fetch: mockFetch })).rejects.toThrow(
      "Query word must not be empty",
    );
    expect(called).toBe(false);
  });

  test("throws descriptive error on non-OK HTTP status", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response("Internal Server Error", {
        status: 500,
        statusText: "Internal Server Error",
      });

    await expect(lookupWord("cell", { fetch: mockFetch })).rejects.toThrow(
      "Youdao API request failed with HTTP 500 Internal Server Error",
    );
  });

  test("aborts and rejects when timeout expires", async () => {
    const mockFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason ?? new Error("Aborted"));
        });
      });

    await expect(
      lookupWord("cell", { fetch: mockFetch, timeoutMs: 20 }),
    ).rejects.toThrow("Youdao lookup timed out after 20ms");
  });

  test("works cleanly when global AbortController is undefined (Zotero sandbox)", async () => {
    const originalAbortController = globalThis.AbortController;
    // @ts-expect-error testing missing AbortController in sandbox
    globalThis.AbortController = undefined;
    try {
      const mockFetch: typeof fetch = async () =>
        new Response(JSON.stringify(CELL_FIXTURE), { status: 200 });

      const result = await lookupWord("cell", { fetch: mockFetch });
      expect(result.found).toBe(true);
      expect(result.word).toBe("cell");
    } finally {
      globalThis.AbortController = originalAbortController;
    }
  });
});

describe("examTypes, bilingualExamples, audioUrl, and domains", () => {
  test("extracts deduplicated examTypes and caps bilingualExamples at 3", () => {
    const payload = {
      ec: {
        exam_type: ["CET4", "CET6", "CET4"],
        word: [
          {
            exam_type: ["考研", "TOEFL"],
            trs: [{ tr: [{ l: { i: ["n. 矩阵"] } }] }],
          },
        ],
      },
      blng_sents_part: {
        "sentence-pair": [
          {
            sentence: "<b>Matrix</b> multiplication is fundamental.",
            "sentence-translation": "矩阵乘法是基础。",
            source: "Paper A",
          },
          {
            "sentence-eng": "A sparse matrix saves memory.",
            "sentence-translation": "稀疏矩阵节省内存。",
          },
          {
            sentence: "Invert the matrix.",
            "sentence-translation": "求矩阵的逆。",
          },
          {
            sentence: "Fourth sentence should be truncated.",
            "sentence-translation": "第四句应被截断。",
          },
        ],
      },
    };

    const parsed = parseYoudaoResponse("matrix", payload);
    expect(parsed.examTypes).toEqual(["CET4", "CET6", "考研", "TOEFL"]);
    expect(parsed.bilingualExamples).toHaveLength(3);
    expect(parsed.bilingualExamples[0]).toEqual({
      en: "Matrix multiplication is fundamental.",
      zh: "矩阵乘法是基础。",
      rawEn: "<b>Matrix</b> multiplication is fundamental.",
      source: "Paper A",
    });
    expect(parsed.bilingualExamples[2]?.en).toBe("Invert the matrix.");
  });

  test("handles single-object sentence-pair shape", () => {
    const parsed = parseYoudaoResponse("tensor", {
      blng_sents_part: {
        "sentence-pair": {
          sentence: "Tensors generalize matrices.",
          "sentence-translation": "张量推广了矩阵。",
        },
      },
    });
    expect(parsed.found).toBe(true);
    expect(parsed.bilingualExamples).toEqual([
      { en: "Tensors generalize matrices.", zh: "张量推广了矩阵。" },
    ]);
  });

  test("builds US and UK audio URLs", () => {
    expect(buildYoudaoAudioUrl("matrix", "us")).toBe(
      "https://dict.youdao.com/dictvoice?audio=matrix&type=2",
    );
    expect(buildYoudaoAudioUrl("matrix", "uk")).toBe(
      "https://dict.youdao.com/dictvoice?audio=matrix&type=1",
    );
  });

  test("splits special domains by user preferred majors and includes standard domains", () => {
    expect(YOUDAO_ACADEMIC_DOMAINS).toContain("计算机科学技术");
    expect(YOUDAO_ACADEMIC_DOMAINS).toContain("动力与电气工程");
    expect(YOUDAO_ACADEMIC_DOMAINS).toContain("交通运输工程");

    const { preferred, others } = splitSpecialDomains(
      [
        { major: "物理学", terms: [{ term: "点阵", citeCount: 10 }] },
        { major: "计算机科学技术", terms: [{ term: "矩阵", citeCount: 50 }] },
        { major: "生物学", terms: [{ term: "基质", citeCount: 30 }] },
      ],
      ["生物学", "计算机科学技术"],
    );

    expect(preferred.map((d) => d.major)).toEqual(["生物学", "计算机科学技术"]);
    expect(others.map((d) => d.major)).toEqual(["物理学"]);
  });
});
