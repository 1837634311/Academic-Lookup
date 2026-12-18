import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

const ZOTERO_DIR = path.resolve(import.meta.dir, "..", "adapters", "zotero");

describe("Zotero manifest, prefs.js, and native XUL preferences fragment", () => {
  test("manifest.json has expected metadata and Zotero 7-10 range", () => {
    const manifest = JSON.parse(readFileSync(path.join(ZOTERO_DIR, "manifest.json"), "utf8"));
    expect(manifest.name).toBe("学术查词");
    expect(manifest.author).toBe("Semibyte");
    expect(manifest.description).toBe(
      "在 Zotero 中划词查询有道释义与例句，并一键收藏生词至云词本。",
    );
    expect(manifest.applications.zotero.id).toBe("academic-lookup@zotero.local");
    expect(manifest.applications.zotero.strict_min_version).toBe("7.0");
    expect(manifest.applications.zotero.strict_max_version).toBe("10.0.*");
  });

  test("prefs.js declares all extensions.academicLookup defaults", () => {
    const prefsJs = readFileSync(path.join(ZOTERO_DIR, "prefs.js"), "utf8");
    expect(prefsJs).toContain('pref("extensions.academicLookup.token", "");');
    expect(prefsJs).toContain('pref("extensions.academicLookup.defaultWordbookId", "");');
    expect(prefsJs).toContain('pref("extensions.academicLookup.triggerMode", "auto");');
    expect(prefsJs).toContain('pref("extensions.academicLookup.accent", "us");');
    expect(prefsJs).toContain('pref("extensions.academicLookup.preferredDomains", "[]");');
    expect(prefsJs).toContain('pref("extensions.academicLookup.cachedSnapshot", "");');
  });

  test("preferences.xhtml is a valid native XUL fragment without XML declaration", () => {
    const xhtml = readFileSync(path.join(ZOTERO_DIR, "preferences.xhtml"), "utf8");
    expect(xhtml.trimStart().startsWith("<?xml")).toBe(false);
    expect(xhtml).toContain('id="academic-lookup-prefs"');
    expect(xhtml).toContain("Zotero.AcademicLookup");
    expect(xhtml).toContain("<groupbox>");
    expect(xhtml).toContain("<menulist");
    expect(xhtml).toContain('preference="extensions.academicLookup.triggerMode"');
    expect(xhtml).toContain('id="mml-accent-radiogroup"');
    expect(xhtml).toContain('preference="extensions.academicLookup.accent"');
    expect(xhtml).toContain("<button");
    expect(xhtml).toContain('id="mml-apply-token-btn"');
    expect(xhtml).toContain('label="申请"');
    expect(xhtml).not.toContain("mml-token-toggle");
    expect(xhtml.indexOf("mml-create-book-btn")).toBeGreaterThan(
      xhtml.indexOf("mml-new-book-title"),
    );
    expect(xhtml.indexOf("mml-create-book-btn")).toBeLessThan(
      xhtml.indexOf("mml-new-book-brief-row"),
    );
  });

  test("popup-card uses native components, relative typography, copy support, and clean labels", () => {
    const popupSrc = readFileSync(path.join(ZOTERO_DIR, "popup-card.ts"), "utf8");
    expect(popupSrc).not.toMatch(/font-size:\s*\d+(?:\.\d+)?px/i);
    expect(popupSrc).toContain("font: inherit;");
    expect(popupSrc).toContain('createElementNS(XUL_NS, "panel")');
    expect(popupSrc).not.toContain("panel.style.cssText");
    expect(popupSrc).toContain('createElementNS(XUL_NS, "checkbox")');
    expect(popupSrc).toContain("openPopupAtScreen");
    expect(popupSrc).not.toContain("closemenu");
    expect(popupSrc).not.toContain("al-popover-fallback");
    expect(popupSrc).toContain('createElement("details")');
    expect(popupSrc).toContain('createElement("summary")');
    expect(popupSrc).toContain('createElement("ul")');
    expect(popupSrc).toContain('createElement("li")');
    expect(popupSrc).toContain('"copy"');
    expect(popupSrc).toContain(".mml-notice[hidden]");
    expect(popupSrc).toContain("display: none !important;");
    expect(popupSrc).not.toContain("选择收藏词本");
    expect(popupSrc).not.toContain('"基础释义"');
    expect(popupSrc).not.toContain("论文样本");
    expect(popupSrc).toContain('"专业释义"');
  });
});
