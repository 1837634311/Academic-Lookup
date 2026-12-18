import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dir, "..");
const DIST_DIR = path.join(ROOT, "dist");
const ZOTERO_DIST = path.join(DIST_DIR, "zotero");
const XPI_PATH = path.join(DIST_DIR, "academic-lookup-zotero.xpi");

const REQUIRED_ENTRIES = [
  "bootstrap.js",
  "manifest.json",
  "prefs.js",
  "content/preferences.xhtml",
  "content/preferences.js",
  "content/preferences.css",
  "content/icons/icon.svg",
] as const;

const REQUIRED_LIFECYCLE_FNS = ["install", "startup", "shutdown", "uninstall"] as const;

function fail(message: string): never {
  console.error(`[verify:zotero] ERROR: ${message}`);
  process.exit(1);
}

function readZipEntries(xpiPath: string): string[] {
  const buf = readFileSync(xpiPath);
  if (buf.length < 22) {
    fail(`XPI file is too small (${buf.length} bytes)`);
  }

  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 22 - 65535);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    fail("Could not find ZIP End of Central Directory record");
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralSize = buf.readUInt32LE(eocdOffset + 12);
  const centralOffset = buf.readUInt32LE(eocdOffset + 16);
  const centralEnd = centralOffset + centralSize;

  if (centralEnd > eocdOffset) {
    fail("Invalid ZIP central directory bounds");
  }

  const entries: string[] = [];
  let cursor = centralOffset;
  for (let index = 0; index < totalEntries; index++) {
    if (cursor + 46 > centralEnd || buf.readUInt32LE(cursor) !== 0x02014b50) {
      fail(`Corrupt ZIP central directory header at index ${index}`);
    }
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > centralEnd) {
      fail(`ZIP entry name exceeds central directory bounds at index ${index}`);
    }
    entries.push(buf.subarray(nameStart, nameEnd).toString("utf8"));
    cursor = nameEnd + extraLen + commentLen;
  }

  return entries;
}

function main(): void {
  if (!existsSync(XPI_PATH)) {
    fail(`Missing XPI output: ${XPI_PATH}`);
  }
  const size = statSync(XPI_PATH).size;
  if (size <= 0) {
    fail(`XPI output is empty: ${XPI_PATH}`);
  }

  const entries = readZipEntries(XPI_PATH);
  const backslashEntries = entries.filter((entry) => entry.includes("\\"));
  if (backslashEntries.length > 0) {
    fail(`ZIP entries must use forward slashes only, found: ${backslashEntries.join(", ")}`);
  }

  const entrySet = new Set(entries);
  const missingEntries = REQUIRED_ENTRIES.filter((req) => !entrySet.has(req));
  if (missingEntries.length > 0) {
    fail(`Missing required XPI entries: ${missingEntries.join(", ")}`);
  }

  const manifestPath = path.join(ZOTERO_DIST, "manifest.json");
  if (!existsSync(manifestPath)) {
    fail(`Missing built manifest.json: ${manifestPath}`);
  }
  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  } catch (error) {
    fail(`Invalid JSON in manifest.json: ${String(error)}`);
  }

  if (manifest.manifest_version !== 2) {
    fail(`Expected manifest_version === 2, got ${String(manifest.manifest_version)}`);
  }
  const zoteroApp = (manifest.applications as Record<string, unknown> | undefined)?.zotero as
    | Record<string, unknown>
    | undefined;
  if (!zoteroApp) {
    fail("manifest.json missing applications.zotero");
  }
  for (const field of ["id", "update_url", "strict_min_version", "strict_max_version"] as const) {
    if (typeof zoteroApp[field] !== "string" || !zoteroApp[field].trim()) {
      fail(`manifest.json applications.zotero.${field} must be a non-empty string`);
    }
  }

  const xhtmlPath = path.join(ZOTERO_DIST, "content", "preferences.xhtml");
  if (!existsSync(xhtmlPath)) {
    fail(`Missing built preferences.xhtml: ${xhtmlPath}`);
  }
  const xhtml = readFileSync(xhtmlPath, "utf8");
  if (/^\s*<\?xml\b/i.test(xhtml) || /<!DOCTYPE\b/i.test(xhtml)) {
    fail("preferences.xhtml must not contain <?xml ...?> or <!DOCTYPE ...> declarations");
  }

  const bootstrapPath = path.join(ZOTERO_DIST, "bootstrap.js");
  if (!existsSync(bootstrapPath)) {
    fail(`Missing built bootstrap.js: ${bootstrapPath}`);
  }
  const bootstrap = readFileSync(bootstrapPath, "utf8");
  for (const fn of REQUIRED_LIFECYCLE_FNS) {
    const pattern = new RegExp(`^function\\s+${fn}\\s*\\(`, "m");
    if (!pattern.test(bootstrap)) {
      fail(`bootstrap.js missing top-level declaration: function ${fn}(...)`);
    }
  }

  console.log(
    `[verify:zotero] OK: ${entries.length} forward-slash entries (${size} bytes), manifest, XUL fragment, and bootstrap lifecycle verified.`,
  );
}

main();
