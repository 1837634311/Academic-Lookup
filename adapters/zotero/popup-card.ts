import {
  type AiContentBlock,
  type InlineSegment,
  isAutoLookupCandidate,
  normalizePdfSelection,
  parseAiDefinitionBlocks,
  type SpecialDomainMeaning,
  splitSpecialDomains,
  type WordLookupResult,
} from "../../src/index.ts";
import { type AcademicLookupController, WORDBOOK_MENUPOPUP_ID } from "./controller.ts";
import "./zotero-globals.d.ts";

const STYLE_ELEMENT_ID = "al-popup-style";
const SVG_NS = "http://www.w3.org/2000/svg";
const XUL_NS = "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul";

const POPUP_CSS = `
.selection-popup:has(.mml-card),
.popup:has(.mml-card),
[data-al-widened="1"] {
  width: min(320px, calc(100vw - 24px)) !important;
  max-width: min(320px, calc(100vw - 24px)) !important;
  box-sizing: border-box !important;
}

.mml-popup-root {
  --al-text: var(--fill-primary, CanvasText);
  --al-muted: var(--fill-secondary, GrayText);
  --al-accent: var(--accent-blue, var(--color-accent, AccentColor));
  --al-fill-subtle: var(--fill-quinary, color-mix(in srgb, currentColor 8%, transparent));
  --al-fill-hover: var(--fill-quarternary, color-mix(in srgb, currentColor 14%, transparent));
  --al-border: var(--fill-quarternary, var(--material-border, color-mix(in srgb, currentColor 18%, transparent)));
  --al-highlight-bg: color-mix(in srgb, var(--al-accent) 22%, transparent);
  --al-notice-bg: color-mix(in srgb, var(--color-yellow, #d97706) 15%, transparent);
  --al-notice-text: var(--color-yellow, CanvasText);
  --al-error-bg: color-mix(in srgb, var(--color-red, #dc2626) 14%, transparent);
  --al-error-text: var(--color-red, CanvasText);
  position: relative;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  font: inherit;
  line-height: 1.45;
  color: var(--al-text);
  margin-top: 2px;
}

.mml-popup-root button,
.mml-popup-root input {
  font: inherit;
}

.mml-popup-root [hidden],
.mml-notice[hidden] {
  display: none !important;
}

.mml-trigger-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 5px;
  border: 1px solid var(--al-border);
  background: transparent;
  color: var(--al-text);
  font-size: 0.92em;
  font-weight: 500;
  cursor: pointer;
  user-select: none;
}

.mml-trigger-btn:hover {
  background: var(--al-fill-subtle);
  color: var(--al-accent);
}

.mml-card {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  max-height: 320px;
  overflow-y: auto;
  overflow-x: hidden;
  background: transparent;
  border: none;
  border-radius: 0;
  padding: 4px 2px 2px;
  box-sizing: border-box;
  text-align: left;
  cursor: text;
  user-select: text;
  -moz-user-select: text;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.mml-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.mml-word-block {
  min-width: 0;
  flex: 1;
}

.mml-word-title {
  font-size: 1.15em;
  font-weight: 700;
  color: var(--al-text);
  word-break: break-word;
}

.mml-phonetics {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}

.mml-phonetic-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 100%;
  padding: 1px 6px;
  border-radius: 4px;
  border: none;
  background: var(--al-fill-subtle);
  color: var(--al-muted);
  font-size: 0.88em;
  cursor: pointer;
  user-select: none;
}

.mml-phonetic-btn:hover {
  background: var(--al-fill-hover);
  color: var(--al-accent);
}

.mml-star-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  cursor: pointer;
  user-select: none;
}

.mml-star-btn:hover {
  background: var(--al-fill-subtle);
}

.mml-star-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}

.mml-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 5px;
  padding: 4px 7px;
  border-radius: 5px;
  background: var(--al-notice-bg);
  color: var(--al-notice-text);
  font-size: 0.88em;
}

.mml-notice-error {
  background: var(--al-error-bg);
  color: var(--al-error-text);
}

.mml-notice-link {
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  font-size: 0.92em;
  cursor: pointer;
  user-select: none;
}

.mml-notice-link:hover {
  opacity: 0.8;
}

.mml-exam-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 5px;
}

.mml-exam-tag {
  font-size: 0.86em;
  padding: 1px 5px;
  border-radius: 3px;
  background: var(--al-fill-subtle);
  color: var(--al-text);
}

.mml-section {
  margin-top: 7px;
  padding-top: 6px;
  border-top: 1px solid var(--al-border);
}

.mml-section-title {
  font-size: 0.88em;
  font-weight: 600;
  color: var(--al-muted);
  margin-bottom: 3px;
}

.mml-meaning-row {
  margin-bottom: 2px;
}

.mml-pos {
  font-weight: 600;
  color: var(--al-accent);
  margin-right: 5px;
}

.mml-ai-body {
  line-height: 1.5;
  color: var(--al-text);
}

.mml-ai-body.mml-ai-collapsed {
  max-height: 6.1em;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(to bottom, #000 58%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 58%, transparent 100%);
}

.mml-ai-heading {
  font-weight: 700;
  margin: 5px 0 2px;
}

.mml-ai-para {
  margin: 0 0 3px;
}

.al-ai-list {
  margin: 2px 0 4px;
  padding-left: 1.2em;
}

.al-ai-list li {
  margin: 1px 0;
}

.mml-ai-highlight {
  font-weight: 600;
  background: linear-gradient(transparent 50%, var(--al-highlight-bg) 50%);
  border-radius: 2px;
  padding: 0 2px;
}

.mml-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-top: 2px;
  padding: 1px 0;
  border: none;
  background: transparent;
  color: var(--al-muted);
  font-size: 0.88em;
  cursor: pointer;
  user-select: none;
}

.mml-toggle-btn:hover {
  color: var(--al-accent);
}

.al-details {
  margin-top: 3px;
}

.al-summary {
  cursor: pointer;
  color: var(--al-muted);
  font-size: 0.88em;
  list-style-position: inside;
  user-select: none;
}

.al-summary:hover {
  color: var(--al-accent);
}

.al-details-body {
  margin-top: 3px;
}

.mml-domain-row {
  margin-bottom: 3px;
}

.mml-domain-major {
  display: inline-block;
  font-size: 0.86em;
  font-weight: 600;
  padding: 0 4px;
  margin-right: 5px;
  border-radius: 3px;
  background: var(--al-fill-subtle);
  color: var(--al-text);
}

.mml-example-item {
  margin-bottom: 5px;
}

.mml-example-en {
  color: var(--al-text);
}

.mml-example-zh {
  color: var(--al-muted);
  font-size: 0.92em;
}

.mml-muted {
  color: var(--al-muted);
}
`;

