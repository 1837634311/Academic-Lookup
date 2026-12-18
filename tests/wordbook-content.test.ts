import { describe, expect, test } from "bun:test";
import {
  appendWordToContent,
  extractWordsFromContent,
  removeWordFromContent,
} from "../src/index.ts";

describe("wordbook content helpers", () => {
  test("extracts words case-insensitively while ignoring blank lines and # chapters", () => {
    const content = "# 第一章\nMatrix\n\n  Gradient Descent \n# 第二章\nablation";
    const set = extractWordsFromContent(content);
    expect(set.has("matrix")).toBe(true);
    expect(set.has("gradient descent")).toBe(true);
    expect(set.has("ablation")).toBe(true);
    expect(set.has("# 第一章")).toBe(false);
    expect(set.size).toBe(3);
  });

  test("appends word without auto-chapters, preserves headers, and dedupes", () => {
    const initial = "# My Chapter\nmatrix";
    const dup = appendWordToContent(initial, "MATRIX");
    expect(dup.changed).toBe(false);
    expect(dup.content).toBe(initial);

    const added = appendWordToContent(initial, "tensor");
    expect(added.changed).toBe(true);
    expect(added.content).toBe("# My Chapter\nmatrix\ntensor");

    const fromEmpty = appendWordToContent("", "eigenvalue");
    expect(fromEmpty).toEqual({ content: "eigenvalue", changed: true });
  });

  test("removes word cleanly while keeping other words and # chapters intact", () => {
    const content = "# Chapter 1\nMatrix\ntensor\neigenvalue";
    const missing = removeWordFromContent(content, "ablation");
    expect(missing.changed).toBe(false);
    expect(missing.content).toBe(content);

    const removed = removeWordFromContent(content, "matrix");
    expect(removed.changed).toBe(true);
    expect(removed.content).toBe("# Chapter 1\ntensor\neigenvalue");
  });
});
