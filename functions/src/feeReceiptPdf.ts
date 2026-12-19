// The colour receipt parents download from the app (approved design: design/fee-receipt/).
// One page, 210 × 99 mm. All positions below are in millimetres from the top left corner.

import { readFile } from "node:fs/promises";
import fontkit from "@pdf-lib/fontkit";
import { logger } from "firebase-functions";
import {
  PDFDocument, PDFFont, PDFImage, PDFPage, StandardFonts, clip, degrees, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb,
  type RGB,
} from "pdf-lib";
import {
  amountInWords, inr, microText, panelArt, receiptDateTime, rowSize, sealArt, showReceiptCode, type FeeReceipt,
} from "./feeReceiptLogic.js";
import { projectId } from "./schoolProfile.js";
import { LEGACY_PROJECT_ID, LEGACY_SVV_PROFILE } from "./schoolProfileLogic.js";

const MM = 72 / 25.4;
const PAGE_W = 210;
const PAGE_H = 99;
const colour = (hex: string): RGB => {
  const n = parseInt(hex, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const NAVY = colour("13244d");
const GOLD = colour("9c7a2c");
const GOLD_LIGHT = colour("d9bf7c");
const RED = colour("a8322b");
const GREEN = colour("1c6f4a");
const INK = colour("161b28");
const MUTE = colour("535b6e");
const HAIR = colour("c3c6d0");
const PANEL_TEXT = colour("d5daea");
const WHITE = rgb(1, 1, 1);

// ─── Files ──────────────────────────────────────────────────────────────────

const files = new Map<string, Promise<Uint8Array>>();
function asset(name: string): Promise<Uint8Array> {
  let f = files.get(name);
  if (!f) {
    f = readFile(new URL(`../assets/${name}`, import.meta.url));
    f.catch(() => files.delete(name));
    files.set(name, f);
  }
  return f;
}

const LOGO_MAX_BYTES = 3_000_000;
const logos = new Map<string, Uint8Array>();

/** SVV's own logo is bundled; other schools' logos are on Cloudinary. Never fetches from anywhere else. */
async function logoBytes(url: string): Promise<Uint8Array | null> {
  if (url === LEGACY_SVV_PROFILE.logoUrl) return projectId() === LEGACY_PROJECT_ID ? asset("svv-logo.png") : null;
  if (!/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\//.test(url)) return null;
  const known = logos.get(url);
  if (known) return known;
  try {
    const small = url.replace("/image/upload/", "/image/upload/w_360,h_360,c_fit,f_png/");
    const res = await fetch(small, { signal: AbortSignal.timeout(6000), redirect: "error" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > LOGO_MAX_BYTES) throw new Error("logo too large");
    logos.set(url, bytes);
    return bytes;
  } catch (err) {
    logger.warn("Receipt made without the school logo", { err: String(err) });
    return null;
  }
}

// ─── Text ───────────────────────────────────────────────────────────────────

/** A font plus where its baseline sits in a CSS line box, so lines land as in the design. */
interface Face {
  font: PDFFont;
  chars: Set<number>;
  ascent: number;
  descent: number;
}

class Pen {
  constructor(readonly page: PDFPage, readonly rupee: Face) {}

  /** Letters a font doesn't have: try the plain letter (é → e), else "?". The rupee sign has its own font. */
  private clean(s: string, f: Face): string {
    return [...s].map((c) => {
      if (c === "₹" || f.chars.has(c.codePointAt(0)!)) return c;
      const plain = c.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
      return plain && [...plain].every((p) => f.chars.has(p.codePointAt(0)!)) ? plain : "?";
    }).join("");
  }

  private runs(s: string, f: Face): Array<{ s: string; font: PDFFont }> {
    return this.clean(s, f).split(/(₹)/).filter(Boolean).map((part) => ({ s: part, font: part === "₹" ? this.rupee.font : f.font }));
  }

  /** Width in mm. */
  width(s: string, f: Face, pt: number): number {
    return this.runs(s, f).reduce((w, r) => w + r.font.widthOfTextAtSize(r.s, pt), 0) / MM;
  }

  /** Makes `s` fit in `max` mm: smaller letters first (down to 60%), then cut with "...". */
  private fit(s: string, f: Face, pt: number, max: number): { s: string; pt: number } {
    const w = this.width(s, f, pt);
    if (w <= max) return { s, pt };
    const small = Math.max(pt * 0.6, (pt * max) / w);
    let cut = s;
    while (cut.length > 1 && this.width(cut === s ? s : `${cut}...`, f, small) > max + 0.01) cut = cut.slice(0, -1).trimEnd();
    return { s: cut === s ? s : `${cut}...`, pt: small };
  }

  /** One line. `y` is the top of its line box, `lh` the CSS line height, `max` the room it has in mm. */
  line(text: string, opts: { x: number; y: number; f: Face; pt: number; lh?: number; c?: RGB; align?: "left" | "right" | "center"; max?: number }): void {
    const lh = opts.lh ?? 1.2;
    const { s, pt } = opts.max ? this.fit(text, opts.f, opts.pt, opts.max) : { s: text, pt: opts.pt };
    const o = { ...opts, pt };
    // Baseline of the full-size text, so a shrunk value stays in line with its neighbours.
    const base = o.y + ((lh - (o.f.ascent + o.f.descent)) / 2 + o.f.ascent) * (opts.pt / MM);
    let x = o.x - (o.align === "right" ? this.width(s, o.f, o.pt) : o.align === "center" ? this.width(s, o.f, o.pt) / 2 : 0);
    for (const r of this.runs(s, o.f)) {
      this.page.drawText(r.s, { x: x * MM, y: (PAGE_H - base) * MM, size: o.pt, font: r.font, color: o.c ?? INK });
      x += r.font.widthOfTextAtSize(r.s, o.pt) / MM;
    }
  }

  /** Splits into lines of at most `max` mm. */
  wrap(s: string, f: Face, pt: number, max: number): string[] {
    const lines: string[] = [];
    for (const word of s.split(/\s+/).filter(Boolean)) {
      const last = lines[lines.length - 1];
      if (last !== undefined && this.width(`${last} ${word}`, f, pt) <= max) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    return lines;
  }

  box(x: number, y: number, w: number, h: number, c: RGB): void {
    this.page.drawRectangle({ x: x * MM, y: (PAGE_H - y - h) * MM, width: w * MM, height: h * MM, color: c });
  }

  /** SVG path drawn in a square/rect starting at x,y; `scale` = mm per path unit. */
  path(d: string, x: number, y: number, scale: number, o: { fill?: RGB; stroke?: RGB; width?: number; opacity?: number }): void {
    this.page.drawSvgPath(d, {
      x: x * MM, y: (PAGE_H - y) * MM, scale: scale * MM,
      color: o.fill, opacity: o.fill ? o.opacity : undefined,
      borderColor: o.stroke, borderWidth: o.stroke ? o.width : undefined, borderOpacity: o.stroke ? o.opacity : undefined,
    });
  }

  clipped(x: number, y: number, w: number, h: number, draw: () => void): void {
    this.page.pushOperators(pushGraphicsState(), rectangle(x * MM, (PAGE_H - y - h) * MM, w * MM, h * MM), clip(), endPath());
    draw();
    this.page.pushOperators(popGraphicsState());
  }

  /** Text turned 14° upwards around (cx, cy), as the background text of the design. */
  slanted(s: string, o: { x: number; y: number; cx: number; cy: number; f: Face; pt: number; c: RGB; opacity: number }): void {
    const a = (14 * Math.PI) / 180;
    const dx = o.x - o.cx;
    const dy = o.y - o.cy;
    let x = o.cx + dx * Math.cos(a) + dy * Math.sin(a);
    let y = o.cy - dx * Math.sin(a) + dy * Math.cos(a);
    for (const r of this.runs(s, o.f)) {
      this.page.drawText(r.s, { x: x * MM, y: (PAGE_H - y) * MM, size: o.pt, font: r.font, color: o.c, opacity: o.opacity, rotate: degrees(14) });
      const w = r.font.widthOfTextAtSize(r.s, o.pt) / MM;
      x += w * Math.cos(a);
      y -= w * Math.sin(a);
    }
  }
}

// ─── The receipt ────────────────────────────────────────────────────────────

export async function renderReceiptPdf(r: FeeReceipt, footNote: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit as unknown as Parameters<PDFDocument["registerFontkit"]>[0]);
  const [serifBytes, monoBytes, rupeeBytes, logoData] = await Promise.all([
    asset("receipt-serif.ttf"), asset("receipt-mono.ttf"), asset("receipt-rupee.otf"), logoBytes(r.school.logoUrl),
  ]);
  const face = async (src: Uint8Array | StandardFonts, ascent: number, descent: number, subset = true): Promise<Face> => {
    const font = typeof src === "string" ? await doc.embedFont(src) : await doc.embedFont(src, { subset });
    return { font, chars: new Set(font.getCharacterSet()), ascent, descent };
  };
  const sans = await face(StandardFonts.Helvetica, 0.952, 0.213);
  const bold = await face(StandardFonts.HelveticaBold, 0.952, 0.213);
  const serif = await face(serifBytes, 0.95, 0.222);
  const mono = await face(monoBytes, 0.84, 0.2);
  const rupee = await face(rupeeBytes, 0.95, 0.25, false); // subsetting loses the glyph in this font format
  let logo: PDFImage | null = null;
  if (logoData) {
    try {
      logo = await doc.embedPng(logoData);
    } catch (err) {
      logger.warn("Receipt made without the school logo", { err: String(err) });
    }
  }

  doc.setTitle(`Fee Receipt ${r.billNo}`);
  doc.setAuthor(r.school.name);
  doc.setSubject(`Receipt code ${showReceiptCode(r.code)}`);
  const page = doc.addPage([PAGE_W * MM, PAGE_H * MM]);
  // White paper: without it some viewers (dark mode, previews) show the page see-through.
  page.drawRectangle({ x: 0, y: 0, width: PAGE_W * MM, height: PAGE_H * MM, color: WHITE });
  const pen = new Pen(page, rupee);

  const image = (cx: number, cy: number, size: number, opacity?: number) => {
    if (!logo) return;
    const k = size / Math.max(logo.width, logo.height);
    const w = logo.width * k;
    const h = logo.height * k;
    page.drawImage(logo, { x: (cx - w / 2) * MM, y: (PAGE_H - cy - h / 2) * MM, width: w * MM, height: h * MM, opacity });
  };

  // Background: this bill's number, amount and date, the copy word, and the school logo.
  const BX = 62;
  const BY = 5;
  pen.clipped(BX + 1, BY + 18, 141, 69, () => {
    const bit = `${r.billNo}  ₹${inr(r.paid, 0)}  ${r.date}      `;
    const row = bit.repeat(Math.ceil(230 / Math.max(10, pen.width(bit, bold, 2.5 * MM))));
    for (let y = 0, i = 0; y < 130; y += 7.5, i++) {
      pen.slanted(row, { x: BX - 20 - (i % 2) * 18, y: BY + y, cx: BX + 73, cy: BY + 50, f: bold, pt: 2.5 * MM, c: NAVY, opacity: 0.06 });
    }
    const word = "DIGITAL COPY";
    pen.slanted(word, { x: BX + 71.5 - pen.width(word, bold, 15 * MM) / 2, y: BY + 58, cx: BX + 71.5, cy: BY + 55, f: bold, pt: 15 * MM, c: GREEN, opacity: 0.12 });
  });
  image(119, 54, 54, 0.04);

  const micro = microText(r);
  const microRow = micro.repeat(Math.ceil(150 / pen.width(micro, mono, 2.3)));
  for (const y of [4.6, 93.4]) pen.clipped(64, y, 140, 1, () => pen.line(microRow, { x: 64, y, f: mono, pt: 2.3, lh: 1.23, c: NAVY }));

  // Side panel.
  const q = 1.5;
  pen.path(`M${q} 0H${54 - q}Q54 0 54 ${q}V${89 - q}Q54 89 ${54 - q} 89H${q}Q0 89 0 ${89 - q}V${q}Q0 0 ${q} 0Z`, 5, 5, 1, { fill: NAVY });
  pen.clipped(5, 5, 54, 89, () => {
    for (const d of panelArt(r.code)) pen.path(d, 11, 23, 0.96, { stroke: GOLD_LIGHT, width: 0.15, opacity: 0.32 });
  });
  if (logo) {
    page.drawCircle({ x: 20.5 * MM, y: (PAGE_H - 20.5) * MM, size: 10.5 * MM, color: WHITE });
    image(20.5, 20.5, 17.8);
  }
  let y = 34;
  let namePt = 17;
  let name = pen.wrap(r.school.name, serif, namePt, 46);
  while ((name.length > 3 || name.some((l) => pen.width(l, serif, namePt) > 46)) && namePt > 8) {
    namePt -= 0.5;
    name = pen.wrap(r.school.name, serif, namePt, 46);
  }
  for (const l of name) {
    pen.line(l, { x: 10, y, f: serif, pt: namePt, lh: 1.08, c: WHITE });
    y += (namePt * 1.08) / MM;
  }
  if (r.school.tag) {
    y += 1.4;
    pen.line(r.school.tag, { x: 10, y, f: serif, pt: 9.5, max: 46, lh: 1.1, c: GOLD_LIGHT });
    y += (9.5 * 1.1) / MM;
  }
  y += 2;
  for (const l of r.school.contact) {
    pen.line(l, { x: 10, y, f: sans, pt: 6.8, max: 46, lh: 1.45, c: PANEL_TEXT });
    y += (6.8 * 1.45) / MM;
  }
  const paidText = `₹${inr(r.paid)}`;
  pen.line("Amount paid", { x: 10, y: 77.26, f: sans, pt: 7.4, c: GOLD_LIGHT });
  pen.line(paidText, { x: 10, y: 81.59, f: serif, pt: 21, max: 46, lh: 1, c: WHITE });

  // Title line.
  const L = 64;
  const R = 204;
  const mid = 10.72;
  const centred = (pt: number, lh: number) => mid - (pt * lh) / MM / 2;
  pen.line("Fee Receipt", { x: L, y: centred(15, 1), f: serif, pt: 15, lh: 1, c: NAVY });
  const badge = "Digital copy";
  const bx = L + pen.width("Fee Receipt", serif, 15) + 3;
  const bw = pen.width(badge, bold, 6.4) + 3.2;
  pen.path(`M.6 0H${bw - 0.6}Q${bw} 0 ${bw} .6V3.46Q${bw} 4.06 ${bw - 0.6} 4.06H.6Q0 4.06 0 3.46V.6Q0 0 .6 0Z`, bx, mid - 2.03, 1, { fill: GREEN });
  pen.line(badge, { x: bx + 1.6, y: centred(6.4, 1), f: bold, pt: 6.4, lh: 1, c: WHITE });
  pen.line(r.billNo, { x: R, y: centred(15, 1), f: mono, pt: 15, lh: 1, c: RED, align: "right" });
  pen.line("Bill No", { x: R - pen.width(r.billNo, mono, 15) - 1.5, y: centred(15, 1) + 2.1, f: sans, pt: 6.6, c: MUTE, align: "right" });
  pen.box(L, 16.25, 140, 0.35, GOLD);

  // Details.
  const fr = [1.5, 1, 1.12, 1];
  const unit = (140 - 9) / 4.62;
  const colX = fr.map((_, i) => L + fr.slice(0, i).reduce((s, f) => s + f * unit + 3, 0));
  const due = r.balance !== null && r.balance > 0;
  const cells: Array<[string, string, RGB?]> = [
    ["Student name", r.studentName], ["Register No", r.regNo], ["Class and section", r.classSection], ["Academic year", r.year],
    ["Date and time", receiptDateTime(r)], ["Paid by", r.mode], ["Received by", r.receivedBy],
    ["Balance to pay", r.balance === null ? "-" : due ? `₹${inr(r.balance)}` : "Nil", due ? RED : GREEN],
  ];
  cells.forEach(([label, value, c], i) => {
    const x = colX[i % 4];
    const top = i < 4 ? 18.4 : 25.94;
    pen.line(label, { x, y: top, f: sans, pt: 6.2, lh: 1.15, c: MUTE });
    pen.line(value, { x, y: top + 2.52, f: bold, pt: i === 0 ? 10 : 8.6, max: fr[i % 4] * unit, lh: i === 0 ? 1 : 1.15, c: c ?? INK });
  });

  // Fees.
  const n = r.items.length;
  const full = n > 3;
  const size = rowSize(n);
  const rowH = full ? size.rowMm * 1.08 : size.rowMm;
  const right = [R - 50 - 1.8, R - 25 - 1.8, R - 1.8];
  const amount = (v: number | null) => (v === null ? "-" : inr(v));
  const tableTop = full ? 33.15 : 33.75;
  ["#", "Fee type"].forEach((h, i) => pen.line(h, { x: L + 1.8 + i * 6.5, y: tableTop + 0.6, f: bold, pt: 7, c: NAVY }));
  ["Due (₹)", "Paid now (₹)", "Balance (₹)"].forEach((h, i) => pen.line(h, { x: right[i], y: tableTop + 0.6, f: bold, pt: 7, c: NAVY, align: "right" }));
  pen.box(L, tableTop + 4.5, 140, 0.4, NAVY);
  let top = tableTop + 4.7;
  r.items.forEach((item, i) => {
    const ty = top + (rowH - size.fontPt / MM) / 2;
    const cell = (s: string, x: number, f: Face, c: RGB, align?: "right") => pen.line(s, { x, y: ty, f, pt: size.fontPt, lh: 1, c, align });
    cell(String(i + 1), L + 1.8, sans, MUTE);
    pen.line(item.name, { x: L + 8.3, y: ty, f: sans, pt: size.fontPt, max: 54.9, lh: 1, c: INK });
    cell(amount(item.due), right[0], sans, INK, "right");
    cell(inr(item.paid), right[1], bold, INK, "right");
    cell(amount(item.due === null ? null : item.due - item.paid), right[2], sans, INK, "right");
    top += rowH;
    pen.box(L, top - 0.075, 140, 0.15, HAIR);
  });
  const sumTop = (full ? 69.4 : 69) - 5.2;
  const count = `${n} item${n === 1 ? "" : "s"}`;
  if (!full) {
    const end = `End of list, ${count}`;
    const w = pen.width(end, sans, 6);
    const ey = (top + sumTop) / 2;
    pen.line(end, { x: 134, y: ey - 1.27, f: sans, pt: 6, c: MUTE, align: "center" });
    for (const [a, b] of [[L, 134 - w / 2 - 2], [134 + w / 2 + 2, R]]) {
      page.drawLine({ start: { x: a * MM, y: (PAGE_H - ey) * MM }, end: { x: b * MM, y: (PAGE_H - ey) * MM }, thickness: 0.15 * MM, color: HAIR, dashArray: [1.3, 1.3] });
    }
  }
  pen.box(L, sumTop, 140, 0.35, NAVY);
  const sy = sumTop + 0.35 + (4.85 - 8.8 / MM) / 2;
  pen.line(`Total (${count})`, { x: L + 8.3, y: sy, f: bold, pt: 8.8, lh: 1 });
  [r.due, r.paid, r.balance].forEach((v, i) => pen.line(amount(v), { x: right[i], y: sy, f: bold, pt: 8.8, lh: 1, align: "right" }));

  // Foot.
  page.drawRectangle({ x: L * MM, y: (PAGE_H - 92.4) * MM, width: 22 * MM, height: 22 * MM, color: WHITE });
  pen.path(r.qr.path, L, 70.4, 22 / r.qr.size, { fill: rgb(0, 0, 0) });
  const words = amountInWords(r.paid);
  let wordsPt = 8.2;
  let lines = pen.wrap(words, serif, wordsPt, 66);
  while (lines.length > 2 && wordsPt > 6) {
    wordsPt -= 0.2;
    lines = pen.wrap(words, serif, wordsPt, 66);
  }
  pen.line("Amount paid in words", { x: 89, y: 70.4, f: sans, pt: 6.2, lh: 1.15, c: MUTE });
  lines.forEach((l, i) => pen.line(l, { x: 89, y: 72.92 + (i * wordsPt * 1.12) / MM, f: serif, pt: wordsPt, lh: 1.12, c: NAVY }));
  pen.line("Scan or enter code to verify", { x: 89, y: 80.5, f: sans, pt: 6.2, lh: 1.15, c: MUTE });
  pen.line(showReceiptCode(r.code), { x: 89, y: 83.1, f: mono, pt: 11.5, lh: 1, c: NAVY });
  pen.line(footNote, { x: 89, y: 89.78, f: sans, pt: 6.2, c: MUTE });
  pen.box(158, 88.79, 29, 0.2, INK);
  pen.line("Signature and school seal", { x: 172.5, y: 89.69, f: sans, pt: 6.4, c: MUTE, align: "center" });
  for (const p of sealArt(r.code)) pen.path(p.d, 190, 78.4, 0.14, { stroke: p.colour === "navy" ? NAVY : GOLD, width: 0.6 });

  return doc.save();
}