function ensureStylesInjected(doc: Document): void {
  const legacyStyle = doc.getElementById("mml-popup-style");
  if (legacyStyle) {
    legacyStyle.remove();
  }
  const existing = doc.getElementById(STYLE_ELEMENT_ID);
  if (existing) {
    if (existing.textContent !== POPUP_CSS) {
      existing.textContent = POPUP_CSS;
    }
    return;
  }
  const style = doc.createElement("style");
  style.id = STYLE_ELEMENT_ID;
  style.textContent = POPUP_CSS;
  (doc.head ?? doc.documentElement).appendChild(style);
}

/**
 * 方案 A：仅在查词卡片展开时，将 Zotero 原生划词弹窗容器本身拓宽至约 320px，
 * 并在超出右边界时自动左移，保持单框一体不溢出。
 */
function widenNativePopupContainer(doc: Document, root: HTMLElement): void {
  const win = doc.defaultView;
  let candidate: HTMLElement | null = root.parentElement;
  let target: HTMLElement | null = null;

  for (let depth = 0; depth < 5 && candidate; depth++) {
    if (candidate === doc.body || candidate === doc.documentElement) break;
    if (
      candidate.classList.contains("selection-popup") ||
      candidate.classList.contains("popup")
    ) {
      target = candidate;
      break;
    }
    if (!target && win) {
      const pos = win.getComputedStyle(candidate).position;
      if (pos === "absolute" || pos === "fixed") {
        target = candidate;
      }
    }
    candidate = candidate.parentElement;
  }

  if (!target) return;
  target.setAttribute("data-al-widened", "1");

  if (!win) return;
  const raf = win.requestAnimationFrame ?? ((cb: () => void) => setTimeout(cb, 0));
  raf(() => {
    if (!target || !target.isConnected) return;
    const rect = target.getBoundingClientRect();
    const maxRight = win.innerWidth - 12;
    if (rect.right > maxRight) {
      const overflow = rect.right - maxRight;
      const computedLeft = Number.parseFloat(win.getComputedStyle(target).left);
      if (Number.isFinite(computedLeft)) {
        target.style.left = `${Math.max(8, computedLeft - overflow)}px`;
      }
    }
  });
}

