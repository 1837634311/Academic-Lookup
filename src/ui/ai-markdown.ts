export type InlineSegment =
  | { type: "text"; text: string }
  | { type: "highlight"; text: string }
  | { type: "strong"; text: string };

export type AiContentBlock =
  | { type: "heading"; level: number; segments: InlineSegment[] }
  | { type: "paragraph"; segments: InlineSegment[] }
  | { type: "list_item"; segments: InlineSegment[] };

function stripHtmlTags(text: string): string {
  return text.replace(/<[^>]+>/g, "");
}

function parseStrongAndText(input: string): InlineSegment[] {
  const cleaned = stripHtmlTags(input);
  if (!cleaned) return [];

  const segments: InlineSegment[] = [];
  const boldRegex = /\*\*([\s\S]+?)\*\*/g;
  let lastIndex = 0;

  for (const match of cleaned.matchAll(boldRegex)) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > lastIndex) {
      const plain = cleaned.slice(lastIndex, matchIndex);
      if (plain) segments.push({ type: "text", text: plain });
    }
    const boldText = match[1];
    if (boldText) {
      segments.push({ type: "strong", text: boldText });
    }
    lastIndex = matchIndex + match[0].length;
  }

  if (lastIndex < cleaned.length) {
    const tail = cleaned.slice(lastIndex);
    if (tail) segments.push({ type: "text", text: tail });
  }

  return segments;
}

function parseInlineSegments(line: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  const highlightRegex =
    /<span\b[^>]*class=["'][^"']*highlight-important[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi;

  let lastIndex = 0;
  for (const match of line.matchAll(highlightRegex)) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > lastIndex) {
      segments.push(...parseStrongAndText(line.slice(lastIndex, matchIndex)));
    }
    const highlighted = stripHtmlTags(match[1] ?? "");
    if (highlighted) {
      segments.push({ type: "highlight", text: highlighted });
    }
    lastIndex = matchIndex + match[0].length;
  }

  if (lastIndex < line.length) {
    segments.push(...parseStrongAndText(line.slice(lastIndex)));
  }

  return segments;
}

/**
 * 将有道 AI 释义的原始 Markdown + 高亮 HTML 安全解析为结构化块，
 * 渲染层可完全通过 DOM textContent 构建，避免任何 innerHTML 注入风险。
 */
export function parseAiDefinitionBlocks(rawContent: string): AiContentBlock[] {
  const normalized = rawContent.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];

  const blocks: AiContentBlock[] = [];
  const lines = normalized.split("\n");
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const joined = paragraphLines.join(" ").trim();
    paragraphLines = [];
    if (!joined) return;
    const segments = parseInlineSegments(joined);
    if (segments.length > 0) {
      blocks.push({ type: "paragraph", segments });
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch && headingMatch[1] && headingMatch[2]) {
      flushParagraph();
      const segments = parseInlineSegments(headingMatch[2]);
      if (segments.length > 0) {
        blocks.push({
          type: "heading",
          level: headingMatch[1].length,
          segments,
        });
      }
      continue;
    }

    const listMatch = line.match(/^[-*]\s+(.+)$/);
    if (listMatch && listMatch[1]) {
      flushParagraph();
      const segments = parseInlineSegments(listMatch[1]);
      if (segments.length > 0) {
        blocks.push({
          type: "list_item",
          segments,
        });
      }
      continue;
    }

    paragraphLines.push(line);
  }

  flushParagraph();
  return blocks;
}
