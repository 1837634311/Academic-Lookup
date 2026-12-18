import { describe, expect, test } from "bun:test";
import {
  EudicWordbookProvider,
  WordbookError,
  WordbookManager,
} from "../src/index.ts";

describe("EudicWordbookProvider", () => {
  test("normalizes NIS token prefix and checks word availability", async () => {
    let authHeader = "";
    const mockFetch: typeof fetch = async (_input, init) => {
      authHeader = (init?.headers as Record<string, string>)?.Authorization ?? "";
      return new Response(
        JSON.stringify({ data: [{ id: "0", name: "我的生词本", language: "en" }] }),
        { status: 200 },
      );
    };

    const p1 = new EudicWordbookProvider({ token: "  abc123  ", fetch: mockFetch });
    expect((await p1.testConnection()).ok).toBe(true);
    expect(authHeader).toBe("NIS abc123");

    const p2 = new EudicWordbookProvider({ token: "nis   xyz789", fetch: mockFetch });
    expect((await p2.testConnection()).ok).toBe(true);
    expect(authHeader).toBe("NIS xyz789");

    expect(await p1.checkWordAvailable("  matrix  ")).toEqual({
      available: true,
      spelling: "matrix",
    });
    expect((await p1.checkWordAvailable("   ")).available).toBe(false);
  });

  test("lists categories and paginates studylist words from page=0", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/studylist/category")) {
        return new Response(
          JSON.stringify({
            data: [{ id: "0", name: "默认生词本" }, { id: "42", name: "论文词汇" }],
          }),
          { status: 200 },
        );
      }
      if (url.includes("category_id=0") && url.includes("page=0")) {
        const page0 = Array.from({ length: 100 }, (_, i) => ({ word: `word${i}` }));
        return new Response(JSON.stringify({ data: page0 }), { status: 200 });
      }
      if (url.includes("category_id=0") && url.includes("page=1")) {
        return new Response(JSON.stringify({ data: [{ word: "matrix" }] }), { status: 200 });
      }
      if (url.includes("category_id=42") && url.includes("page=0")) {
        return new Response(JSON.stringify({ data: [{ word: "tensor" }] }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    };

    const provider = new EudicWordbookProvider({ token: "tok", fetch: mockFetch });
    const books = await provider.listWordbooks();
    expect(books).toHaveLength(2);
    expect(books[0].title).toBe("默认生词本");
    expect(books[0].content.split("\n")).toHaveLength(101);
    expect(books[1]).toEqual({ id: "42", title: "论文词汇", content: "tensor" });
  });

  test("creates category, adds/removes words incrementally with WordbookManager, and maps 401", async () => {
    const calls: Array<{ method: string; url: string; body?: unknown }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, url, body });

      if (url.includes("/studylist/category") && method === "GET") {
        return new Response(JSON.stringify({ data: [{ id: "10", name: "Paper" }] }), {
          status: 200,
        });
      }
      if (url.includes("/studylist/category") && method === "POST") {
        return new Response(
          JSON.stringify({ data: { id: "11", name: body.name, language: "en" } }),
          { status: 201 },
        );
      }
      if (url.includes("/studylist/words") && method === "GET") {
        return new Response(JSON.stringify({ data: [{ word: "alpha" }] }), { status: 200 });
      }
      if (url.includes("/studylist/words") && method === "POST") {
        return new Response(JSON.stringify({ message: "ok" }), { status: 201 });
      }
      if (url.includes("/studylist/words") && method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({ message: "unauthorized" }), { status: 401 });
    };

    const provider = new EudicWordbookProvider({ token: "tok", fetch: mockFetch });
    const manager = new WordbookManager({ provider });
    await manager.syncAll();

    const created = await manager.createWordbook({ title: "New List" });
    expect(created).toEqual({ id: "11", title: "New List", content: "" });

    const added = await manager.starToDefault("beta", "10");
    expect(added).toEqual({
      status: "added",
      word: "beta",
      bookIds: ["10"],
      isStarred: true,
    });
    expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/studylist/words"))).toBe(true);

    const removed = await manager.setWordInBook("alpha", "10", false);
    expect(removed).toEqual({ bookIds: [], isStarred: false, changed: true });
    expect(calls.some((c) => c.method === "DELETE" && c.url.endsWith("/studylist/words"))).toBe(
      true,
    );

    const badProvider = new EudicWordbookProvider({
      token: "bad",
      fetch: async () => new Response(JSON.stringify({ message: "bad token" }), { status: 401 }),
    });
    await expect(badProvider.listWordbooks()).rejects.toThrow(WordbookError);
  });
});