function createStarSvg(doc: Document, starred: boolean): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");

  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute(
    "d",
    "M12 2.5L14.95 8.48L21.55 9.44L16.77 14.09L17.9 20.66L12 17.56L6.1 20.66L7.23 14.09L2.45 9.44L9.05 8.48L12 2.5Z",
  );
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("stroke-linecap", "round");
  if (starred) {
    path.setAttribute("fill", "#f5b301");
    path.setAttribute("stroke", "#f5b301");
    path.setAttribute("stroke-width", "1.5");
  } else {
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-opacity", "0.45");
    path.setAttribute("stroke-width", "2");
  }
  svg.appendChild(path);
  return svg;
}

function createSpeakerSvg(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "11");
  svg.setAttribute("height", "11");
  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute(
    "d",
    "M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z",
  );
  path.setAttribute("fill", "currentColor");
  svg.appendChild(path);
  return svg;
}

function appendInlineSegments(
  doc: Document,
  parent: HTMLElement,
  segments: readonly InlineSegment[],
): void {
  for (const seg of segments) {
    if (seg.type === "highlight") {
      const span = doc.createElement("span");
      span.className = "mml-ai-highlight";
      span.textContent = seg.text;
      parent.appendChild(span);
    } else if (seg.type === "strong") {
      const strong = doc.createElement("strong");
      strong.textContent = seg.text;
      parent.appendChild(strong);
    } else {
      parent.appendChild(doc.createTextNode(seg.text));
    }
  }
}

function renderAiBlocks(
  doc: Document,
  container: HTMLElement,
  blocks: readonly AiContentBlock[],
): void {
  let activeList: HTMLUListElement | null = null;

  for (const block of blocks) {
    if (block.type === "list_item") {
      if (!activeList) {
        activeList = doc.createElement("ul");
        activeList.className = "al-ai-list";
        container.appendChild(activeList);
      }
      const li = doc.createElement("li");
      appendInlineSegments(doc, li, block.segments);
      activeList.appendChild(li);
      continue;
    }

    activeList = null;
    const el = doc.createElement("div");
    el.className = block.type === "heading" ? "mml-ai-heading" : "mml-ai-para";
    appendInlineSegments(doc, el, block.segments);
    container.appendChild(el);
  }
}

function renderDomainList(
  doc: Document,
  parent: HTMLElement,
  domains: readonly SpecialDomainMeaning[],
): void {
  for (const domain of domains) {
    const row = doc.createElement("div");
    row.className = "mml-domain-row";

    const major = doc.createElement("span");
    major.className = "mml-domain-major";
    major.textContent = domain.major;
    row.appendChild(major);

    const summary = domain.terms
      .slice(0, 4)
      .map((t) => (t.citeCount > 0 ? `${t.term} (${t.citeCount})` : t.term))
      .join("；");
    row.appendChild(doc.createTextNode(summary));
    parent.appendChild(row);
  }
}

function stopPopupDismiss(ev: Event): void {
  ev.stopPropagation();
}

function getCardSelectedText(doc: Document, card: HTMLElement): string {
  try {
    const sel = doc.defaultView?.getSelection?.();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return "";
    const anchor = sel.anchorNode;
    if (!anchor || !card.contains(anchor)) return "";
    return sel.toString().trim();
  } catch {
    return "";
  }
}

function wireInCardCopySupport(doc: Document, root: HTMLElement, card: HTMLElement): void {
  const onDocKeyDown = (ev: KeyboardEvent) => {
    if (!root.isConnected) {
      doc.removeEventListener("keydown", onDocKeyDown, true);
      doc.removeEventListener("copy", onDocCopy, true);
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "c") {
      if (getCardSelectedText(doc, card)) {
        ev.stopPropagation();
      }
    }
  };

  const onDocCopy = (ev: ClipboardEvent) => {
    if (!root.isConnected) {
      doc.removeEventListener("keydown", onDocKeyDown, true);
      doc.removeEventListener("copy", onDocCopy, true);
      return;
    }
    const text = getCardSelectedText(doc, card);
    if (!text) return;
    if (ev.clipboardData) {
      ev.clipboardData.setData("text/plain", text);
      ev.preventDefault();
    }
    ev.stopPropagation();
  };

  doc.addEventListener("keydown", onDocKeyDown, true);
  doc.addEventListener("copy", onDocCopy, true);

  card.addEventListener("contextmenu", (ev) => {
    if (getCardSelectedText(doc, card)) {
      ev.stopPropagation();
    }
  });
}

