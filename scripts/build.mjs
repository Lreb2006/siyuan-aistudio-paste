import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

function transpileTSFile(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const result = ts.transpileModule(source, {
    fileName: path.basename(filePath),
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      strict: true,
    },
  });
  return result.outputText;
}

const mathmlJS = transpileTSFile(path.join(rootDir, "src", "mathmlToLatex.ts"));
const converterJS = transpileTSFile(path.join(rootDir, "src", "converter.ts"));
const indexJS = transpileTSFile(path.join(rootDir, "src", "index.ts"));

const banner = `/*!
 * siyuan-aistudio-paste v1.3.0 (Universal AI Smart Paste)
 * Universal smart paste for Google AI Studio, ChatGPT, DeepSeek, Gemini, Claude, and AI chat web pages.
 * MIT License
 */`;

const bundledIndexJS = `${banner}
"use strict";
const __siyuan = require("siyuan");
const __modules = {
  "./mathmlToLatex": function (module, exports, require) {
${mathmlJS}
  },
  "./converter": function (module, exports, require) {
${converterJS}
  },
  "./index": function (module, exports, require) {
${indexJS}
  }
};
const __cache = {};
function __require(id) {
  if (id === "siyuan") return __siyuan;
  if (id.endsWith(".css")) return {};
  if (__cache[id]) return __cache[id].exports;
  const fn = __modules[id];
  if (!fn) throw new Error("[siyuan-aistudio-paste] Unknown module: " + id);
  const mod = { exports: {} };
  __cache[id] = mod;
  fn(mod, mod.exports, __require);
  return mod.exports;
}
const __entry = __require("./index");
const __PluginClass = __entry.default || __entry;
Object.assign(__PluginClass, __entry);
__PluginClass.default = __PluginClass;
module.exports = __PluginClass;
`;

fs.writeFileSync(path.join(distDir, "index.js"), bundledIndexJS, "utf8");
fs.copyFileSync(path.join(rootDir, "src", "index.css"), path.join(distDir, "index.css"));

// Generate crisp PNG icon.png (160x160) & preview.png (640x360)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createGradientPng(width, height, drawPixel) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = drawPixel(x, y, width, height);
      const px = rowStart + 1 + x * 4;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const iconPng = createGradientPng(160, 160, (x, y, w, h) => {
  const cx = Math.min(Math.max(x, 32), w - 33);
  const cy = Math.min(Math.max(y, 32), h - 33);
  if (Math.hypot(x - cx, y - cy) > 32) return [0, 0, 0, 0];

  const t = (x + y) / (w + h);
  let r = Math.round(37 + (99 - 37) * t);
  let g = Math.round(99 + (102 - 99) * t);
  let b = Math.round(235 + (241 - 235) * t);

  const inTopBar = y >= 40 && y <= 52 && x >= 46 && x <= 114;
  const inBotBar = y >= 108 && y <= 120 && x >= 46 && x <= 114;
  const diag1 = y >= 46 && y <= 80 && Math.abs((x - 48) - (y - 46) * 0.95) <= 6.5;
  const diag2 = y >= 80 && y <= 114 && Math.abs((x - 48) - (114 - y) * 0.95) <= 6.5;
  const sx = x - 122, sy = y - 34;
  const sparkle = (Math.abs(sx) <= 2.5 && Math.abs(sy) <= 10) || (Math.abs(sy) <= 2.5 && Math.abs(sx) <= 10);

  if (inTopBar || inBotBar || diag1 || diag2 || sparkle) {
    r = 255;
    g = 255;
    b = 255;
  }
  return [r, g, b, 255];
});

const previewPng = createGradientPng(1024, 768, (x, y, w) => {
  const t = x / w;
  const r = Math.round(238 + (224 - 238) * t);
  const g = Math.round(242 + (231 - 242) * t);
  const b = 255;
  if (x >= 112 && x <= 912 && y >= 96 && y <= 672) {
    if (y <= 164) return [59, 130, 246, 255];
    return [255, 255, 255, 255];
  }
  return [r, g, b, 255];
});

fs.writeFileSync(path.join(distDir, "icon.png"), iconPng);
fs.writeFileSync(path.join(distDir, "preview.png"), previewPng);

for (const file of ["plugin.json", "README.md", "README.zh-CN.md", "LICENSE"]) {
  const src = path.join(rootDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(distDir, file));
  }
}

const i18nSrc = path.join(rootDir, "i18n");
const i18nDest = path.join(distDir, "i18n");
fs.mkdirSync(i18nDest, { recursive: true });
for (const file of fs.readdirSync(i18nSrc)) {
  fs.copyFileSync(path.join(i18nSrc, file), path.join(i18nDest, file));
}

function createZipBuffer(baseDir) {
  const entries = [];
  function walk(currentDir) {
    for (const item of fs.readdirSync(currentDir, { withFileTypes: true })) {
      const fullPath = path.join(currentDir, item.name);
      if (item.isDirectory()) {
        walk(fullPath);
      } else {
        const relPath = path.relative(baseDir, fullPath).split(path.sep).join("/");
        entries.push({ relPath, data: fs.readFileSync(fullPath) });
      }
    }
  }
  walk(baseDir);

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { relPath, data } of entries) {
    const nameBuf = Buffer.from(relPath, "utf8");
    const crc = crc32(data);
    const compressed = zlib.deflateRawSync(data, { level: 9 });

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const localChunk = Buffer.concat([localHeader, nameBuf, compressed]);
    localParts.push(localChunk);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(Buffer.concat([centralHeader, nameBuf]));
    offset += localChunk.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

const zipBuffer = createZipBuffer(distDir);
const zipPath = path.join(rootDir, "package.zip");
fs.writeFileSync(zipPath, zipBuffer);

console.log(`Built dist/ and package.zip (${zipBuffer.length} bytes) successfully.`);
