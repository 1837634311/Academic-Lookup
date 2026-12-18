import { describe, expect, test } from "bun:test";
import { MaimemoWordbookProvider, WordbookError } from "../src/index.ts";

describe("MaimemoWordbookProvider", () => {
  test("normalizes Bearer prefix and checks word availability (found & 404)", async () => {
    let authHeader = "";
    const mockFetch: typeof fetch = async (input, init) => {
      authHeader = (init?.headers as Record<string, string>)?.Authorization ?? "";
      const url = String(input);
      if (url.includes("spelling=matrix")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { voc: { id: "voc-1", spelling: "matrix" } },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ success: false, errors: ["not found"] }), {
        status: 404,
      });
    };

    const provider = new MaimemoWordbookProvider({
      token: "  Bearer my-secret-token  ",
      fetch: mockFetch,
    });

    const ok = await provider.checkWordAvailable("matrix");
    expect(authHeader).toBe("Bearer my-secret-token");
    expect(ok).toEqual({ available: true, spelling: "matrix", vocId: "voc-1" });

    const missing = await provider.checkWordAvailable("zzzzword");
    expect(missing.available).toBe(false);
  });

  test("paginates listWordbooks with limit=10 and hydrates missing content", async () => {
    const requestedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes("/notepads?limit=10&offset=0")) {
        const page1 = Array.from({ length: 10 }, (_, i) => ({
          id: `np-${i}`,
          title: `Book ${i}`,
          content: `word${i}`,
        }));
        return new Response(JSON.stringify({ success: true, data: { notepads: page1 } }), {
          status: 200,
        });
      }
      if (url.includes("/notepads?limit=10&offset=10")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { notepads: [{ id: "np-10", title: "Book 10" }] },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/notepads/np-10")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { notepad: { id: "np-10", title: "Book 10", content: "ablation" } },
          }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    };

    const provider = new MaimemoWordbookProvider({ token: "tok", fetch: mockFetch });
    const books = await provider.listWordbooks();
    expect(books).toHaveLength(11);
    expect(books[10]).toEqual({ id: "np-10", title: "Book 10", content: "ablation" });
    expect(requestedUrls.some((u) => u.endsWith("/notepads/np-10"))).toBe(true);
  });

  test("creates, updates, and deletes wordbooks while preserving content when API omits it", async () => {
    let lastMethod = "";
    let lastBody: unknown;
    const mockFetch: typeof fetch = async (input, init) => {
      lastMethod = init?.method ?? "GET";
      lastBody = init?.body ? JSON.parse(String(init.body)) : undefined;
      const url = String(input);
      if (lastMethod === "DELETE" && url.endsWith("/notepads/np-new")) {
        return new Response(JSON.stringify({ success: true, errors: [] }), { status: 200 });
      }
      if (url.endsWith("/notepads")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              notepad: {
                id: "np-new",
                title: "Papers",
                status: "UNPUBLISHED",
                tags: [],
              },
            },
          }),
          { status: 201 },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            notepad: {
              id: "np-new",
              title: "Papers",
              status: "UNPUBLISHED",
              tags: ["自用"],
            },
          },
        }),
        { status: 201 },
      );
    };

    const provider = new MaimemoWordbookProvider({ token: "tok", fetch: mockFetch });
    const created = await provider.createWordbook({ title: "Papers" });
    expect(lastMethod).toBe("POST");
    expect(created.id).toBe("np-new");
    expect(created.content).toBe("# Papers");

    const updated = await provider.updateWordbook("np-new", {
      title: "Papers",
      content: "matrix",
      tags: ["自用"],
    });
    expect(lastMethod).toBe("POST");
    expect(lastBody).toEqual({
      notepad: {
        title: "Papers",
        content: "matrix",
        brief: "",
        status: "UNPUBLISHED",
        tags: ["自用"],
      },
    });
    expect(updated.content).toBe("matrix");

    const cleared = await provider.updateWordbook("np-new", {
      title: "Papers",
      content: "",
    });
    expect(cleared.content).toBe("# Papers");

    await provider.deleteWordbook("np-new");
    expect(lastMethod).toBe("DELETE");
  });

  test("maps 401 and 429 errors to typed WordbookError", async () => {
    const provider401 = new MaimemoWordbookProvider({
      token: "bad",
      fetch: async () => new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401 }),
    });
    await expect(provider401.listWordbooks()).rejects.toMatchObject({
      name: "WordbookError",
      code: "AUTH_INVALID",
    });

    const provider429 = new MaimemoWordbookProvider({
      token: "ok",
      fetch: async () => new Response(JSON.stringify({ message: "Too fast" }), { status: 429 }),
    });
    await expect(provider429.listWordbooks()).rejects.toBeInstanceOf(WordbookError);
    await expect(provider429.listWordbooks()).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  test("works cleanly when global AbortController is undefined (Zotero sandbox)", async () => {
    const originalAbortController = globalThis.AbortController;
    // @ts-expect-error testing missing AbortController in sandbox
    globalThis.AbortController = undefined;
    try {
      const provider = new MaimemoWordbookProvider({
        token: "tok",
        fetch: async () =>
          new Response(
            JSON.stringify({
              success: true,
              data: { voc: { id: "v1", spelling: "matrix" } },
            }),
            { status: 200 },
          ),
      });
      const res = await provider.checkWordAvailable("matrix");
      expect(res).toEqual({ available: true, spelling: "matrix", vocId: "v1" });
    } finally {
      globalThis.AbortController = originalAbortController;
    }
  });
});