function renderLookupCard(
  doc: Document,
  root: HTMLElement,
  controller: AcademicLookupController,
  result: WordLookupResult,
): void {
  root.replaceChildren();

  const card = doc.createElement("div");
  card.className = "mml-card";
  card.addEventListener("mousedown", stopPopupDismiss);
  card.addEventListener("mouseup", stopPopupDismiss);
  card.addEventListener("click", stopPopupDismiss);
  wireInCardCopySupport(doc, root, card);
  root.appendChild(card);

  if (!result.found) {
    const empty = doc.createElement("div");
    empty.className = "mml-muted";
    empty.textContent = `未找到「${result.query}」的中文释义。`;
    card.appendChild(empty);
    return;
  }

  let currentWord = result.word;
  const settings = controller.getSettings();

  const header = doc.createElement("div");
  header.className = "mml-header";
  card.appendChild(header);

  const wordBlock = doc.createElement("div");
  wordBlock.className = "mml-word-block";
  header.appendChild(wordBlock);

  const titleEl = doc.createElement("div");
  titleEl.className = "mml-word-title";
  titleEl.textContent = result.word;
  wordBlock.appendChild(titleEl);

  const starBtn = doc.createElement("button");
  starBtn.type = "button";
  starBtn.className = "mml-star-btn";
  starBtn.title = "收藏到云词本";
  header.appendChild(starBtn);

  const noticeEl = doc.createElement("div");
  noticeEl.className = "mml-notice";
  noticeEl.hidden = true;
  card.appendChild(noticeEl);

  let lastMenuClosedAt = 0;

  const showNotice = (
    text: string,
    options: { isError?: boolean; showSettingsLink?: boolean } = {},
  ) => {
    noticeEl.replaceChildren();
    const msgSpan = doc.createElement("span");
    msgSpan.textContent = text;
    noticeEl.appendChild(msgSpan);

    if (options.showSettingsLink) {
      const openBtn = doc.createElement("button");
      openBtn.type = "button";
      openBtn.className = "mml-notice-link";
      openBtn.textContent = "打开设置";
      openBtn.addEventListener("click", () => controller.openPreferences());
      noticeEl.appendChild(openBtn);
    }

    noticeEl.className = options.isError ? "mml-notice mml-notice-error" : "mml-notice";
    noticeEl.hidden = false;
  };

  const hideNotice = () => {
    noticeEl.hidden = true;
  };

  const preferredAccent = settings.accent;
  const accentLabel = preferredAccent === "uk" ? "UK" : "US";
  const phoneticText =
    preferredAccent === "uk"
      ? (result.phonetic?.uk ?? result.phonetic?.us)
      : (result.phonetic?.us ?? result.phonetic?.uk);

  const phoneticsRow = doc.createElement("div");
  phoneticsRow.className = "mml-phonetics";
  const audioBtn = doc.createElement("button");
  audioBtn.type = "button";
  audioBtn.tabIndex = -1;
  audioBtn.className = "mml-phonetic-btn";
  audioBtn.appendChild(createSpeakerSvg(doc));
  audioBtn.appendChild(
    doc.createTextNode(phoneticText ? `${accentLabel} /${phoneticText}/` : accentLabel),
  );
  audioBtn.addEventListener("click", async () => {
    hideNotice();
    try {
      await controller.playAudio(result.word, preferredAccent, doc);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      showNotice(`读音播放失败：${msg}`, { isError: true });
    }
  });
  phoneticsRow.appendChild(audioBtn);
  wordBlock.appendChild(phoneticsRow);

  const refreshStarIcon = () => {
    const state = controller.getStarState(currentWord);
    starBtn.replaceChildren(createStarSvg(doc, state.isStarred));
    starBtn.setAttribute(
      "aria-label",
      state.isStarred ? "已收藏（点击管理词本）" : "收藏到默认词本",
    );
  };

  const toggleWordbookFromMenu = async (
    bookId: string,
    targetChecked: boolean,
    onRevert: () => void,
    setBusy: (busy: boolean) => void,
  ) => {
    setBusy(true);
    hideNotice();
    try {
      if (targetChecked) {
        const check = await controller.checkWordAvailable(currentWord);
        if (!check.available) {
          onRevert();
          showNotice(check.reason ?? "词库未收录该词");
          return;
        }
        if (check.spelling) {
          currentWord = check.spelling;
        }
      }
      await controller.toggleBook(currentWord, bookId, targetChecked);
      refreshStarIcon();
    } catch (error) {
      onRevert();
      const msg = error instanceof Error ? error.message : String(error);
      showNotice(`更新词本失败：${msg}`, { isError: true });
    } finally {
      setBusy(false);
    }
  };

  const openBookMenu = (clickEvent: MouseEvent) => {
    const state = controller.getStarState(currentWord);
    if (state.wordbooks.length === 0) {
      showNotice("暂无云词本，请先在设置中同步或新建词本", { showSettingsLink: true });
      return;
    }

    const membership = new Set(state.bookIds);
    const mainWin = typeof Zotero !== "undefined" ? Zotero.getMainWindow?.() : null;
    const mainDoc = mainWin?.document;
    const popupSet = mainDoc?.getElementById("mainPopupSet") ?? mainDoc?.documentElement;
    if (!mainDoc || !popupSet) {
      showNotice("无法打开原生词本选择弹窗", { isError: true });
      return;
    }

    mainDoc.getElementById(WORDBOOK_MENUPOPUP_ID)?.remove();
    const panel = mainDoc.createElementNS(XUL_NS, "panel") as HTMLElement & {
      openPopupAtScreen?: (x: number, y: number, isContextMenu: boolean) => void;
    };
    panel.id = WORDBOOK_MENUPOPUP_ID;

    const vbox = mainDoc.createElementNS(XUL_NS, "vbox") as HTMLElement;
    vbox.style.cssText =
      "max-height: 240px; overflow-y: auto; gap: 4px; min-width: 160px; padding: 4px 6px;";

    for (const book of state.wordbooks) {
      const checkbox = mainDoc.createElementNS(XUL_NS, "checkbox") as HTMLElement & {
        checked?: boolean;
        disabled?: boolean;
      };
      checkbox.setAttribute(
        "label",
        book.id === state.defaultWordbookId ? `${book.title}（默认）` : book.title,
      );
      if (membership.has(book.id)) {
        checkbox.setAttribute("checked", "true");
      }

      checkbox.addEventListener("command", () => {
        const targetChecked =
          typeof checkbox.checked === "boolean"
            ? checkbox.checked
            : checkbox.getAttribute("checked") === "true";
        void toggleWordbookFromMenu(
          book.id,
          targetChecked,
          () => {
            checkbox.checked = !targetChecked;
            if (targetChecked) {
              checkbox.removeAttribute("checked");
            } else {
              checkbox.setAttribute("checked", "true");
            }
          },
          (busy) => {
            checkbox.disabled = busy;
            if (busy) {
              checkbox.setAttribute("disabled", "true");
            } else {
              checkbox.removeAttribute("disabled");
            }
          },
        );
      });

      vbox.appendChild(checkbox);
    }

    panel.appendChild(vbox);
    panel.addEventListener("popuphidden", () => {
      lastMenuClosedAt = Date.now();
      panel.remove();
    });

    popupSet.appendChild(panel);
    if (typeof panel.openPopupAtScreen === "function") {
      const x = clickEvent.screenX || (mainWin?.screenX ?? 0) + 120;
      const y = (clickEvent.screenY || (mainWin?.screenY ?? 0) + 120) + 8;
      panel.openPopupAtScreen(x, y, false);
      return;
    }
    panel.remove();
  };

  refreshStarIcon();

  starBtn.addEventListener("click", async (ev) => {
    hideNotice();
    if (Date.now() - lastMenuClosedAt < 150) {
      return;
    }

    const state = controller.getStarState(currentWord);

    if (!state.hasToken) {
      showNotice(`请先配置${state.providerName}开放 API Token`, { showSettingsLink: true });
      return;
    }

    if (state.isStarred) {
      openBookMenu(ev);
      return;
    }

    if (!state.defaultWordbookId) {
      if (state.wordbooks.length === 0) {
        showNotice("请先在设置中同步并选择默认词本", { showSettingsLink: true });
        return;
      }
      starBtn.disabled = true;
      try {
        const check = await controller.checkWordAvailable(currentWord);
        if (!check.available) {
          showNotice(check.reason ?? "词库未收录该词");
          return;
        }
        if (check.spelling) {
          currentWord = check.spelling;
        }
        openBookMenu(ev);
        showNotice("未设默认词本，请直接勾选", { showSettingsLink: true });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        showNotice(`校验词库失败：${msg}`, { isError: true });
      } finally {
        starBtn.disabled = false;
      }
      return;
    }

    starBtn.disabled = true;
    try {
      const res = await controller.starDefault(currentWord);
      if (res.status === "not_indexed") {
        showNotice(res.reason ?? "词库未收录该词");
      } else {
        currentWord = res.word;
      }
      refreshStarIcon();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      showNotice(`收藏失败：${msg}`, { isError: true });
    } finally {
      starBtn.disabled = false;
    }
  });

  if (result.examTypes.length > 0) {
    const examRow = doc.createElement("div");
    examRow.className = "mml-exam-row";
    for (const tag of result.examTypes) {
      const pill = doc.createElement("span");
      pill.className = "mml-exam-tag";
      pill.textContent = tag;
      examRow.appendChild(pill);
    }
    card.appendChild(examRow);
  }

  if (result.basicMeanings.length > 0) {
    const section = doc.createElement("div");
    section.className = "mml-section";

    for (const item of result.basicMeanings) {
      const row = doc.createElement("div");
      row.className = "mml-meaning-row";
      if (item.pos) {
        const pos = doc.createElement("span");
        pos.className = "mml-pos";
        pos.textContent = item.pos;
        row.appendChild(pos);
      }
      row.appendChild(doc.createTextNode(item.meaning));
      section.appendChild(row);
    }
    card.appendChild(section);
  }

  if (result.aiDefinition) {
    const blocks = parseAiDefinitionBlocks(result.aiDefinition.rawContent);
    if (blocks.length > 0) {
      const section = doc.createElement("div");
      section.className = "mml-section";

      const secTitle = doc.createElement("div");
      secTitle.className = "mml-section-title";
      secTitle.textContent = "AI 释义";
      section.appendChild(secTitle);

      const aiBody = doc.createElement("div");
      aiBody.className = "mml-ai-body mml-ai-collapsed";
      renderAiBlocks(doc, aiBody, blocks);
      section.appendChild(aiBody);

      const toggleBtn = doc.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "mml-toggle-btn";
      toggleBtn.textContent = "展开释义 ⌄";

      let expanded = false;
      toggleBtn.addEventListener("click", () => {
        expanded = !expanded;
        if (expanded) {
          aiBody.classList.remove("mml-ai-collapsed");
          toggleBtn.textContent = "收起释义 ⌃";
        } else {
          aiBody.classList.add("mml-ai-collapsed");
          toggleBtn.textContent = "展开释义 ⌄";
        }
      });

      section.appendChild(toggleBtn);
      card.appendChild(section);

      const raf = doc.defaultView?.requestAnimationFrame ?? ((cb: () => void) => setTimeout(cb, 0));
      raf(() => {
        if (!aiBody.isConnected) return;
        if (aiBody.scrollHeight <= aiBody.clientHeight + 4) {
          aiBody.classList.remove("mml-ai-collapsed");
          toggleBtn.hidden = true;
        }
      });
    }
  }

  if (result.specialDomains.length > 0) {
    const section = doc.createElement("div");
    section.className = "mml-section";

    const secTitle = doc.createElement("div");
    secTitle.className = "mml-section-title";
    secTitle.textContent = "专业释义";
    section.appendChild(secTitle);

    let visibleDomains: SpecialDomainMeaning[];
    let hiddenDomains: SpecialDomainMeaning[];

    if (settings.preferredDomains.length > 0) {
      const split = splitSpecialDomains(result.specialDomains, settings.preferredDomains);
      visibleDomains = split.preferred;
      hiddenDomains = split.others;
    } else {
      visibleDomains = result.specialDomains.slice(0, 3);
      hiddenDomains = result.specialDomains.slice(3);
    }

    if (visibleDomains.length > 0) {
      renderDomainList(doc, section, visibleDomains);
    } else {
      const hint = doc.createElement("div");
      hint.className = "mml-muted";
      hint.textContent = "常用领域暂无该词条释义";
      section.appendChild(hint);
    }

    if (hiddenDomains.length > 0) {
      const details = doc.createElement("details");
      details.className = "al-details";

      const summary = doc.createElement("summary");
      summary.className = "al-summary";
      summary.textContent = `其他专业释义 (${hiddenDomains.length})`;
      details.appendChild(summary);

      const body = doc.createElement("div");
      body.className = "al-details-body";
      renderDomainList(doc, body, hiddenDomains);
      details.appendChild(body);

      section.appendChild(details);
    }

    card.appendChild(section);
  }

  if (result.bilingualExamples.length > 0) {
    const section = doc.createElement("div");
    section.className = "mml-section";

    const secTitle = doc.createElement("div");
    secTitle.className = "mml-section-title";
    secTitle.textContent = "双语例句";
    section.appendChild(secTitle);

    for (const [idx, ex] of result.bilingualExamples.entries()) {
      const item = doc.createElement("div");
      item.className = "mml-example-item";

      const enEl = doc.createElement("div");
      enEl.className = "mml-example-en";
      enEl.textContent = `${idx + 1}. ${ex.en}`;

      const zhEl = doc.createElement("div");
      zhEl.className = "mml-example-zh";
      zhEl.textContent = ex.zh;

      item.appendChild(enEl);
      item.appendChild(zhEl);
      section.appendChild(item);
    }

    card.appendChild(section);
  }
}

