// InkSync — repository / data model on top of IndexedDB.
import * as db from "./db.js";

/* ----------------------------- constants -------------------------------- */
export const PAGE_SIZES = {
  A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148],
  Letter: [215.9, 279.4], Legal: [215.9, 355.6],
};
export const TEMPLATES = ["blank", "ruled", "grid", "grid-small", "grid-large", "dotted", "graph"];

const MM = (v) => Math.round((v / 25.4) * 96); // mm -> css px @96dpi

export function pageDims(sizeKey, orientation = "portrait") {
  let [w, h] = PAGE_SIZES[sizeKey] || PAGE_SIZES.A4;
  if (orientation === "landscape") [w, h] = [h, w];
  return { width: MM(w), height: MM(h) };
}

/* ------------------------------ helpers --------------------------------- */
export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now());
const now = () => Date.now();

/* --------------------------- event emitter ------------------------------ */
const listeners = new Map();
export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
  return () => listeners.get(evt).delete(fn);
}
export function emit(evt, detail) {
  const set = listeners.get(evt);
  if (set) for (const fn of set) { try { fn(detail); } catch (e) { console.error(e); } }
  const all = listeners.get("*");
  if (all) for (const fn of all) { try { fn({ evt, detail }); } catch (e) { console.error(e); } }
}

/* ------------------------------- init ----------------------------------- */
export async function init() {
  await db.openDB();
  if (!(await db.get("meta", "settings"))) {
    await db.put("meta", {
      key: "settings",
      theme: null, // null => follow system
      defaults: {
        tool: "pen",
        pen: { color: "#16181d", width: 2.4, opacity: 1 },
        pencil: { color: "#3a3f47", width: 2, opacity: 0.85 },
        brush: { color: "#16181d", width: 8, opacity: 1 },
        highlighter: { color: "#ffd43b", width: 16, opacity: 0.35 },
      },
    });
  }
  if ((await db.count("notebooks")) === 0) await seed();
}

async function seed() {
  const nb = await createNotebook({ name: "My First Notebook", template: "ruled" });
  emit("seeded", nb);
}

/* ------------------------------ settings -------------------------------- */
export async function getSettings() { return (await db.get("meta", "settings")) || {}; }
export async function saveSettings(patch) {
  const cur = await getSettings();
  const next = { ...cur, ...patch, defaults: { ...(cur.defaults || {}), ...(patch.defaults || {}) } };
  await db.put("meta", { key: "settings", ...next });
  emit("settings", next);
  return next;
}

/* ------------------------------ folders --------------------------------- */
export async function listFolders() {
  const f = await db.getAll("folders");
  return f.sort((a, b) => a.name.localeCompare(b.name));
}
export async function createFolder(name, parentId = null) {
  const folder = { id: uid(), name: name.trim() || "Untitled folder", parentId, createdAt: now() };
  await db.put("folders", folder);
  emit("folders", folder);
  return folder;
}
export async function renameFolder(id, name) {
  const f = await db.get("folders", id); if (!f) return;
  f.name = name; await db.put("folders", f); emit("folders", f);
}
export async function deleteFolder(id) {
  await db.del("folders", id);
  const nbs = (await db.getAllByIndex("notebooks", "folderId", id));
  await Promise.all(nbs.map((n) => updateNotebook(n.id, { folderId: null })));
  emit("folders", { id, deleted: true });
}

/* ----------------------------- notebooks -------------------------------- */
export async function listNotebooks() { return db.getAll("notebooks"); }

export async function createNotebook({ name = "Untitled Notebook", folderId = null, sizeKey = "A4", orientation = "portrait", template = "ruled", cover = null } = {}) {
  const t = now();
  const nb = { id: uid(), name, folderId, cover, favorite: false, deleted: false, tags: [],
    pageSizeKey: sizeKey, orientation, defaultTemplate: template, createdAt: t, updatedAt: t, pageCount: 0 };
  await db.put("notebooks", nb);
  await createPage(nb.id, { sizeKey, orientation, template });
  emit("notebooks", nb);
  return nb;
}

