// InkSync — import / export (PNG, JPEG, PDF, native .inksync format).
import { InkCanvas } from "./canvas.js";

/* ------------------------------ utilities ------------------------------- */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadDataURL(dataURL, filename) {
  const a = document.createElement("a");
  a.href = dataURL; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
}

function dataURLToBytes(dataURL) {
  const b64 = dataURL.split(",")[1];
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

export function downloadJSON(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  downloadBlob(blob, filename);
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

const safe = (s) => (s || "untitled").replace(/[^\w\-. ]+/g, "_").trim() || "untitled";

/* --------------------------------- PNG ---------------------------------- */
export function exportPagePNG(page, strokes, theme, filename) {
  const cv = InkCanvas.renderPage(page, strokes, 2, { theme });
  downloadDataURL(cv.toDataURL("image/png"), `${safe(filename)}.png`);
}

export function exportPageJPEG(page, strokes, theme, filename) {
  const cv = InkCanvas.renderPage(page, strokes, 2, { theme });
  // JPEG has no alpha — the renderer already paints the paper colour.
  downloadDataURL(cv.toDataURL("image/jpeg", 0.92), `${safe(filename)}.jpg`);
}

/* --------------------------------- PDF ---------------------------------- */
/** Build a PDF from rendered JPEG page images. No external deps. */
export function buildPDF(pages) {
  // pages: [{ dataURL, ptW, ptH, pxW, pxH }]
  const enc = new TextEncoder();
  const parts = [];
  let len = 0;
  const offsets = {};
  const push = (u8) => { parts.push(u8); len += u8.length; };
  const str = (s) => push(enc.encode(s));
  const obj = (id, body) => { offsets[id] = len; str(`${id} 0 obj\n`); body(); str("\nendobj\n"); };

  str("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

  const n = pages.length;
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, () => str("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => str(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));

  pages.forEach((p, i) => {
    const pageId = 3 + i * 3, contentId = 4 + i * 3, imgId = 5 + i * 3;
    const w = p.ptW.toFixed(2), h = p.ptH.toFixed(2);
    obj(pageId, () => str(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] ` +
      `/Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`
    ));
    const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    obj(contentId, () => { str(`<< /Length ${content.length} >>\nstream\n`); str(content); str("\nendstream"); });
    const bytes = dataURLToBytes(p.dataURL);
    obj(imgId, () => {
      str(`<< /Type /XObject /Subtype /Image /Width ${p.pxW} /Height ${p.pxH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);
      push(bytes);
      str("\nendstream");
    });
  });

  const total = 2 + n * 3;
  const xrefStart = len;
  str(`xref\n0 ${total + 1}\n`);
  str("0000000000 65535 f \n");
  for (let i = 1; i <= total; i++) str(String(offsets[i]).padStart(10, "0") + " 00000 n \n");
  str(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  return new Blob(parts, { type: "application/pdf" });
}

export function exportNotebookPDF(notebook, pagesWithStrokes, theme, filename) {
  const pages = pagesWithStrokes.map(({ page, strokes }) => {
    const cv = InkCanvas.renderPage(page, strokes, 2, { theme });
    return {
      dataURL: cv.toDataURL("image/jpeg", 0.92),
      ptW: page.width * 0.75, ptH: page.height * 0.75,
      pxW: cv.width, pxH: cv.height,
    };
  });
  downloadBlob(buildPDF(pages), `${safe(filename)}.pdf`);
}

/* ------------------------------ native format ---------------------------- */
export function exportNotebookNative(data, filename) {
  downloadJSON({ ...data, format: "inksync", version: 1 }, `${safe(filename)}.inksync.json`);
}

/* -------------------------------- import -------------------------------- */
export async function readImportFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".json") || name.endsWith(".inksync")) {
    const text = await file.text();
    const data = JSON.parse(text);
    if (data.format === "inksync-bundle") return { type: "bundle", data };
    if (data.format === "inksync" || data.notebook) return { type: "notebook", data };
    throw new Error("Unrecognised InkSync file");
  }
  if (/\.(png|jpe?g|gif|webp|bmp)$/.test(name)) {
    const dataURL = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); });
    return { type: "image", dataURL, name: file.name };
  }
  if (name.endsWith(".pdf")) return { type: "pdf", file, name: file.name };
  throw new Error("Unsupported file type");
}
