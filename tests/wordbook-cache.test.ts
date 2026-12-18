import { describe, expect, test } from "bun:test";
import {
  type CreateWordbookInput,
  type UpdateWordbookPatch,
  type Wordbook,
  WordbookManager,
  type WordbookProvider,
  type WordbookSnapshot,
} from "../src/index.ts";

class MockWordbookProvider implements WordbookProvider {
  readonly providerId = "mock";
  readonly displayName = "Mock";
  remoteBooks = new Map<string, Wordbook>();
  indexedWords = new Map<string, string>();
  updateCalls = 0;

  async testConnection() {
    return { ok: true };
  }

  async checkWordAvailable(word: string) {
    const key = word.trim().toLowerCase();
    const canonical = this.indexedWords.get(key);
    if (!canonical) {
      return { available: false, spelling: word.trim(), reason: "墨墨词库未收录该词" };
    }
    return { available: true, spelling: canonical, vocId: `voc-${canonical}` };
  }

  async listWordbooks(): Promise<Wordbook[]> {
    return Array.from(this.remoteBooks.values());
  }

  async getWordbook(id: string): Promise<Wordbook> {
    const book = this.remoteBooks.get(id);
    if (!book) throw new Error("Not found");
    return { ...book };
  }

  async createWordbook(input: CreateWordbookInput): Promise<Wordbook> {
    const book: Wordbook = {
      id: `book-${this.remoteBooks.size + 1}`,
      title: input.title,
      content: input.content ?? "",
      status: input.status ?? "UNPUBLISHED",
    };
    this.remoteBooks.set(book.id, book);
    return { ...book };
  }

  async updateWordbook(id: string, patch: UpdateWordbookPatch): Promise<Wordbook> {
    this.updateCalls++;
    await new Promise((r) => setTimeout(r, 5));
    const updated: Wordbook = {
      id,
      title: patch.title,
      content: patch.content,
      brief: patch.brief,
      status: patch.status,
      tags: patch.tags,
    };
    this.remoteBooks.set(id, updated);
    return { ...updated };
  }
}

describe("WordbookManager", () => {
  test("hydrates snapshot, pins default book first, and rejects unindexed words", async () => {
    const provider = new MockWordbookProvider();
    provider.remoteBooks.set("b1", { id: "b1", title: "Book 1", content: "apple" });
    provider.remoteBooks.set("b2", { id: "b2", title: "Default Book", content: "matrix" });
    provider.indexedWords.set("tensor", "tensor");

    let saved: WordbookSnapshot | null = null;
    const manager = new WordbookManager({
      provider,
      loadSnapshot: () => ({
        wordbooks: [{ id: "b1", title: "Book 1", content: "apple" }],
        syncedAt: 1000,
      }),
      saveSnapshot: (snap) => {
        saved = snap;
      },
    });

    await manager.initFromCache();
    expect(manager.isStarred("apple")).toBe(true);
    expect(manager.isStarred("matrix")).toBe(false);

    await manager.syncAll();
    expect(manager.getOrderedWordbooks("b2").map((b) => b.id)).toEqual(["b2", "b1"]);
    expect(saved).not.toBeNull();

    // 未收录词不应写入词本
    const missing = await manager.starToDefault("ablation", "b2");
    expect(missing.status).toBe("not_indexed");
    expect(missing.isStarred).toBe(false);
    expect(provider.updateCalls).toBe(0);

    // 已收录词写入默认词本
    const added = await manager.starToDefault("Tensor", "b2");
    expect(added).toEqual({
      status: "added",
      word: "tensor",
      bookIds: ["b2"],
      isStarred: true,
    });
  });

  test("merges latest remote content to prevent overwriting mobile edits and supports unchecking all", async () => {
    const provider = new MockWordbookProvider();
    provider.remoteBooks.set("b1", { id: "b1", title: "Book 1", content: "alpha" });
    provider.remoteBooks.set("b2", { id: "b2", title: "Book 2", content: "alpha" });

    const manager = new WordbookManager({ provider });
    await manager.syncAll();

    // 模拟手机端在云端新增了 mobileword
    provider.remoteBooks.set("b1", {
      id: "b1",
      title: "Book 1",
      content: "alpha\nmobileword",
    });

    // 并发勾选/取消同一个词本中的不同词，验证串行队列与远端合并不丢词
    await Promise.all([
      manager.setWordInBook("beta", "b1", true),
      manager.setWordInBook("gamma", "b1", true),
    ]);

    const merged = provider.remoteBooks.get("b1")!.content;
    expect(merged).toContain("mobileword");
    expect(merged).toContain("beta");
    expect(merged).toContain("gamma");

    // 全部取消收藏 alpha 后，isStarred 应变为 false
    await manager.setWordInBook("alpha", "b1", false);
    expect(manager.isStarred("alpha")).toBe(true);
    expect(manager.getMembership("alpha")).toEqual(["b2"]);

    await manager.setWordInBook("alpha", "b2", false);
    expect(manager.isStarred("alpha")).toBe(false);
    expect(manager.getMembership("alpha")).toEqual([]);
  });
});