export async function getNotebook(id) { return db.get("notebooks", id); }

export async function updateNotebook(id, patch) {
  const nb = await db.get("notebooks", id); if (!nb) return null;
  Object.assign(nb, patch, { updatedAt: now() });
  await db.put("notebooks", nb);
  emit("notebooks", nb);
  return nb;
}

export async function deleteNotebook(id, permanent = false) {
  if (permanent) {
    const pages = await db.getAllByIndex("pages", "notebookId", id);
    for (const p of pages) {
      const strokes = await db.getAllByIndex("strokes", "pageId", p.id);
      await db.delMany("strokes", strokes.map((s) => s.id));
      await db.del("pages", p.id);
    }
    await db.del("notebooks", id);
  } else {
    await updateNotebook(id, { deleted: true });
  }
  emit("notebooks", { id, deleted: true, permanent });
}

export async function duplicateNotebook(id) {
  const nb = await db.get("notebooks", id); if (!nb) return null;
  const copy = { ...nb, id: uid(), name: nb.name + " copy", createdAt: now(), updatedAt: now(), favorite: false, deleted: false };
  await db.put("notebooks", copy);
  const pages = (await db.getAllByIndex("pages", "notebookId", id)).sort((a, b) => a.index - b.index);
  for (const p of pages) {
    const np = { ...p, id: uid(), notebookId: copy.id, createdAt: now(), updatedAt: now() };
    await db.put("pages", np);
    const strokes = await db.getAllByIndex("strokes", "pageId", p.id);
    await db.putMany("strokes", strokes.map((s) => ({ ...s, id: uid(), pageId: np.id })));
  }
  emit("notebooks", copy);
  return copy;
}

/* -------------------------------- pages --------------------------------- */
export async function listPages(notebookId) {
  const pages = await db.getAllByIndex("pages", "notebookId", notebookId);
  return pages.sort((a, b) => a.index - b.index);
}
export async function getPage(pageId) { return db.get("pages", pageId); }

export async function createPage(notebookId, { sizeKey = "A4", orientation = "portrait", template = "ruled", at = null } = {}) {
  const nb = await db.get("notebooks", notebookId);
  sizeKey = sizeKey || nb?.pageSizeKey || "A4";
  orientation = orientation || nb?.orientation || "portrait";
  const { width, height } = pageDims(sizeKey, orientation);
  const existing = await listPages(notebookId);
  const index = at == null ? existing.length : at;
  // shift
  await Promise.all(existing.filter((p) => p.index >= index).map((p) => db.put("pages", { ...p, index: p.index + 1 })));
  const page = { id: uid(), notebookId, index, width, height, sizeKey, orientation, template,
    bgColor: null, pdfBackdrop: null, createdAt: now(), updatedAt: now() };
  await db.put("pages", page);
  await refreshPageCount(notebookId);
  emit("pages", { notebookId, page, action: "create" });
  return page;
}

export async function updatePage(pageId, patch) {
  const p = await db.get("pages", pageId); if (!p) return null;
  Object.assign(p, patch, { updatedAt: now() });
  await db.put("pages", p);
  emit("pages", { notebookId: p.notebookId, page: p, action: "update" });
  return p;
}

export async function deletePage(pageId) {
  const p = await db.get("pages", pageId); if (!p) return;
  const strokes = await db.getAllByIndex("strokes", "pageId", pageId);
  await db.delMany("strokes", strokes.map((s) => s.id));
  await db.del("pages", pageId);
  const rest = (await listPages(p.notebookId));
  await Promise.all(rest.map((pg, i) => pg.index === i ? null : db.put("pages", { ...pg, index: i })));
  await refreshPageCount(p.notebookId);
  emit("pages", { notebookId: p.notebookId, pageId, action: "delete" });
}

