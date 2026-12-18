/**
 * 归一化词本内单词匹配键（大小写不敏感）。
 */
export function normalizeWordKey(word: string): string {
  return word.trim().toLowerCase();
}

/**
 * 从云词本正文中提取所有已收藏单词的归一化集合，跳过空行与 `#` 章节标题行。
 */
export function extractWordsFromContent(content: string): Set<string> {
  const words = new Set<string>();
  if (!content) return words;

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    words.add(normalizeWordKey(trimmed));
  }

  return words;
}

/**
 * 向词本正文追加单个单词（不做自动分类，完整保留原有内容与手动章节结构）。
 */
export function appendWordToContent(
  content: string,
  word: string,
): { content: string; changed: boolean } {
  const trimmed = word.trim();
  if (!trimmed) {
    return { content, changed: false };
  }

  const existing = extractWordsFromContent(content);
  if (existing.has(normalizeWordKey(trimmed))) {
    return { content, changed: false };
  }

  if (!content) {
    return { content: trimmed, changed: true };
  }

  const separator = content.endsWith("\n") ? "" : "\n";
  return {
    content: `${content}${separator}${trimmed}`,
    changed: true,
  };
}

/**
 * 从词本正文中移除指定单词，完整保留其余单词行与 `#` 章节标题。
 */
export function removeWordFromContent(
  content: string,
  word: string,
): { content: string; changed: boolean } {
  const key = normalizeWordKey(word);
  if (!key || !content) {
    return { content, changed: false };
  }

  const lines = content.split(/\r?\n/);
  let changed = false;

  const kept = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      return true;
    }
    if (normalizeWordKey(trimmed) === key) {
      changed = true;
      return false;
    }
    return true;
  });

  if (!changed) {
    return { content, changed: false };
  }

  return {
    content: kept.join("\n"),
    changed: true,
  };
}
