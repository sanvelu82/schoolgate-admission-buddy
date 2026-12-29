// The office receipt: black and white, 210 × 99 mm (one third of A4 portrait), full width.
// Approved design: design/fee-receipt/. Sizes and positions follow it; don't move things around.
import {
  amountInWords, inr, receiptDateTime, rowSize, showReceiptCode, type FeeReceipt,
} from "../../functions/src/feeReceiptLogic";

/**
 * - "a4": horizontal 210 × 99 mm at the top of an A4 portrait sheet (works for full A4 and half A4).
 * - "strip": rotated 90° and centered horizontally (55.5 mm offset) at the top of A4 portrait,
 *   for a manually cut 1/3 A4 strip (99 × 210 mm) fed vertically into a center-guided manual slot.
 */
export type ReceiptPrintLayout = "a4" | "strip";

const LAYOUT_STORAGE_KEY = "schoolgate:receiptPrintLayout";

export function getStoredReceiptLayout(): ReceiptPrintLayout {
  try {
    return localStorage.getItem(LAYOUT_STORAGE_KEY) === "strip" ? "strip" : "a4";
  } catch {
    return "a4";
  }
}

export function setStoredReceiptLayout(layout: ReceiptPrintLayout): void {
  try {
    localStorage.setItem(LAYOUT_STORAGE_KEY, layout);
  } catch {
    /* private mode: fine */
  }
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const css = (origin: string) => `
@font-face { font-family:"RcSerif"; src:url("${origin}/fonts/Cambria.ttf") format("truetype"); }
@font-face { font-family:"RcMono"; src:url("${origin}/fonts/Univers%20Next%20Typewriter%20Pro%20Regular.ttf") format("truetype"); }
@page { size:A4 portrait; margin:0; }
* { box-sizing:border-box; }
html,body { margin:0; padding:0; background:#fff; }
body { font-family:"Helvetica Neue",Helvetica,"Segoe UI",Arial,sans-serif; color:#000; }
.receipt { position:relative; width:210mm; height:99mm; background:#fff; overflow:hidden; color:#000; font-size:8pt; line-height:1.2; font-variant-numeric:tabular-nums; break-inside:avoid; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
@media print {
  body.strip { width:210mm; height:210mm; position:relative; overflow:hidden; }
  body.strip .receipt { position:absolute; left:55.5mm; top:0; transform-origin:top left; transform:translateX(99mm) rotate(90deg); }
}
.wm { position:absolute; left:68mm; top:32mm; width:52mm; opacity:.24; }
.bt { position:absolute; left:5mm; top:5mm; width:200mm; height:89mm; }
.box { position:absolute; left:5mm; top:5mm; bottom:5mm; width:200mm; border:.45mm solid #000; padding:2.6mm 3.4mm 2.2mm; display:flex; flex-direction:column; }
.box::after { content:""; position:absolute; inset:.55mm; border:.15mm solid #000; pointer-events:none; }
.hd { display:grid; grid-template-columns:15mm minmax(0,1fr) 33mm; gap:3mm; align-items:center; height:16mm; }
.hd img { width:15.5mm; height:15.5mm; object-fit:contain; }
.nm { font:400 16pt/1 "RcSerif",Georgia,serif; white-space:nowrap; overflow:hidden; }
.tg { font:700 9pt/1.1 "RcSerif",Georgia,serif; margin-top:.8mm; white-space:nowrap; overflow:hidden; }
.ct { font-size:6.4pt; margin-top:.8mm; white-space:nowrap; }
.q { text-align:right; } .q .lb { margin-top:1.6mm; }
.no { font:14pt/1 "RcMono",monospace; margin-top:.6mm; white-space:nowrap; overflow:hidden; }
.st { font-size:6.4pt; font-weight:700; line-height:1; padding:.9mm 1.6mm; border-radius:.6mm; color:#fff; background:#000; white-space:nowrap; }
.lb { display:block; font-size:6.2pt; line-height:1.15; }
.ttl { display:flex; align-items:center; gap:3mm; margin:1.2mm 0 1mm; font:400 10pt/1 "RcSerif",Georgia,serif; }
.ttl::before,.ttl::after { content:""; flex:1; border-top:.2mm solid #000; }
.meta { display:grid; grid-template-columns:1.5fr 1fr 1.12fr 1fr; gap:1.2mm 3mm; }
.meta div { min-width:0; }
.meta b { display:block; font-size:8.6pt; line-height:1.15; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.meta .who b { font-size:10pt; line-height:1; }
.mid { flex:1; min-height:0; display:grid; grid-template-columns:1fr 26mm; gap:3mm; margin-top:1.6mm; }
.fees { display:flex; flex-direction:column; min-height:0; border:.25mm solid #000; }
table { width:100%; border-collapse:collapse; table-layout:fixed; }
col.s { width:5.5mm; } col.a { width:20.5mm; }
th,td { padding:0 1.4mm; text-align:left; font-weight:400; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
th { font-size:7pt; font-weight:600; height:4.2mm; border-bottom:.25mm solid #000; }
th + th,td + td { border-left:.15mm solid #8a8a8a; }
.rows td { height:calc(var(--rh) * .93); border-bottom:.15mm solid #8a8a8a; font-size:var(--fs); line-height:1; }
.full .rows td { height:calc(var(--rh) * 1.04); }
.r { text-align:right; } .rows .p { font-weight:700; }
.end { flex:1; min-height:0; display:flex; align-items:center; gap:2mm; overflow:hidden; font-size:6pt; }
.end::before,.end::after { content:""; flex:1; border-top:.15mm dashed #8a8a8a; }
.full .end { display:none; }
.sum { margin-top:auto; }
.sum td { height:4.8mm; font-weight:700; font-size:8.2pt; border-top:.25mm solid #000; }
.qr { display:flex; flex-direction:column; align-items:center; justify-content:space-between; text-align:center; background:#fff; }
.qr svg { width:24mm; height:24mm; display:block; } .qr .c { font:10.5pt/1 "RcMono",monospace; } .qr small { font-size:5.8pt; line-height:1.2; }
.foot { display:grid; grid-template-columns:auto minmax(0,1fr) 32mm 12mm; gap:3mm; height:12mm; margin-top:1.2mm; align-items:end; }
.rs { border:.45mm solid #000; height:9.5mm; padding:0 3mm; display:flex; align-items:center; font:400 16pt/1 "RcSerif",Georgia,serif; background:#fff; white-space:nowrap; }
.wd .lb { margin-bottom:.4mm; } .wd b { display:block; font:400 9.6pt/1.15 "RcSerif",Georgia,serif; }
.wd small { display:block; margin-top:.5mm; font-size:6pt; line-height:1.25; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.sg { border-top:.2mm solid #000; padding-top:.7mm; text-align:center; font-size:6.4pt; }
`;

/** This bill's number, amount and date, faint behind the whole receipt. */
function background(r: FeeReceipt): string {
  const bit = esc(`${r.billNo}  ₹${inr(r.paid, 0)}  ${r.date}      `).repeat(9);
  let rows = "";
  for (let y = 0, i = 0; y < 130; y += 7.5, i++) rows += `<text xml:space="preserve" x="${-20 - (i % 2) * 18}" y="${y}">${bit}</text>`;
  return `<svg class="bt" viewBox="0 0 200 89" aria-hidden="true"><clipPath id="bt"><rect x="1" y="18" width="198" height="69"/></clipPath><g clip-path="url(#bt)"><g transform="rotate(-14 73 50)" font-family="Helvetica Neue,Arial" font-size="2.5" font-weight="700" fill="#000" opacity=".15">${rows}</g></g></svg>`;
}

/** The whole print document. `logo` is an image address (already black and white), or "" for none. */
export function receiptHtml(r: FeeReceipt, logo: string, origin: string, layout: ReceiptPrintLayout = "a4"): string {
  const n = r.items.length;
  const size = rowSize(n);
  const count = `${n} item${n === 1 ? "" : "s"}`;
  const amount = (v: number | null) => (v === null ? "-" : inr(v));
  const field = (label: string, value: string, cls = "") => `<div class="${cls}"><span class="lb">${label}</span><b data-fit>${esc(value)}</b></div>`;
  const cols = '<colgroup><col class="s"><col><col class="a"><col class="a"><col class="a"></colgroup>';
  const rows = r.items.map((x, i) =>
    `<tr><td>${i + 1}</td><td>${esc(x.name)}</td><td class="r">${amount(x.due)}</td><td class="r p">${inr(x.paid)}</td><td class="r">${amount(x.due === null ? null : x.due - x.paid)}</td></tr>`).join("");
  const bodyAttr = layout === "strip" ? ' class="strip"' : "";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Fee Receipt ${esc(r.billNo)}</title><style>${css(origin)}</style></head><body${bodyAttr}>
<article class="receipt ${n > 3 ? "full" : ""}" style="--rh:${size.rowMm}mm;--fs:${size.fontPt}pt">${background(r)}${logo ? `<img class="wm" src="${esc(logo)}" alt="">` : ""}
<div class="box"><div class="hd">${logo ? `<img src="${esc(logo)}" alt="">` : "<span></span>"}<div><div class="nm" data-fit>${esc(r.school.name)}</div><div class="tg" data-fit>${esc(r.school.tag)}</div><div class="ct" data-fit>${r.school.contact.map(esc).join("&nbsp;&nbsp; | &nbsp;&nbsp;")}</div></div><div class="q"><span class="st">Original</span><span class="lb">Bill No</span><div class="no" data-fit>${esc(r.billNo)}</div></div></div>
<div class="ttl">Fee Receipt</div>
<div class="meta">${field("Student name", r.studentName, "who")}${field("Register No", r.regNo)}${field("Class and section", r.classSection)}${field("Academic year", r.year)}${field("Date and time", receiptDateTime(r))}${field("Paid by", r.mode)}${field("Received by", r.receivedBy)}${field("Balance to pay", r.balance === null ? "-" : r.balance > 0 ? `₹${inr(r.balance)}` : "Nil")}</div>
<div class="mid"><div class="fees"><table class="rows">${cols}<thead><tr><th>#</th><th>Fee type</th><th class="r">Due (₹)</th><th class="r">Paid now (₹)</th><th class="r">Balance (₹)</th></tr></thead><tbody>${rows}</tbody></table><div class="end">End of list, ${count}</div><table class="sum">${cols}<tbody><tr><td></td><td>Total (${count})</td><td class="r">${amount(r.due)}</td><td class="r">${inr(r.paid)}</td><td class="r">${amount(r.balance)}</td></tr></tbody></table></div>
<div class="qr"><svg viewBox="0 0 ${r.qr.size} ${r.qr.size}" shape-rendering="crispEdges"><path d="${esc(r.qr.path)}" fill="#000"/></svg><div class="c">${esc(showReceiptCode(r.code))}</div><small>Scan to verify.<br>Details must match.</small></div></div>
<div class="foot"><div class="rs">₹${inr(r.paid)}</div><div class="wd"><span class="lb">Amount paid in words</span><b>${esc(amountInWords(r.paid))}</b>${r.notes ? `<small>Note: ${esc(r.notes)}</small>` : ""}</div><div class="sg">Signature and school seal</div></div></div></article></body></html>`;
}

const logoCache = new Map<string, string>();

/** School logo in black and white for the office printer; "" when it can't be loaded. */
async function blackLogo(url: string): Promise<string> {
  if (!url) return "";
  const known = logoCache.get(url);
  if (known) return known;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    await img.decode();
    const k = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * k);
    canvas.height = Math.round(img.naturalHeight * k);
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const p = data.data;
    for (let i = 0; i < p.length; i += 4) {
      // Grey with more contrast, so a laser printer keeps the fine lines.
      const grey = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2];
      p[i] = p[i + 1] = p[i + 2] = Math.max(0, Math.min(255, (grey - 127.5) * 1.25 + 114.75));
    }
    ctx.putImageData(data, 0, 0);
    const out = canvas.toDataURL("image/png");
    logoCache.set(url, out);
    return out;
  } catch (err) {
    console.warn("Receipt printed without the school logo", err);
    return "";
  }
}

/** Long names and numbers get smaller letters instead of being cut off. */
export function fitText(doc: Document): void {
  doc.querySelectorAll<HTMLElement>("[data-fit]").forEach((el) => {
    if (el.scrollWidth <= el.clientWidth) return;
    const full = parseFloat(getComputedStyle(el).fontSize);
    const height = el.getBoundingClientRect().height;
    el.style.fontSize = `${Math.max(full * 0.6, (full * el.clientWidth * 0.995) / el.scrollWidth)}px`;
    el.style.lineHeight = `${height}px`; // keeps the row height, so nothing below moves
  });
}

/** Loads the receipt in a hidden frame and opens the print window. No pop-up, so nothing gets blocked. */
export async function printReceiptHtml(r: FeeReceipt, layout: ReceiptPrintLayout = "a4"): Promise<void> {
  const origin = window.location.origin;
  const html = receiptHtml(r, await blackLogo(r.school.logoUrl), origin, layout);
  document.getElementById("fee-receipt-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "fee-receipt-frame";
  frame.title = "Fee receipt";
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;";
  const loaded = new Promise<void>((resolve) => frame.addEventListener("load", () => resolve(), { once: true }));
  frame.srcdoc = html;
  document.body.appendChild(frame);
  await loaded;
  const win = frame.contentWindow!;
  const doc = frame.contentDocument!;
  // The school fonts must be there before printing, but a slow font must not stop the receipt.
  const fonts = Promise.all(['16pt "RcSerif"', '700 9pt "RcSerif"', '14pt "RcMono"'].map((f) => doc.fonts.load(f)));
  await Promise.race([fonts.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 4000))]);
  fitText(doc);
  win.focus();
  win.print();
  // The frame stays until the next print: removing it now would cancel printing in some browsers.
}
