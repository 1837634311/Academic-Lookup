/**
 * 规范化从 PDF 或网页中划选的文本：
 * 1. 自动拼接 PDF 双栏/断行连字符（如 "optimiza-\ntion" -> "optimization"）
 * 2. 折叠多余空白与换行
 * 3. 去除首尾标点符号，保留单词内部的连字符与撇号
 */
export function normalizePdfSelection(raw: string): string {
  const dehyphenated = raw.replace(/([A-Za-z])-\s*[\r\n]+\s*([A-Za-z])/g, "$1$2");
  const collapsed = dehyphenated.replace(/\s+/g, " ").trim();
  return collapsed.replace(
    /^[^A-Za-z0-9\u4e00-\u9fff]+|[^A-Za-z0-9\u4e00-\u9fff]+$/g,
    "",
  );
}

const ENGLISH_PHRASE_RE = /^[A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z][A-Za-z'-]*)*$/;
const CJK_RE = /[\u4e00-\u9fff]/;

/**
 * 判断规范化后的文本是否适合「自动划词查词」：
 * 仅接受 1..maxWords 个英文单词/短语（总长度 <= 64），跳过长句、纯数字、公式及中文文本。
 */
export function isAutoLookupCandidate(normalized: string, maxWords = 4): boolean {
  if (!normalized || normalized.length > 64) {
    return false;
  }
  if (CJK_RE.test(normalized)) {
    return false;
  }
  if (!ENGLISH_PHRASE_RE.test(normalized)) {
    return false;
  }
  const tokens = normalized.split(/\s+/);
  return tokens.length >= 1 && tokens.length <= maxWords;
}
