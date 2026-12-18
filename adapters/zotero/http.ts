import "./zotero-globals.d.ts";

/**
 * 在 Zotero 插件沙盒中优先使用原生 Zotero.HTTP.request（自动复用代理设置且不依赖浏览器全局 AbortController），
 * 在浏览器测试/Chrome 环境中回退至标准 fetch。
 */
export function createZoteroFetch(): typeof fetch {
  if (
    typeof Zotero !== "undefined" &&
    Zotero.HTTP &&
    typeof Zotero.HTTP.request === "function"
  ) {
    const zoteroHttp = Zotero.HTTP;
    return (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url =
        typeof input === "string"
          ? input
          : typeof URL === "function" && input instanceof URL
            ? input.toString()
            : input.url;
      const method = (init?.method ?? "GET").toUpperCase();

      const headers: Record<string, string> = {};
      if (init?.headers) {
        if (typeof Headers === "function" && init.headers instanceof Headers) {
          init.headers.forEach((v, k) => {
            headers[k] = v;
          });
        } else if (Array.isArray(init.headers)) {
          for (const [k, v] of init.headers) {
            if (k && v !== undefined) headers[k] = v;
          }
        } else {
          for (const [k, v] of Object.entries(init.headers)) {
            if (v !== undefined) headers[k] = v;
          }
        }
      }

      const body = typeof init?.body === "string" ? init.body : undefined;
      const xhr = await zoteroHttp.request(method, url, {
        headers,
        ...(body !== undefined ? { body } : {}),
        timeout: 10000,
        responseType: "text",
        successCodes: false,
      });

      const status = typeof xhr.status === "number" ? xhr.status : 0;
      const statusText = xhr.statusText ?? "";
      const responseText = typeof xhr.responseText === "string" ? xhr.responseText : "";

      return {
        ok: status >= 200 && status < 300,
        status,
        statusText,
        text: async () => responseText,
        json: async () => JSON.parse(responseText || "null"),
      } as unknown as Response;
    }) as typeof fetch;
  }

  return globalThis.fetch.bind(globalThis);
}
