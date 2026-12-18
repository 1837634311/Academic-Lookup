import { type WordbookStatus, YOUDAO_ACADEMIC_DOMAINS } from "../../src/index.ts";
import type { AcademicLookupController } from "./controller.ts";
import "./zotero-globals.d.ts";

const XUL_NS = "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul";
const EUDIC_TOKEN_APPLY_URL = "https://my.eudic.net/OpenAPI/Authorization";

interface XulControlElement extends HTMLElement {
  disabled: boolean;
  value: string;
  checked?: boolean;
  selectedItem?: Element | null;
}

function setStatus(
  el: Element | null,
  text: string,
  kind: "ok" | "err" | "neutral" = "neutral",
): void {
  if (!el) return;
  el.textContent = text;
  if (kind === "ok") {
    el.className = "al-status al-status-ok";
  } else if (kind === "err") {
    el.className = "al-status al-status-err";
  } else {
    el.className = "al-status";
  }
}

export function bindPreferencesPane(
  doc: Document,
  controller: AcademicLookupController,
): void {
  const root = doc.getElementById("academic-lookup-prefs") as HTMLElement | null;
  if (!root || root.getAttribute("data-al-initialized") === "1") {
    return;
  }
  root.setAttribute("data-al-initialized", "1");

  const providerSelect = doc.getElementById(
    "mml-provider-select",
  ) as XulControlElement | null;
  const applyTokenBtn = doc.getElementById(
    "mml-apply-token-btn",
  ) as XulControlElement | null;
  const providerHint = doc.getElementById("mml-provider-hint");
  const tokenInput = doc.getElementById("mml-token-input") as HTMLInputElement | null;
  const connectBtn = doc.getElementById("mml-connect-btn") as XulControlElement | null;
  const connectStatus = doc.getElementById("mml-connect-status");

  const defaultBookMenu = doc.getElementById(
    "mml-default-book-select",
  ) as XulControlElement | null;
  const defaultBookPopup = doc.getElementById("mml-default-book-popup");
  const refreshBooksBtn = doc.getElementById(
    "mml-refresh-books-btn",
  ) as XulControlElement | null;

  const newBookTitle = doc.getElementById("mml-new-book-title") as HTMLInputElement | null;
  const newBookBriefRow = doc.getElementById("mml-new-book-brief-row") as HTMLElement | null;
  const newBookBrief = doc.getElementById("mml-new-book-brief") as HTMLInputElement | null;
  const newBookStatus = doc.getElementById(
    "mml-new-book-status",
  ) as XulControlElement | null;
  const createBookBtn = doc.getElementById("mml-create-book-btn") as XulControlElement | null;
  const createBookStatus = doc.getElementById("mml-create-book-status");

  const triggerGroup = doc.getElementById(
    "mml-trigger-radiogroup",
  ) as XulControlElement | null;
  const accentGroup = doc.getElementById(
    "mml-accent-radiogroup",
  ) as XulControlElement | null;

  const domainFilter = doc.getElementById("mml-domain-filter") as HTMLInputElement | null;
  const domainClearBtn = doc.getElementById(
    "mml-domain-clear-btn",
  ) as XulControlElement | null;
  const domainsGrid = doc.getElementById("mml-domains-grid");
  const domainsCount = doc.getElementById("mml-domains-count");

  const renderWordbookOptions = () => {
    if (!defaultBookMenu || !defaultBookPopup) return;
    const settings = controller.getSettings();
    const activeDefaultId = controller.getActiveDefaultWordbookId(settings);
    const books = controller.getOrderedWordbooks();

    defaultBookPopup.replaceChildren();
    const emptyItem = doc.createElementNS(XUL_NS, "menuitem");
    emptyItem.setAttribute(
      "label",
      books.length > 0 ? "（请选择默认词本）" : "（暂无词本，请先连接并刷新）",
    );
    emptyItem.setAttribute("value", "");
    defaultBookPopup.appendChild(emptyItem);

    let selectedItem: Element = emptyItem;
    for (const book of books) {
      const item = doc.createElementNS(XUL_NS, "menuitem");
      item.setAttribute("label", book.title);
      item.setAttribute("value", book.id);
      defaultBookPopup.appendChild(item);
      if (book.id === activeDefaultId) {
        selectedItem = item;
      }
    }

    const targetValue = books.some((b) => b.id === activeDefaultId) ? activeDefaultId : "";
    defaultBookMenu.value = targetValue;
    defaultBookMenu.selectedItem = selectedItem;
  };

  const renderProviderFields = () => {
    const settings = controller.getSettings();
    const isEudic = settings.wordbookProvider === "eudic";
    if (providerSelect) {
      providerSelect.value = settings.wordbookProvider;
    }
    if (applyTokenBtn) {
      if (isEudic) {
        applyTokenBtn.disabled = false;
        applyTokenBtn.removeAttribute("disabled");
        applyTokenBtn.setAttribute("tooltiptext", "打开欧路词典网页版申请 API Token");
      } else {
        applyTokenBtn.disabled = true;
        applyTokenBtn.setAttribute("disabled", "true");
        applyTokenBtn.setAttribute("tooltiptext", "墨墨背单词需在手机 App 内申请 Token");
      }
    }
    if (providerHint) {
      providerHint.textContent = isEudic
        ? "点击右侧「申请」，登录后复制授权信息。"
        : "打开墨墨背单词 App →「我的」→「更多设置」→「实验功能」→「开放 API」复制专属 Token。";
    }
    if (tokenInput) {
      tokenInput.value = controller.getActiveToken(settings);
      tokenInput.placeholder = isEudic
        ? "粘贴你的欧路词典 API Token"
        : "粘贴你的墨墨 API Token";
    }
    if (newBookStatus) {
      newBookStatus.hidden = isEudic;
    }
    if (newBookBriefRow) {
      newBookBriefRow.hidden = isEudic;
    }
    if (newBookBrief) {
      newBookBrief.hidden = isEudic;
    }
  };

  const renderDomains = (filterText = "") => {
    if (!domainsGrid) return;
    const settings = controller.getSettings();
    const selectedSet = new Set(settings.preferredDomains);

    domainsCount?.setAttribute("value", `已选 ${selectedSet.size} 个`);

    const query = filterText.trim().toLowerCase();
    const filtered = query
      ? YOUDAO_ACADEMIC_DOMAINS.filter((d) => d.toLowerCase().includes(query))
      : YOUDAO_ACADEMIC_DOMAINS;

    domainsGrid.replaceChildren();
    for (const major of filtered) {
      const checkbox = doc.createElementNS(XUL_NS, "checkbox") as XulControlElement;
      checkbox.setAttribute("label", major);
      checkbox.checked = selectedSet.has(major);
      if (selectedSet.has(major)) {
        checkbox.setAttribute("checked", "true");
      }

      checkbox.addEventListener("command", () => {
        const isChecked = Boolean(checkbox.checked);
        const current = new Set(controller.getSettings().preferredDomains);
        if (isChecked) {
          current.add(major);
        } else {
          current.delete(major);
        }
        const nextList = YOUDAO_ACADEMIC_DOMAINS.filter((d) => current.has(d));
        controller.saveSettings({ preferredDomains: nextList });
        domainsCount?.setAttribute("value", `已选 ${nextList.length} 个`);
      });

      domainsGrid.appendChild(checkbox);
    }
  };

  const settings = controller.getSettings();
  if (triggerGroup) {
    triggerGroup.value = settings.triggerMode;
  }
  if (accentGroup) {
    accentGroup.value = settings.accent;
  }

  renderProviderFields();
  renderWordbookOptions();
  renderDomains();

  providerSelect?.addEventListener("command", () => {
    const nextProvider = providerSelect.value === "eudic" ? "eudic" : "maimemo";
    controller.saveSettings({ wordbookProvider: nextProvider });
    renderProviderFields();
    renderWordbookOptions();
    setStatus(connectStatus, "");
    setStatus(createBookStatus, "");
  });

  applyTokenBtn?.addEventListener("command", () => {
    if (controller.getSettings().wordbookProvider !== "eudic") return;
    Zotero.launchURL?.(EUDIC_TOKEN_APPLY_URL);
  });

  connectBtn?.addEventListener("command", async () => {
    if (!tokenInput || !connectBtn) return;
    connectBtn.disabled = true;
    setStatus(connectStatus, "正在测试连接并同步云词本...");
    try {
      const activeProvider = controller.getSettings().wordbookProvider;
      if (activeProvider === "eudic") {
        controller.saveSettings({ eudicToken: tokenInput.value });
      } else {
        controller.saveSettings({ token: tokenInput.value });
      }
      const res = await controller.testConnectionAndSync();
      renderWordbookOptions();
      setStatus(connectStatus, res.message, res.ok ? "ok" : "err");
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setStatus(connectStatus, `连接异常：${msg}`, "err");
    } finally {
      connectBtn.disabled = false;
    }
  });

  refreshBooksBtn?.addEventListener("command", async () => {
    if (!refreshBooksBtn) return;
    refreshBooksBtn.disabled = true;
    setStatus(connectStatus, "正在刷新云词本列表...");
    try {
      const books = await controller.syncWordbooks();
      renderWordbookOptions();
      setStatus(connectStatus, `已刷新，共 ${books.length} 个云词本`, "ok");
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setStatus(connectStatus, `刷新失败：${msg}`, "err");
    } finally {
      refreshBooksBtn.disabled = false;
    }
  });

  defaultBookMenu?.addEventListener("command", () => {
    const nextId = defaultBookMenu.value ?? "";
    if (controller.getSettings().wordbookProvider === "eudic") {
      controller.saveSettings({ eudicDefaultWordbookId: nextId });
    } else {
      controller.saveSettings({ defaultWordbookId: nextId });
    }
  });

  createBookBtn?.addEventListener("command", async () => {
    const title = newBookTitle?.value.trim() ?? "";
    if (!title) {
      setStatus(createBookStatus, "请输入新词本名称", "err");
      return;
    }
    if (!createBookBtn) return;
    createBookBtn.disabled = true;
    setStatus(createBookStatus, "正在创建云词本...");
    try {
      const status = (newBookStatus?.value === "PUBLISHED"
        ? "PUBLISHED"
        : "UNPUBLISHED") as WordbookStatus;
      const created = await controller.createWordbook(
        {
          title,
          brief: newBookBrief?.value.trim() ?? "",
          status,
        },
        true,
      );
      if (newBookTitle) newBookTitle.value = "";
      if (newBookBrief) newBookBrief.value = "";
      renderWordbookOptions();
      setStatus(createBookStatus, `已创建「${created.title}」并设为默认词本`, "ok");
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setStatus(createBookStatus, `创建失败：${msg}`, "err");
    } finally {
      createBookBtn.disabled = false;
    }
  });

  triggerGroup?.addEventListener("command", () => {
    const mode = triggerGroup.value === "manual" ? "manual" : "auto";
    controller.saveSettings({ triggerMode: mode });
  });

  accentGroup?.addEventListener("command", () => {
    const accent = accentGroup.value === "uk" ? "uk" : "us";
    controller.saveSettings({ accent });
  });

  domainFilter?.addEventListener("input", () => {
    renderDomains(domainFilter.value);
  });

  domainClearBtn?.addEventListener("command", () => {
    controller.saveSettings({ preferredDomains: [] });
    renderDomains(domainFilter?.value ?? "");
  });
}

function tryAutoBindCurrentDocument(): void {
  const controller =
    typeof Zotero !== "undefined"
      ? (Zotero.AcademicLookup as AcademicLookupController | undefined)
      : undefined;
  if (!controller || typeof document === "undefined") return;
  bindPreferencesPane(document, controller);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", tryAutoBindCurrentDocument, { once: true });
  } else {
    tryAutoBindCurrentDocument();
  }
}
