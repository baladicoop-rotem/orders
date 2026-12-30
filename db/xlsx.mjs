// Minimal .xlsx reader for the cutover import (db/import-sheet.mjs). No
// dependency: an .xlsx is a zip of XML files, read here with zlib.
// readWorkbook(path) -> Map(sheetName -> rows), each row an array of cell
// strings (index 0 = column A). Numbers come back as their raw text, dates as
// Excel serials. Formulas come back as their cached value.

import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

function unzip(buf) {
  // End of central directory: last occurrence of the signature.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not a zip file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("bad zip central directory");
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    files.set(name, () => (method === 0 ? data : inflateRawSync(data)).toString("utf8"));
  }
  return files;
}

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function unescapeXml(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e] ?? m;
  });
}

// Text of all <t> runs inside a fragment (shared strings and inline strings).
function textRuns(xml) {
  let out = "";
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) out += m[1] ? unescapeXml(m[1]) : "";
  return out;
}

function colIndex(ref) {
  const letters = ref.match(/^[A-Z]+/)[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function readWorkbook(path) {
  const files = unzip(readFileSync(path));
  const get = (name) => files.get(name)?.() ?? "";
  const shared = [];
  for (const m of get("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textRuns(m[1]));
  const rels = new Map();
  for (const m of get("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\s[^>]*>/g)) {
    const id = m[0].match(/Id="([^"]+)"/)?.[1];
    const target = m[0].match(/Target="([^"]+)"/)?.[1];
    if (id && target) rels.set(id, target.replace(/^\/?xl\//, ""));
  }
  const sheets = new Map();
  for (const m of get("xl/workbook.xml").matchAll(/<sheet\s[^>]*>/g)) {
    const name = unescapeXml(m[0].match(/name="([^"]*)"/)[1]);
    const rid = m[0].match(/r:id="([^"]+)"/)[1];
    const xml = get("xl/" + rels.get(rid));
    const rows = [];
    for (const r of xml.matchAll(/<row\s[^>]*?r="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const row = [];
      for (const c of (r[2] ?? "").matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = c[1].match(/r="([A-Z]+)\d+"/)?.[1];
        if (!ref) continue;
        const type = c[1].match(/t="([^"]+)"/)?.[1];
        const body = c[2] ?? "";
        let v = "";
        if (type === "inlineStr") v = textRuns(body);
        else {
          const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
          if (raw !== undefined) v = type === "s" ? shared[Number(raw)] ?? "" : unescapeXml(raw);
        }
        row[colIndex(ref)] = v;
      }
      rows[Number(r[1]) - 1] = Array.from(row, (x) => x ?? "");
    }
    sheets.set(name, Array.from(rows, (x) => x ?? []));
  }
  return sheets;
}
