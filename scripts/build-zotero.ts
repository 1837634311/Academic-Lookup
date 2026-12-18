import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";

const ROOT = path.resolve(import.meta.dir, "..");
const ZOTERO_SRC = path.join(ROOT, "adapters", "zotero");
const DIST_ROOT = path.join(ROOT, "dist");
const ZOTERO_DIST = path.join(DIST_ROOT, "zotero");
const ZOTERO_CONTENT = path.join(ZOTERO_DIST, "content");
const XPI_OUTPUT = path.join(DIST_ROOT, "academic-lookup-zotero.xpi");
const LEGACY_XPI_OUTPUT = path.join(DIST_ROOT, "maimemo-lookup-zotero.xpi");

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(dir: string, baseDir = dir): Array<{ entryName: string; absPath: string }> {
  const entries: Array<{ entryName: string; absPath: string }> = [];
  const items = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const item of items) {
    const absPath = path.join(dir, item.name);
    if (item.isDirectory()) {
      entries.push(...collectFiles(absPath, baseDir));
    } else if (item.isFile()) {
      const entryName = path.relative(baseDir, absPath).split(path.sep).join("/");
      entries.push({ entryName, absPath });
    }
  }
  return entries;
}

/**
 * 使用正斜杠路径生成标准 ZIP (.xpi)，避免 Windows Compress-Archive 反斜杠导致 Zotero 安装失败。
 */
export function buildZipArchive(sourceDir: string): Buffer {
  const files = collectFiles(sourceDir);
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const { entryName, absPath } of files) {
    const raw = readFileSync(absPath);
    const compressed = deflateRawSync(raw);
    const useStore = compressed.length >= raw.length;
    const payload = useStore ? raw : compressed;
    const method = useStore ? 0 : 8;
    const nameBytes = Buffer.from(entryName, "utf8");
    const checksum = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBytes, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBytes);
    offset += localHeader.length + nameBytes.length + payload.length;
  }

  const centralBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuffer, eocd]);
}

async function main(): Promise<void> {
  rmSync(ZOTERO_DIST, { recursive: true, force: true });
  mkdirSync(path.join(ZOTERO_CONTENT, "icons"), { recursive: true });

  const bootstrapBuild = await Bun.build({
    entrypoints: [path.join(ZOTERO_SRC, "bootstrap.ts")],
    format: "iife",
    target: "browser",
    minify: false,
  });
  if (!bootstrapBuild.success) {
    console.error(bootstrapBuild.logs);
    process.exit(1);
  }
  const bootstrapCode = await bootstrapBuild.outputs[0]!.text();
  const bootstrapFooter = `
function install(data, reason) {
  return globalThis.__AcademicLookupBootstrap.install(data, reason);
}
function startup(data, reason) {
  return globalThis.__AcademicLookupBootstrap.startup(data, reason);
}
function shutdown(data, reason) {
  return globalThis.__AcademicLookupBootstrap.shutdown(data, reason);
}
function uninstall(data, reason) {
  return globalThis.__AcademicLookupBootstrap.uninstall(data, reason);
}
`;
  writeFileSync(path.join(ZOTERO_DIST, "bootstrap.js"), `${bootstrapCode}\n${bootstrapFooter}`, "utf8");

  const prefsBuild = await Bun.build({
    entrypoints: [path.join(ZOTERO_SRC, "preferences.ts")],
    format: "iife",
    target: "browser",
    minify: false,
  });
  if (!prefsBuild.success) {
    console.error(prefsBuild.logs);
    process.exit(1);
  }
  const prefsCode = await prefsBuild.outputs[0]!.text();
  writeFileSync(path.join(ZOTERO_CONTENT, "preferences.js"), prefsCode, "utf8");

  cpSync(path.join(ZOTERO_SRC, "manifest.json"), path.join(ZOTERO_DIST, "manifest.json"));
  cpSync(path.join(ZOTERO_SRC, "prefs.js"), path.join(ZOTERO_DIST, "prefs.js"));
  cpSync(
    path.join(ZOTERO_SRC, "preferences.xhtml"),
    path.join(ZOTERO_CONTENT, "preferences.xhtml"),
  );
  cpSync(path.join(ZOTERO_SRC, "preferences.css"), path.join(ZOTERO_CONTENT, "preferences.css"));
  cpSync(
    path.join(ZOTERO_SRC, "icons", "icon.svg"),
    path.join(ZOTERO_CONTENT, "icons", "icon.svg"),
  );

  rmSync(LEGACY_XPI_OUTPUT, { force: true });
  const xpiBuffer = buildZipArchive(ZOTERO_DIST);
  writeFileSync(XPI_OUTPUT, xpiBuffer);
  console.log(`Built Zotero plugin: ${XPI_OUTPUT} (${xpiBuffer.length} bytes)`);
}

if (import.meta.main) {
  await main();
}
