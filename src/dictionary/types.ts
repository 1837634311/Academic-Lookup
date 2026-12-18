export interface BasicMeaning {
  pos?: string;
  meaning: string;
  raw: string;
}

export interface SpecialExample {
  en: string;
  zh: string;
  docTitle?: string;
}

export interface SpecialTerm {
  term: string;
  citeCount: number;
  example?: SpecialExample;
}

export interface SpecialDomainMeaning {
  major: string;
  terms: SpecialTerm[];
}

export interface WordPhonetic {
  us?: string;
  uk?: string;
}

export interface AiDefinition {
  /** 去除内联 HTML 高亮标签后的 Markdown 正文 */
  content: string;
  /** 有道返回的原始正文（保留 <span class="highlight-important"> 标签） */
  rawContent: string;
  /** 从 <span class="highlight-important"> 提取出的核心高亮片段 */
  highlights: string[];
  type?: string;
  suggestions?: string[];
}

export interface BilingualExample {
  en: string;
  zh: string;
  rawEn?: string;
  source?: string;
}

export interface WordLookupResult {
  query: string;
  word: string;
  found: boolean;
  phonetic?: WordPhonetic;
  examTypes: string[];
  basicMeanings: BasicMeaning[];
  specialDomains: SpecialDomainMeaning[];
  specialTotalPapers?: string;
  bilingualExamples: BilingualExample[];
  aiDefinition?: AiDefinition;
}

export interface LookupOptions {
  timeoutMs?: number;
  fetch?: typeof fetch;
  signal?: AbortSignal;
  includeExamples?: boolean;
  maxSpecialEntries?: number;
  maxSpecialTermsPerMajor?: number;
  maxBilingualExamples?: number;
}