export function createSelectionPopupHandler(
  controller: AcademicLookupController,
): (event: ZoteroReaderEvent) => void {
  return (event: ZoteroReaderEvent) => {
    try {
      const { doc, params, append } = event;
      if (!doc || typeof append !== "function") return;

      const rawText = params?.annotation?.text;
      if (typeof rawText !== "string") return;

      const normalized = normalizePdfSelection(rawText);
      if (!normalized) return;

      const settings = controller.getSettings();
      if (settings.triggerMode === "auto") {
        if (!isAutoLookupCandidate(normalized)) {
          return;
        }
      } else if (normalized.length > 64 || /[\u4e00-\u9fff]/.test(normalized)) {
        return;
      }

      ensureStylesInjected(doc);

      const root = doc.createElement("div");
      root.className = "mml-popup-root";
      append(root);

      const startLookup = () => {
        widenNativePopupContainer(doc, root);
        root.replaceChildren();
        const loadingCard = doc.createElement("div");
        loadingCard.className = "mml-card";
        const loadingText = doc.createElement("div");
        loadingText.className = "mml-muted";
        loadingText.textContent = `正在查询「${normalized}」...`;
        loadingCard.appendChild(loadingText);
        root.appendChild(loadingCard);

        controller
          .lookup(normalized)
          .then((result) => {
            if (!root.isConnected) return;
            renderLookupCard(doc, root, controller, result);
          })
          .catch((error: unknown) => {
            if (!root.isConnected) return;
            root.replaceChildren();
            const errCard = doc.createElement("div");
            errCard.className = "mml-card";
            const errBox = doc.createElement("div");
            errBox.className = "mml-notice mml-notice-error";
            const msg = error instanceof Error ? error.message : String(error);
            errBox.textContent = `查词失败：${msg}`;
            errCard.appendChild(errBox);
            root.appendChild(errCard);
          });
      };

      if (settings.triggerMode === "manual") {
        const triggerBtn = doc.createElement("button");
        triggerBtn.type = "button";
        triggerBtn.className = "mml-trigger-btn";
        triggerBtn.textContent = "查词";
        triggerBtn.addEventListener("mousedown", stopPopupDismiss);
        triggerBtn.addEventListener("mouseup", stopPopupDismiss);
        triggerBtn.addEventListener("click", (ev) => {
          stopPopupDismiss(ev);
          startLookup();
        });
        root.appendChild(triggerBtn);
      } else {
        startLookup();
      }
    } catch (error) {
      try {
        const msg = error instanceof Error ? error.message : String(error);
        Zotero.debug(`[AcademicLookup] renderTextSelectionPopup error: ${msg}`);
      } catch {
        // ignore
      }
    }
  };
}