export async function reorderPages(notebookId, orderedIds) {
  const current = await listPages(notebookId);
  const byId = new Map(current.map((p) => [p.id, p]));
  await Promise.all(
    orderedIds.map((id, i) => {
      const pg = byId.get(id);
      if (!pg) return null;
      if (pg.index === i) return null;
      return db.put("pages", { ...pg, index: i });
    })
  );
  emit("pages", { notebookId, action: "reorder" });
}

async function refreshPageCount(notebookId) {
  const pages = await db.getAllByIndex("pages", "notebookId", notebookId);
  await updateNotebook(notebookId, { pageCount: pages.length });
}

/* ------------------------------- strokes -------------------------------- */
export async function listStrokes(pageId) {
  const s = await db.getAllByIndex("strokes", "pageId", pageId);
  return s.sort((a, b) => a.ts - b.ts);
}
export async function addStroke(stroke) {
  await db.put("strokes", stroke);
  emit("strokes", { pageId: stroke.pageId, stroke, action: "add" });
  return stroke;
}
export async function addStrokes(list) {
  await db.putMany("strokes", list);
  if (list[0]) emit("strokes", { pageId: list[0].pageId, strokes: list, action: "addMany" });
}
export async function deleteStroke(id, pageId) {
  await db.del("strokes", id);
  emit("strokes", { pageId, strokeId: id, action: "delete" });
}
export async function deleteStrokes(ids, pageId) {
  await db.delMany("strokes", ids);
  emit("strokes", { pageId, strokeIds: ids, action: "deleteMany" });
}
export async function replacePageStrokes(pageId, strokes) {
  const old = await db.getAllByIndex("strokes", "pageId", pageId);
  await db.delMany("strokes", old.map((s) => s.id));
  await db.putMany("strokes", strokes);
  emit("strokes", { pageId, action: "replace" });
}

/* --------------------------- import / export ---------------------------- */
export async function exportNotebook(id) {
  const nb = await db.get("notebooks", id);
  const pages = await listPages(id);
  const out = { format: "inksync", version: 1, exportedAt: now(), notebook: nb, pages: [] };
  for (const p of pages) out.pages.push({ ...p, strokes: await listStrokes(p.id) });
  return out;
}

export async function importNotebook(data) {
  const nb = data.notebook || data;
  const t = now();
  const newNb = { ...nb, id: uid(), name: (nb.name || "Imported") + "", createdAt: t, updatedAt: t, favorite: false, deleted: false };
  await db.put("notebooks", newNb);
  const pages = data.pages || [];
  for (const p of pages) {
    const np = { ...p, id: uid(), notebookId: newNb.id }; delete np.strokes;
    await db.put("pages", np);
    if (p.strokes?.length) await db.putMany("strokes", p.strokes.map((s) => ({ ...s, id: uid(), pageId: np.id })));
  }
  if (!pages.length) await createPage(newNb.id, { sizeKey: nb.pageSizeKey, orientation: nb.orientation, template: nb.defaultTemplate });
  await refreshPageCount(newNb.id);
  emit("notebooks", newNb);
  return newNb;
}

export async function exportAll() {
  const nbs = await listNotebooks();
  const out = { format: "inksync-bundle", version: 1, exportedAt: now(), notebooks: [] };
  for (const nb of nbs) out.notebooks.push(await exportNotebook(nb.id));
  return out;
}

export async function stats() {
  return {
    notebooks: (await db.getAll("notebooks")).filter((n) => !n.deleted).length,
    trashed: (await db.getAll("notebooks")).filter((n) => n.deleted).length,
    pages: await db.count("pages"),
    strokes: await db.count("strokes"),
    folders: await db.count("folders"),
  };
}

export async function emptyTrash() {
  const nbs = (await db.getAll("notebooks")).filter((n) => n.deleted);
  for (const nb of nbs) await deleteNotebook(nb.id, true);
  emit("notebooks", { emptied: true });
}
