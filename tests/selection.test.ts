import { describe, expect, test } from "bun:test";
import { isAutoLookupCandidate, normalizePdfSelection } from "../src/index.ts";

describe("normalizePdfSelection", () => {
  test("repairs hyphenated PDF line breaks and strips surrounding punctuation", () => {
    expect(normalizePdfSelection("  optimiza-\ntion  ")).toBe("optimization");
    expect(normalizePdfSelection("back-\r\n  propagation,")).toBe("backpropagation");
    expect(normalizePdfSelection('"(self-attention).')).toBe("self-attention");
    expect(normalizePdfSelection("gradient\n  descent")).toBe("gradient descent");
  });

  test("preserves internal apostrophes and hyphens", () => {
    expect(normalizePdfSelection("  state-of-the-art  ")).toBe("state-of-the-art");
    expect(normalizePdfSelection("'don't'")).toBe("don't");
  });
});

describe("isAutoLookupCandidate", () => {
  test("accepts 1 to 4 English word tokens", () => {
    expect(isAutoLookupCandidate("ablation")).toBe(true);
    expect(isAutoLookupCandidate("gradient descent")).toBe(true);
    expect(isAutoLookupCandidate("self-attention mechanism")).toBe(true);
    expect(isAutoLookupCandidate("large language model training")).toBe(true);
  });

  test("rejects long sentences, Chinese text, numbers, and empty strings", () => {
    expect(isAutoLookupCandidate("")).toBe(false);
    expect(isAutoLookupCandidate("this sentence has five words now")).toBe(false);
    expect(isAutoLookupCandidate("机器学习")).toBe(false);
    expect(isAutoLookupCandidate("12345")).toBe(false);
    expect(isAutoLookupCandidate("x = y + z")).toBe(false);
    expect(isAutoLookupCandidate("a".repeat(65))).toBe(false);
  });
});
