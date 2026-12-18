import { describe, expect, test } from "bun:test";
import { parseAiDefinitionBlocks } from "../src/index.ts";

describe("parseAiDefinitionBlocks", () => {
  test("parses headings, list items, highlight spans, bold text, and strips unsafe tags", () => {
    const raw = [
      'matrix 核心含义是<span class="highlight-important">按行和列排列的一组元素</span>，以及**基质**。',
      "",
      "### 这些含义有什么联系",
      "",
      '- <span class="highlight-important">matrix</span>：矩阵<script>alert(1)</script>',
      "* **extracellular matrix**：细胞外基质",
    ].join("\n");

    const blocks = parseAiDefinitionBlocks(raw);
    expect(blocks).toEqual([
      {
        type: "paragraph",
        segments: [
          { type: "text", text: "matrix 核心含义是" },
          { type: "highlight", text: "按行和列排列的一组元素" },
          { type: "text", text: "，以及" },
          { type: "strong", text: "基质" },
          { type: "text", text: "。" },
        ],
      },
      {
        type: "heading",
        level: 3,
        segments: [{ type: "text", text: "这些含义有什么联系" }],
      },
      {
        type: "list_item",
        segments: [
          { type: "highlight", text: "matrix" },
          { type: "text", text: "：矩阵alert(1)" },
        ],
      },
      {
        type: "list_item",
        segments: [
          { type: "strong", text: "extracellular matrix" },
          { type: "text", text: "：细胞外基质" },
        ],
      },
    ]);
  });

  test("returns empty array for empty content", () => {
    expect(parseAiDefinitionBlocks("   \n  ")).toEqual([]);
  });
});
