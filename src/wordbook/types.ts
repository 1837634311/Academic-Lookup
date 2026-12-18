export type WordbookStatus = "PUBLISHED" | "UNPUBLISHED";

export interface Wordbook {
  id: string;
  title: string;
  brief?: string;
  status?: WordbookStatus;
  tags?: string[];
  content: string;
  updatedAt?: string;
}

export interface CreateWordbookInput {
  title: string;
  brief?: string;
  status?: WordbookStatus;
  tags?: string[];
  content?: string;
}

export interface UpdateWordbookPatch {
  title: string;
  content: string;
  brief?: string;
  status?: WordbookStatus;
  tags?: string[];
}

export interface WordCheckResult {
  available: boolean;
  spelling: string;
  vocId?: string;
  reason?: string;
}

export interface WordbookProvider {
  readonly providerId: string;
  readonly displayName: string;
  testConnection(): Promise<{ ok: boolean; message?: string }>;
  checkWordAvailable(word: string): Promise<WordCheckResult>;
  listWordbooks(): Promise<Wordbook[]>;
  getWordbook(id: string): Promise<Wordbook>;
  createWordbook(input: CreateWordbookInput): Promise<Wordbook>;
  updateWordbook(id: string, patch: UpdateWordbookPatch): Promise<Wordbook>;
  setWordInWordbook?(
    bookId: string,
    word: string,
    included: boolean,
  ): Promise<{ changed?: boolean } | void>;
  deleteWordbook?(id: string): Promise<void>;
}

export interface WordbookSnapshot {
  wordbooks: Wordbook[];
  syncedAt: number;
}

export type WordbookErrorCode =
  | "AUTH_REQUIRED"
  | "AUTH_INVALID"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "NETWORK"
  | "API_ERROR";

export class WordbookError extends Error {
  readonly code: WordbookErrorCode;
  readonly status?: number;

  constructor(code: WordbookErrorCode, message: string, status?: number) {
    super(message);
    this.name = "WordbookError";
    this.code = code;
    this.status = status;
  }
}
