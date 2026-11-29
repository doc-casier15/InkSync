// InkSync — application shell / UI controller.
import { icon } from "./icons.js";
import * as store from "./store.js";
import { InkCanvas } from "./canvas.js";
import * as exporters from "./exporters.js";
import { SyncManager } from "./sync.js";

/* ============================== small helpers ============================= */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const el = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const timeAgo = (ts) => {
  const d = Date.now() - ts, m = 60000, h = 3600000, day = 86400000;
  if (d < m) return "just now";
  if (d < h) return `${Math.floor(d / m)}m ago`;
  if (d < day) return `${Math.floor(d / h)}h ago`;
  if (d < 7 * day) return `${Math.floor(d / day)}d ago`;
  return new Date(ts).toLocaleDateString();
};

const PALETTE = ["#16181d", "#5b616e", "#e5484d", "#e8890c", "#ffd43b", "#2f9e6b", "#3b82f6", "#7c5cff", "#e64980", "#0ea5e9", "#ffffff", "#8b5e34"];

/* ================================= state ================================== */
const state = {
  view: "home",
  theme: "dark",
  query: "",
  notebookId: null,
  pageId: null,
  pages: [],
  tool: "pen",
  toolCfg: {},
  padMode: false,
  syncTarget: null,
};
let ink = null;
let settings = {};
let sync = null;
let deviceName = localStorage.getItem("inksync.device") || `InkSync-${Math.floor(Math.random() * 9000 + 1000)}`;
let deferredInstall = null;

/* ================================ init ==================================== */
async function boot() {
  await store.init();
  settings = await store.getSettings();
  state.toolCfg = structuredClone(settings.defaults || {});
  state.tool = state.toolCfg.tool || settings.defaults?.tool || "pen";

  deviceName = localStorage.getItem("inksync.device") || deviceName;
  localStorage.setItem("inksync.device", deviceName);

  applyTheme(resolveTheme(settings.theme));

  buildNav();
  buildToolbar();
  wireTopbar();
  wireWorkspace();
  wireShortcuts();
  wireInstall();

  sync = new SyncManager();
  sync.on(onSyncEvent);

  store.on("notebooks", () => { if (isLibraryView()) renderLibrary(); });
  store.on("folders", () => { if (isLibraryView()) renderLibrary(); });

  renderNav();
  renderLibrary();

  const params = new URLSearchParams(location.search);
  if (params.get("view") === "connected") setView("connected");
  if (params.get("action") === "new-notebook") setTimeout(() => newNotebookDialog(), 300);

  registerSW();
  window.addEventListener("resize", debounce(() => { if (ink && ink.page) ink.fit(); }, 250));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && isLibraryView()) renderLibrary(); });
}

/* ================================ theme =================================== */
function resolveTheme(pref) {
  if (pref === "light" || pref === "dark") return pref;
  return matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}
function applyTheme(theme, persistPref = null) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  meta.content = theme === "dark" ? "#0e1013" : "#f4f5f7";
  document.head.append(meta);
  if (persistPref !== null) store.saveSettings({ theme: persistPref });
  const btn = $("#themeBtn"); if (btn) btn.innerHTML = icon(theme === "dark" ? "sun" : "moon", 18);
  if (ink) { ink.setTheme(theme); }
}
function toggleTheme() { applyTheme(state.theme === "dark" ? "light" : "dark", state.theme === "dark" ? "light" : "dark"); }

/* ================================= nav ==================================== */
const NAV = [
  { id: "home", label: "Home", icon: "home" },
  { id: "recent", label: "Recent", icon: "clock" },
  { id: "notebooks", label: "Notebooks", icon: "book" },
  { id: "folders", label: "Folders", icon: "folder" },
  { id: "favorites", label: "Favorites", icon: "star" },
  { id: "connected", label: "Connected", icon: "wifi" },
  { id: "trash", label: "Trash", icon: "trash" },
  { id: "settings", label: "Settings", icon: "settings" },
];
function buildNav() {
  const nav = $("#nav");
  nav.innerHTML = "";
  nav.append(el(`<div class="nav-group-label">Workspace</div>`));
  NAV.forEach((item, i) => {
    if (item.id === "connected") nav.append(el(`<div class="nav-group-label">Sync</div>`));
    if (item.id === "settings") nav.append(el(`<div class="nav-group-label">System</div>`));
    const b = el(`<button class="nav-item" data-view="${item.id}">${icon(item.icon, 17)}<span>${item.label}</span><span class="count"></span></button>`);
    b.onclick = () => { setView(item.id); closeSidebar(); };
    nav.append(b);
  });
}
async function renderNav() {
  const nbs = (await store.listNotebooks());
  const active = nbs.filter((n) => !n.deleted);
  const counts = {
    notebooks: active.length,
    favorites: active.filter((n) => n.favorite).length,
    trash: nbs.filter((n) => n.deleted).length,
  };
  $$("#nav .nav-item").forEach((b) => {
    const v = b.dataset.view;
    b.classList.toggle("active", v === state.view);
    const c = b.querySelector(".count");
    c.textContent = counts[v] ?? "";
  });
}

function setView(view) {
  state.view = view;
  state.query = ""; $("#searchInput").value = "";
  const isWs = view === "workspace";
  $("#libraryView").classList.toggle("hidden", isWs);
  $("#workspaceView").classList.toggle("hidden", !isWs);
  $("#searchWrap").classList.toggle("hidden", isWs);
  $("#newBtn").classList.toggle("hidden", isWs || !["home", "notebooks", "recent"].includes(view));
  $("#viewTitle").textContent = NAV.find((n) => n.id === view)?.label || "Home";
  renderNav();
  if (isWs) return;
  renderLibrary();
}

const isLibraryView = () => !$("#libraryView").classList.contains("hidden");

/* =============================== topbar =================================== */
function wireTopbar() {
  $("#menuBtn").innerHTML = icon("menu", 20);
  $("#searchIcon").innerHTML = icon("search", 15);
  $("#moreBtn").innerHTML = icon("more", 18);
  $("#newBtn").innerHTML = icon("plus", 16) + "New";
  $("#themeBtn").onclick = toggleTheme;
  $("#menuBtn").onclick = () => $("#sidebar").classList.toggle("open");
  $("#newBtn").onclick = () => newNotebookDialog();
  $("#newNotebookBtn").onclick = () => newNotebookDialog();
  $("#moreBtn").onclick = (e) => openViewMenu(e.currentTarget);
  $("#searchInput").oninput = debounce((e) => { state.query = e.target.value.trim().toLowerCase(); renderLibrary(); }, 180);
}
function closeSidebar() { $("#sidebar").classList.remove("open"); }

/* =============================== library ================================== */
async function renderLibrary() {
  const scroll = $("#libraryScroll");
  $("#viewTitle").textContent = NAV.find((n) => n.id === state.view)?.label || "Home";
  scroll.innerHTML = "";
  if (state.view === "settings") return renderSettingsView(scroll);
  if (state.view === "connected") return renderConnectedView(scroll);

  const nbs = await store.listNotebooks();
  const q = state.query;
  const match = (n) => !q || n.name.toLowerCase().includes(q) || (n.tags || []).some((t) => t.toLowerCase().includes(q));

  if (state.view === "trash") {
    const trashed = nbs.filter((n) => n.deleted).sort((a, b) => b.updatedAt - a.updatedAt);
    if (!trashed.length) return scroll.append(emptyState("trash", "Trash is empty", "Deleted notebooks appear here."));
    scroll.append(sectionHead("Deleted notebooks"));
    const grid = el(`<div class="grid"></div>`);
    trashed.forEach((n) => grid.append(notebookCard(n, { trash: true })));
    scroll.append(grid);
    return;
  }

  if (state.view === "folders") {
    const folders = await store.listFolders();
    const active = nbs.filter((n) => !n.deleted);
    scroll.append(el(`<div class="section-head"><h2>Folders</h2><div class="line"></div>
      <button class="btn sm" id="newFolderBtn">${icon("plus", 14)}New folder</button></div>`));
    const fgrid = el(`<div class="grid small"></div>`);
    folders.forEach((f) => {
      const count = active.filter((n) => n.folderId === f.id).length;
      const c = el(`<div class="card" data-folder="${f.id}"><div class="cover"><span class="ph">${icon("folder", 34)}</span></div>
        <div class="meta"><div class="title">${esc(f.name)}</div><div class="sub">${count} notebook${count === 1 ? "" : "s"}</div></div>
        <button class="fav-btn" data-del-folder title="Delete folder">${icon("trash", 15)}</button></div>`);
      fgrid.append(c);
    });
    scroll.append(fgrid);
    const unfiled = active.filter((n) => !n.folderId);
    if (unfiled.length) { scroll.append(sectionHead("Not in a folder")); const g = el(`<div class="grid"></div>`); unfiled.forEach((n) => g.append(notebookCard(n))); scroll.append(g); }
    $("#newFolderBtn").onclick = newFolderDialog;
    fgrid.onclick = async (e) => {
      const delBtn = e.target.closest("[data-del-folder]");
      const card = e.target.closest("[data-folder]");
      if (delBtn && card) { if (await confirmDialog("Delete folder", "Notebooks inside are kept (moved out of the folder).")) { await store.deleteFolder(card.dataset.folder); renderLibrary(); } return; }
      if (card) { /* open folder: filter view */ toast("Showing notebooks in folder"); }
    };
    return;
  }

  let list = nbs.filter((n) => !n.deleted).filter(match);
  list.sort((a, b) => b.updatedAt - a.updatedAt);
  if (state.view === "favorites") list = list.filter((n) => n.favorite);

  if (q) {
    scroll.append(sectionHead(`Results for “${esc(q)}” (${list.length})`));
    const g = el(`<div class="grid"></div>`); list.forEach((n) => g.append(notebookCard(n))); scroll.append(g);
    if (!list.length) scroll.append(emptyState("search", "No matches", "Try a different search term."));
    return;
  }

  if (state.view === "home") {
    const recent = list.slice(0, 6);
    const favs = list.filter((n) => n.favorite).slice(0, 6);
    scroll.append(el(`<div class="page-head" style="margin-bottom:24px">
        <div style="font-size:22px;font-weight:700;letter-spacing:-0.02em">Welcome back</div>
        <div style="color:var(--text-2);margin-top:4px">Your digital notebook workspace.</div></div>`));
    if (favs.length) { scroll.append(sectionHead("Favorites")); const g = el(`<div class="grid"></div>`); favs.forEach((n) => g.append(notebookCard(n))); scroll.append(g); }
    scroll.append(sectionHead("Recent"));
    const gr = el(`<div class="grid"></div>`);
    gr.append(addCard());
    recent.forEach((n) => gr.append(notebookCard(n)));
    scroll.append(gr);
    return;
  }

  // notebooks / recent
  scroll.append(sectionHead(state.view === "recent" ? "Recently updated" : "All notebooks"));
  const grid = el(`<div class="grid"></div>`);
  grid.append(addCard());
  list.forEach((n) => grid.append(notebookCard(n)));
  scroll.append(grid);
  if (!list.length) scroll.append(emptyState("book", "No notebooks yet", "Create your first notebook to start writing."));
}

function sectionHead(title) {
  return el(`<div class="section-head"><h2>${title}</h2><div class="line"></div></div>`);
}
function emptyState(iconName, title, sub) {
  return el(`<div class="empty">${icon(iconName, 44)}<h3>${esc(title)}</h3><p>${esc(sub)}</p></div>`);
}
function addCard() {
  const c = el(`<button class="card add"><div class="inner">${icon("plus", 26)}<span>New notebook</span></div></button>`);
  c.onclick = () => newNotebookCardDialog();
  return c;
}
function notebookCard(nb, { trash = false } = {}) {
  const cover = `background:linear-gradient(150deg, hsl(${hashHue(nb.id)} 62% 56%), hsl(${(hashHue(nb.id) + 40) % 360} 62% 46%))`;
  const card = el(`<div class="card" data-nb="${nb.id}">
      <div class="cover" style="${cover}"><canvas class="cover-canvas" data-nb="${nb.id}"></canvas></div>
      <div class="meta">
        <div class="title">${esc(nb.name)}</div>
        <div class="sub"><span>${nb.pageCount || 0} page${(nb.pageCount || 0) === 1 ? "" : "s"}</span> · <span>${timeAgo(nb.updatedAt)}</span></div>
      </div>
      ${trash
        ? `<button class="fav-btn on" data-restore title="Restore">${icon("refresh", 15)}</button>`
        : `<button class="fav-btn ${nb.favorite ? "on" : ""}" data-fav title="Favorite">${icon("star", 15)}</button>`}
    </div>`);
  if (!trash) {
    const cv = card.querySelector("canvas");
    coverObserver.observe(cv);
  }
  card.onclick = async (e) => {
    const favBtn = e.target.closest("[data-fav]");
    const restoreBtn = e.target.closest("[data-restore]");
    if (favBtn) { e.stopPropagation(); await store.updateNotebook(nb.id, { favorite: !nb.favorite }); renderNav(); renderLibrary(); return; }
    if (restoreBtn) { e.stopPropagation(); await store.updateNotebook(nb.id, { deleted: false }); renderNav(); renderLibrary(); return; }
    if (trash) return openTrashMenu(nb, card);
    openNotebook(nb.id);
  };
  return card;
}
function hashHue(str) { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360; return h; }

const coverObserver = new IntersectionObserver((entries) => {
  entries.forEach((en) => { if (en.isIntersecting) { coverObserver.unobserve(en.target); renderCover(en.target); } });
}, { rootMargin: "200px" });

async function renderCover(canvas) {
  const nbId = canvas.dataset.nb;
  try {
    const pages = await store.listPages(nbId);
    if (!pages.length) { canvas.remove(); return; }
    const page = pages[0];
    const strokes = await store.listStrokes(page.id);
    if (!strokes.length) { canvas.remove(); return; }
    const src = InkCanvas.renderPage(page, strokes, 0.5, { theme: state.theme });
    canvas.width = 400; canvas.height = 300;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = state.theme === "dark" ? "#1e2126" : "#ffffff";
    ctx.fillRect(0, 0, 400, 300);
    const s = Math.min((400 * 0.82) / src.width, (300 * 0.82) / src.height);
    const w = src.width * s, h = src.height * s;
    ctx.drawImage(src, (400 - w) / 2, (300 - h) / 2, w, h);
  } catch { canvas.remove(); }
}

function openTrashMenu(nb, card) {
  const menu = el(`<div class="pop">
    <button class="menu-item" data-a="restore">${icon("refresh", 16)}Restore</button>
    <button class="menu-item danger" data-a="purge">${icon("trash", 16)}Delete forever</button></div>`);
  const close = popover(card, menu);
  menu.onclick = async (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (a === "restore") { await store.updateNotebook(nb.id, { deleted: false }); }
    if (a === "purge") { if (await confirmDialog("Delete forever?", `“${nb.name}” and all its pages will be permanently removed.`)) await store.deleteNotebook(nb.id, true); }
    close(); renderNav(); renderLibrary();
  };
}

/* ============================== dialogs ================================== */
function openViewMenu(anchor) {
  const menu = el(`<div class="pop" style="min-width:230px">
    <button class="menu-item" data-a="nb">${icon("book", 16)}New notebook</button>
    <button class="menu-item" data-a="folder">${icon("folder", 16)}New folder</button>
    <button class="menu-item" data-a="import">${icon("upload", 16)}Import…</button>
    <button class="menu-item" data-a="exportall">${icon("download", 16)}Export all data</button>
    <button class="menu-item" data-a="trash">${icon("trash", 16)}Empty trash</button>
    <button class="menu-item" data-a="install">${icon("download", 16)}Install app</button>
    <button class="menu-item" data-a="about">${icon("info", 16)}About InkSync</button></div>`);
  const close = popover(anchor, menu);
  menu.onclick = async (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return; close();
    if (a === "nb") newNotebookDialog();
    if (a === "folder") newFolderDialog();
    if (a === "import") importDialog();
    if (a === "exportall") exporters.downloadJSON(await store.exportAll(), "InkSync-backup.inksync.json");
    if (a === "trash") { if (await confirmDialog("Empty trash?", "All notebooks in the trash will be permanently deleted.")) { await store.emptyTrash(); renderNav(); renderLibrary(); toast("Trash emptied"); } }
    if (a === "install") installApp();
    if (a === "about") aboutDialog();
  };
}

function newNotebookCardDialog() {
  const d = el(`<div>
    <h3>New notebook</h3>
    <div class="field"><label>Name</label><input id="nbName" placeholder="Untitled Notebook" autofocus></div>
    <div class="field"><label>Page size</label><select id="nbSize">${Object.keys(store.PAGE_SIZES).map((k) => `<option value="${k}" ${k === "A4" ? "selected" : ""}>${k}</option>`).join("")}</select></div>
    <div class="field"><label>Template</label><div class="template-grid" id="tmplGrid"></div></div>
    <div class="modal-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-ok>Create</button></div></div>`);
  let template = "ruled";
  const grid = d.querySelector("#tmplGrid");
  store.TEMPLATES.forEach((t) => {
    const o = el(`<div class="template-opt ${t === template ? "active" : ""}" data-t="${t}"><canvas></canvas></div>`);
    grid.append(o); drawTemplatePreview(o.querySelector("canvas"), t);
    o.onclick = () => { template = t; $$(".template-opt", grid).forEach((n) => n.classList.toggle("active", n.dataset.t === t)); };
  });
  const modal = openModal(d);
  d.querySelector("[data-cancel]").onclick = modal.close;
  d.querySelector("[data-ok]").onclick = async () => {
    const name = d.querySelector("#nbName").value.trim() || "Untitled Notebook";
    const sizeKey = d.querySelector("#nbSize").value;
    modal.close();
    const nb = await store.createNotebook({ name, sizeKey, template });
    renderNav(); renderLibrary(); openNotebook(nb.id);
  };
}
function newNotebookDialog() { newNotebookCardDialog(); }

function newFolderDialog() {
  const d = el(`<div><h3>New folder</h3>
    <div class="field"><label>Folder name</label><input id="fName" placeholder="Folder" autofocus></div>
    <div class="modal-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-ok>Create</button></div></div>`);
  const modal = openModal(d);
  d.querySelector("[data-cancel]").onclick = modal.close;
  d.querySelector("[data-ok]").onclick = async () => { await store.createFolder(d.querySelector("#fName").value || "Folder"); modal.close(); renderLibrary(); toast("Folder created"); };
}

function confirmDialog(title, message, okLabel = "Delete") {
  return new Promise((resolve) => {
    const d = el(`<div><h3>${esc(title)}</h3><p>${esc(message)}</p>
      <div class="modal-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary danger-solid" data-ok style="background:var(--danger)">${esc(okLabel)}</button></div></div>`);
    const modal = openModal(d);
    d.querySelector("[data-cancel]").onclick = () => { modal.close(); resolve(false); };
    d.querySelector("[data-ok]").onclick = () => { modal.close(); resolve(true); };
  });
}

function aboutDialog() {
  const d = el(`<div><h3>InkSync</h3>
    <p>A premium digital handwritten notebook with real-time handwriting sync.<br>Built as an offline-first, installable PWA.</p>
    <div class="set-row"><div class="lbl"><div class="t">Version</div><div class="d">0.1.0 — Foundation MVP</div></div></div>
    <div class="set-row"><div class="lbl"><div class="t">Storage</div><div class="d">IndexedDB (local) + WebSocket relay (optional)</div></div></div>
    <div class="modal-actions"><button class="btn primary" data-ok>Close</button></div></div>`);
  const modal = openModal(d); d.querySelector("[data-ok]").onclick = modal.close;
}

/* =============================== modal / pop ============================== */
function openModal(node) {
  const scrim = el(`<div class="scrim"></div>`);
  const box = el(`<div class="modal"></div>`);
  box.append(node); scrim.append(box); $("#modalLayer").append(scrim);
  const close = () => { scrim.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  scrim.addEventListener("mousedown", (e) => { if (e.target === scrim) close(); });
  setTimeout(() => box.querySelector("[autofocus]")?.focus(), 40);
  return { close, box };
}

function popover(anchor, node) {
  const layer = $("#popLayer");
  layer.innerHTML = ""; layer.append(node);
  const r = anchor.getBoundingClientRect();
  const pw = node.offsetWidth || 220, ph = node.offsetHeight || 200;
  let left = r.right - pw, top = r.bottom + 8;
  if (left < 8) left = 8;
  if (top + ph > innerHeight - 8) top = Math.max(8, r.top - ph - 8);
  node.style.left = `${clamp(left, 8, innerWidth - pw - 8)}px`;
  node.style.top = `${top}px`;
  const onDoc = (e) => { if (!node.contains(e.target) && e.target !== anchor) cleanup(); };
  const onKey = (e) => { if (e.key === "Escape") cleanup(); };
  const cleanup = () => { node.remove(); document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  setTimeout(() => { document.addEventListener("mousedown", onDoc); document.addEventListener("keydown", onKey); }, 0);
  return cleanup;
}

function toast(msg, iconName = "check") {
  const t = el(`<div class="toast">${icon(iconName, 15)}<span>${esc(msg)}</span></div>`);
  $("#toasts").append(t);
  setTimeout(() => { t.style.transition = "opacity .3s"; t.style.opacity = "0"; setTimeout(() => t.remove(), 300); }, 2200);
}

/* ============================ workspace / canvas ========================== */
function wireWorkspace() {
  $("#wsBack").innerHTML = icon("back", 18);
  $("#wsBack").onclick = () => { if (state.padMode) setPadMode(false, false); setView("home"); };
  $("#padModeBtn").innerHTML = icon("fit", 18);
  $("#padModeBtn").onclick = togglePadMode;
  $("#padModeBtn").title = "Writing-pad mode";
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(debounce(() => {
      if (state.view === "workspace" && ink?.page) fitPage();
    }, 100));
    observer.observe($("#stage"));
  }
  $("#wsMore").innerHTML = icon("more", 18);
  $("#wsMore").onclick = (e) => openWorkspaceMenu(e.currentTarget);
  $("#zoomIn").innerHTML = icon("plus", 16);
  $("#zoomOut").innerHTML = icon("minus", 16);
  $("#zoomFit").innerHTML = icon("fit", 16);
  $("#zoomIn").onclick = () => { ink.setZoom(ink.getZoom() * 1.2); updateZoomLabel(); };
  $("#zoomOut").onclick = () => { ink.setZoom(ink.getZoom() / 1.2); updateZoomLabel(); };
  $("#zoomFit").onclick = fitPage;
  $("#wsTitle").addEventListener("change", async () => { if (state.notebookId) await store.updateNotebook(state.notebookId, { name: $("#wsTitle").value.trim() || "Untitled" }); });
}
function updateZoomLabel() { $("#zoomVal").textContent = Math.round((ink?.getZoom() || 1) * 100) + "%"; }
function fitPage() { ink.fit(); updateZoomLabel(); }
function togglePadMode() {
  setPadMode(!state.padMode);
}
function setPadMode(enabled, notify = true) {
  state.padMode = enabled;
  document.body.classList.toggle("pad-mode", state.padMode);
  $("#padModeBtn").title = state.padMode ? "Exit writing-pad mode" : "Writing-pad mode";
  $("#padModeBtn").setAttribute("aria-pressed", String(state.padMode));
  if (notify) toast(state.padMode ? "Writing-pad mode — distraction free" : "Full workspace restored", "pen");
  setTimeout(() => { if (ink.page) fitPage(); }, 60);
}

function ensureInk() {
  if (ink) return ink;
  ink = new InkCanvas($("#canvas"), $("#stage"), $("#canvasWrap"), {
    onCommit: handleCommit,
    onErase: handleErase,
    onProgress: handleProgress,
    onText: (pos) => openTextEditor(pos),
    onHistory: (u, r) => { $("#toolbar").querySelector('[data-tool="undo"]')?.toggleAttribute("disabled", !u); $("#toolbar").querySelector('[data-tool="redo"]')?.toggleAttribute("disabled", !r); },
  });
  ink.onZoom = updateZoomLabel;
  return ink;
}

async function openNotebook(id) {
  state.notebookId = id;
  const nb = await store.getNotebook(id);
  if (!nb) { toast("Notebook not found", "info"); setView("home"); return; }
  _nbCache = nb;
  state.pages = await store.listPages(id);
  if (!state.pages.length) { await store.createPage(id); state.pages = await store.listPages(id); }
  $("#wsTitle").value = nb.name;
  setView("workspace");
  if (window.matchMedia("(max-width: 560px)").matches) setPadMode(true, false);
  ensureInk();
  ink.setTheme(state.theme);
  await loadPage(state.pages[0].id);
  await renderPageRail();
  setSaveStatus("saved");
  if (sync?.room) $("#connPill").classList.remove("hidden");
  setTimeout(fitPage, 60);
}

async function loadPage(pageId) {
  const page = await store.getPage(pageId);
  if (!page) return;
  state.pageId = pageId;
  const strokes = await store.listStrokes(pageId);
  ensureInk();
  ink.setTool(state.tool);
  ink.setConfig(cfgFor(state.tool));
  await ink.loadPage(page, strokes);
  $$("#pageRail .thumb").forEach((t) => t.classList.toggle("active", t.dataset.page === pageId));
  updateZoomLabel();
  sendSyncPageContext();
}

function cfgFor(tool) {
  const base = state.toolCfg.pen || { color: "#16181d", width: 2.4, opacity: 1 };
  if (tool === "text") state.toolCfg.text ||= { ...base, fontSize: 28 };
  const c = state.toolCfg[tool] || base;
  return c;
}
function currentCfg() { return state.toolCfg[state.tool] || state.toolCfg.pen; }

async function renderPageRail() {
  const rail = $("#pageRail");
  rail.innerHTML = "";
  const nb = await store.getNotebook(state.notebookId);
  for (const p of state.pages) {
    const t = el(`<div class="thumb ${p.id === state.pageId ? "active" : ""}" data-page="${p.id}">
      <canvas></canvas><span class="idx">${p.index + 1}</span>
      <button class="del" title="Delete page">${icon("x", 12)}</button></div>`);
    rail.append(t);
    const strokes = await store.listStrokes(p.id);
    const src = InkCanvas.renderPage(p, strokes, 0.45, { theme: state.theme });
    const cv = t.querySelector("canvas");
    cv.width = 220; cv.height = Math.round(220 * (p.height / p.width));
    const ctx = cv.getContext("2d");
    ctx.fillStyle = p.bgColor || (state.theme === "dark" ? "#1e2126" : "#ffffff");
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(src, 0, 0, cv.width, cv.height);
  }
  const add = el(`<button class="rail-add" id="railAdd" title="Add page">${icon("plus", 20)}</button>`);
  rail.append(add);
  rail.onclick = async (e) => {
    const delBtn = e.target.closest(".del");
    const thumb = e.target.closest(".thumb");
    if (delBtn && thumb) {
      if (state.pages.length === 1) { toast("A notebook needs at least one page", "info"); return; }
      if (await confirmDialog("Delete page?", `Page ${state.pages.find((x) => x.id === thumb.dataset.page).index + 1} will be removed.`)) {
        await store.deletePage(thumb.dataset.page);
        state.pages = await store.listPages(state.notebookId);
        await loadPage(state.pages[Math.max(0, state.pages.findIndex((x) => x.id === state.pageId))].id);
        await renderPageRail();
      }
      return;
    }
    if (e.target.closest("#railAdd")) { await addPage(); return; }
    if (thumb && thumb.dataset.page !== state.pageId) await loadPage(thumb.dataset.page);
  };
}

async function addPage() {
  const nb = await store.getNotebook(state.notebookId);
  const at = state.pages.findIndex((p) => p.id === state.pageId) + 1;
  const p = await store.createPage(state.notebookId, { sizeKey: nb.pageSizeKey, orientation: nb.orientation, template: nb.defaultTemplate, at });
  state.pages = await store.listPages(state.notebookId);
  await loadPage(p.id);
  await renderPageRail();
}

/* ------------------------------- commit/save ----------------------------- */
let saveTimer = null;
function setSaveStatus(s) {
  const pill = $("#savePill"); if (!pill) return;
  pill.className = "pill " + (s === "saved" ? "ok" : s === "saving" ? "warn" : "err");
  pill.querySelector(".txt").textContent = s === "saved" ? "Saved" : s === "saving" ? "Saving…" : "Error";
}
const touchNotebook = debounce(() => { if (state.notebookId) store.updateNotebook(state.notebookId, {}); }, 1500);

async function handleCommit(stroke, meta) {
  if (!state.pageId) return;
  if (stroke) { partialCursorId = null; partialCursor = 0; }
  setSaveStatus("saving");
  try {
    if (!stroke && meta?.model) {
      await store.replacePageStrokes(state.pageId, ink.strokes);
      if (sync?.role !== "phone" || state.syncTarget) {
        sync?.send({ t: "replace", pageId: syncPageId(), strokes: ink.strokes.map(toRoomStroke) });
      }
    } else {
      await store.addStroke(stroke);
      if (sync?.role !== "phone" || state.syncTarget) sync?.send({ t: "stroke", stroke: toRoomStroke(stroke) });
      touchNotebook();
    }
    setSaveStatus("saved");
  } catch (e) { console.error(e); setSaveStatus("error"); }
}
async function handleErase(strokes) {
  if (!state.pageId || !strokes?.length) return;
  const ids = strokes.map((s) => s.id);
  setSaveStatus("saving");
  await store.deleteStrokes(ids, state.pageId);
  if (sync?.role !== "phone" || state.syncTarget) sync?.send({ t: "erase", pageId: syncPageId(), ids });
  setSaveStatus("saved");
}
let lastPartial = 0;
let partialCursorId = null;
let partialCursor = 0;
let remotePartial = null;
function handleProgress(stroke) {
  const now = performance.now();
  if (now - lastPartial < 45) return;
  lastPartial = now;
  if (sync?.role === "phone" && !state.syncTarget) return;
  if (partialCursorId !== stroke.id) { partialCursorId = stroke.id; partialCursor = 0; }
  const offset = partialCursor;
  const points = stroke.points.slice(offset);
  if (!points.length) return;
  partialCursor = stroke.points.length;
  sync?.send({ t: "partial", offset, stroke: toRoomStroke({ ...stroke, points }) });
}

/* =============================== toolbar ================================= */
const TOOLS = [
  { id: "pen", icon: "pen", label: "Pen" },
  { id: "pencil", icon: "pencil", label: "Pencil" },
  { id: "brush", icon: "brush", label: "Brush" },
  { id: "highlighter", icon: "highlighter", label: "Highlighter" },
  { id: "text", icon: "text", label: "Add text" },
  { id: "eraser", icon: "eraser", label: "Eraser" },
  { id: "pan", icon: "move", label: "Pan / move" },
];
function buildToolbar() {
  const tb = $("#toolbar");
  tb.innerHTML = "";
  TOOLS.forEach((t) => {
    const b = el(`<button class="tool-btn" data-tool="${t.id}" title="${t.label}">${icon(t.icon, 20)}</button>`);
    b.onclick = () => selectTool(t.id);
    tb.append(b);
  });
  tb.append(el(`<div class="tool-sep"></div>`));
  // size control
  const sizeBtn = el(`<button class="tool-btn" data-tool="size" title="Stroke width">${icon("layers", 20)}</button>`);
  sizeBtn.onclick = (e) => openSizePop(e.currentTarget);
  tb.append(sizeBtn);
  // colour control
  const colorBtn = el(`<button class="color-swatch" id="colorBtn" title="Colour"></button>`);
  colorBtn.onclick = (e) => openColorPop(e.currentTarget);
  tb.append(colorBtn);
  tb.append(el(`<div class="tool-sep"></div>`));
  const undo = el(`<button class="tool-btn" data-tool="undo" title="Undo (Ctrl+Z)">${icon("undo", 20)}</button>`);
  undo.onclick = () => ink.undo();
  const redo = el(`<button class="tool-btn" data-tool="redo" title="Redo (Ctrl+Y)">${icon("redo", 20)}</button>`);
  redo.onclick = () => ink.redo();
  tb.append(undo, redo);
  tb.append(el(`<div class="tool-sep"></div>`));
  const clear = el(`<button class="tool-btn" data-tool="clear" title="Clear page">${icon("trash", 20)}</button>`);
  clear.onclick = async () => { if (ink.strokes.length && await confirmDialog("Clear page?", "All strokes on this page will be removed (undoable).", "Clear")) ink.clear(); };
  tb.append(clear);

  selectTool(state.tool);
}
function selectTool(id) {
  state.tool = id;
  $$("#toolbar .tool-btn").forEach((b) => b.classList.toggle("active", b.dataset.tool === id));
  if (ink) { ink.setTool(id); if (id !== "eraser" && id !== "pan") ink.setConfig(cfgFor(id)); ink.setConfig(currentCfg()); }
  updateColorSwatch();
  const saved = settings.defaults || (settings.defaults = {});
  saved.tool = id; store.saveSettings({ defaults: { tool: id } });
}
function updateColorSwatch() {
  const sw = $("#colorBtn"); if (!sw) return;
  const c = currentCfg();
  sw.style.background = state.tool === "eraser" || state.tool === "pan" ? "var(--surface-2)" : c.color;
  sw.innerHTML = state.tool === "eraser" ? icon("eraser", 15) : "";
}
function openSizePop(anchor) {
  const cfg = currentCfg();
  const isText = state.tool === "text";
  const value = isText ? (cfg.fontSize || 28) : cfg.width;
  const sizes = isText ? [14, 18, 24, 32, 44] : [1, 2, 3.5, 6, 10];
  const pop = el(`<div class="pop"><h4>${isText ? "Text size" : "Pen width"}</h4>
    <div style="display:flex;gap:6px;justify-content:space-between;margin-bottom:12px" id="sizeRow">
      ${sizes.map((s) => `<button class="size-dot ${Math.abs(value - s) < 0.6 ? "active" : ""}" data-s="${s}" title="${s}"><span style="width:${clamp(s, 3, 20)}px;height:${clamp(s, 3, 20)}px"></span></button>`).join("")}
    </div>
    <input type="range" min="${isText ? 10 : 0.5}" max="${isText ? 72 : 16}" step="${isText ? 1 : 0.5}" value="${value}" id="widthRange">
    <div style="text-align:right;font-size:12px;color:var(--text-3);margin:2px 0 12px" id="widthVal">${value}${isText ? " px" : " px"}</div>
    <h4>Opacity</h4>
    <input type="range" min="0.1" max="1" step="0.05" value="${cfg.opacity}" id="opRange">
    <div style="text-align:right;font-size:12px;color:var(--text-3);margin-top:2px" id="opVal">${Math.round(cfg.opacity * 100)}%</div>
  </div>`);
  const close = popover(anchor, pop);
  const setSize = (size) => {
    if (isText) cfg.fontSize = size;
    else { cfg.width = size; ink.setConfig({ width: size }); }
    pop.querySelector("#widthRange").value = size;
    pop.querySelector("#widthVal").textContent = `${size} px`;
    $$(".size-dot", pop).forEach((n) => n.classList.toggle("active", +n.dataset.s === size));
    persistDefault();
  };
  pop.querySelector("#sizeRow").onclick = (e) => { const b = e.target.closest("[data-s]"); if (b) setSize(+b.dataset.s); };
  pop.querySelector("#widthRange").oninput = (e) => setSize(+e.target.value);
  const r = pop.querySelector("#opRange");
  r.oninput = () => { cfg.opacity = +r.value; pop.querySelector("#opVal").textContent = Math.round(r.value * 100) + "%"; ink.setConfig({ opacity: cfg.opacity }); persistDefault(); };
}
function openColorPop(anchor) {
  if (state.tool === "eraser" || state.tool === "pan") { toast("Colour applies to ink tools", "info"); return; }
  const cfg = currentCfg();
  const pop = el(`<div class="pop"><h4>Colour</h4>
    <div class="grid-swatches">${PALETTE.map((c) => `<button data-c="${c}" style="background:${c}" class="${c === cfg.color ? "active" : ""}"></button>`).join("")}</div>
    <div class="row"><label>Custom</label><input type="color" id="customC" value="${cfg.color}" style="width:44px;height:28px;padding:0;border:none;background:none"></div>
  </div>`);
  popover(anchor, pop);
  pop.onclick = (e) => { const b = e.target.closest("[data-c]"); if (!b) return; cfg.color = b.dataset.c; ink.setConfig({ color: cfg.color }); updateColorSwatch(); persistDefault(); $$(".grid-swatches button", pop).forEach((n) => n.classList.toggle("active", n === b)); };
  pop.querySelector("#customC").oninput = (e) => { cfg.color = e.target.value; ink.setConfig({ color: cfg.color }); updateColorSwatch(); persistDefault(); };
}
function openTextEditor(pos) {
  const cfg = cfgFor("text");
  const size = clamp(cfg.fontSize || 28, 10, 72);
  const d = el(`<div><h3>Add text</h3>
    <div class="field"><label for="textValue">Text</label><textarea id="textValue" rows="4" placeholder="Type on your page…" autofocus></textarea></div>
    <div class="field"><label for="textSize">Size <span id="textSizeVal">${size}px</span></label><input id="textSize" type="range" min="10" max="72" step="1" value="${size}"></div>
    <div class="field"><label for="textColor">Color</label><input id="textColor" type="color" value="${cfg.color}"></div>
    <div class="modal-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-ok>Insert text</button></div></div>`);
  const modal = openModal(d);
  const range = d.querySelector("#textSize");
  range.oninput = () => { cfg.fontSize = +range.value; d.querySelector("#textSizeVal").textContent = `${range.value}px`; };
  d.querySelector("#textColor").oninput = (e) => { cfg.color = e.target.value; };
  d.querySelector("[data-cancel]").onclick = modal.close;
  d.querySelector("[data-ok]").onclick = () => {
    const text = d.querySelector("#textValue").value.trim();
    if (!text) { toast("Type something first", "info"); return; }
    cfg.fontSize = +range.value;
    state.toolCfg.text = cfg;
    ink.addText({
      id: store.uid(), pageId: state.pageId, tool: "text",
      text, x: pos.x, y: pos.y, fontSize: cfg.fontSize,
      fontFamily: "Arial, sans-serif", color: cfg.color,
      width: cfg.fontSize, opacity: cfg.opacity, points: [], ts: Date.now(),
    });
    persistDefault();
    updateColorSwatch();
    modal.close();
  };
}
function persistDefault() {
  settings.defaults = { ...(settings.defaults || {}), ...state.toolCfg, tool: state.tool };
  store.saveSettings({ defaults: settings.defaults });
}

/* ========================= workspace menu ================================ */
function openWorkspaceMenu(anchor) {
  const nb = nb_current();
  const menu = el(`<div class="pop">
    <button class="menu-item" data-a="page">${icon("plus", 16)}Add page</button>
    <button class="menu-item" data-a="settings">${icon("page", 16)}Page setup…</button>
    <div class="tool-sep" style="margin:6px 4px"></div>
    <button class="menu-item" data-a="png">${icon("image", 16)}Export page as PNG</button>
    <button class="menu-item" data-a="jpeg">${icon("image", 16)}Export page as JPEG</button>
    <button class="menu-item" data-a="pdf">${icon("file", 16)}Export notebook as PDF</button>
    <button class="menu-item" data-a="native">${icon("download", 16)}Export notebook (.inksync)</button>
    <div class="tool-sep" style="margin:6px 4px"></div>
    <button class="menu-item" data-a="import">${icon("upload", 16)}Import file…</button>
    <button class="menu-item" data-a="rename">${icon("edit", 16)}Rename notebook</button>
    <button class="menu-item" data-a="duplicate">${icon("copy", 16)}Duplicate notebook</button>
    <button class="menu-item danger" data-a="delete">${icon("trash", 16)}Delete notebook</button></div>`);
  const close = popover(anchor, menu);
  menu.onclick = async (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return; close();
    if (a === "page") addPage();
    if (a === "settings") pageSetupDialog();
    if (a === "png") exporters.downloadDataURL(ink.toCanvas(2).toDataURL("image/png"), `${nb?.name || "page"}.png`);
    if (a === "jpeg") exporters.downloadDataURL(ink.toCanvas(2).toDataURL("image/jpeg", 0.92), `${nb?.name || "page"}.jpg`);
    if (a === "pdf") await exportNotebookPDF();
    if (a === "native") { const data = await store.exportNotebook(state.notebookId); exporters.exportNotebookNative(data, nb?.name || "notebook"); }
    if (a === "import") importDialog(true);
    if (a === "rename") renameNotebookDialog();
    if (a === "duplicate") { const c = await store.duplicateNotebook(state.notebookId); toast("Notebook duplicated"); setView("home"); }
    if (a === "delete") { if (await confirmDialog("Move to trash?", `“${nb?.name}” will be moved to the trash.`)) { await store.deleteNotebook(state.notebookId); renderNav(); setView("home"); toast("Moved to trash"); } }
  };
}
let _nbCache = null;
function nb_current() { return _nbCache; }

async function exportNotebookPDF() {
  const nb = await store.getNotebook(state.notebookId);
  const pages = await store.listPages(state.notebookId);
  const withStrokes = [];
  for (const p of pages) withStrokes.push({ page: p, strokes: await store.listStrokes(p.id) });
  exporters.exportNotebookPDF(nb, withStrokes, state.theme, nb.name);
  toast("PDF exported");
}

function pageSetupDialog() {
  const page = ink.page;
  const d = el(`<div><h3>Page setup</h3>
    <div class="field"><label>Template</label><div class="template-grid" id="pgTmpl"></div></div>
    <div class="field"><label>Size</label><select id="pgSize">${Object.keys(store.PAGE_SIZES).map((k) => `<option ${k === page.sizeKey ? "selected" : ""}>${k}</option>`).join("")}</select></div>
    <div class="field"><label>Orientation</label>
      <div class="seg" id="pgOrient"><button data-o="portrait" class="${page.orientation === "portrait" ? "active" : ""}">Portrait</button><button data-o="landscape" class="${page.orientation === "landscape" ? "active" : ""}">Landscape</button></div></div>
    <div class="modal-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-ok>Apply to page</button></div></div>`);
  let template = page.template, orientation = page.orientation, sizeKey = page.sizeKey;
  const grid = d.querySelector("#pgTmpl");
  store.TEMPLATES.forEach((t) => {
    const o = el(`<div class="template-opt ${t === template ? "active" : ""}" data-t="${t}"><canvas></canvas></div>`);
    grid.append(o); drawTemplatePreview(o.querySelector("canvas"), t);
    o.onclick = () => { template = t; $$(".template-opt", grid).forEach((n) => n.classList.toggle("active", n.dataset.t === t)); };
  });
  d.querySelector("#pgOrient").onclick = (e) => { const b = e.target.closest("[data-o]"); if (!b) return; orientation = b.dataset.o; $$("#pgOrient button", d).forEach((n) => n.classList.toggle("active", n === b)); };
  d.querySelector("#pgSize").onchange = (e) => { sizeKey = e.target.value; };
  const modal = openModal(d);
  d.querySelector("[data-cancel]").onclick = modal.close;
  d.querySelector("[data-ok]").onclick = async () => {
    const dims = store.pageDims(sizeKey, orientation);
    await store.updatePage(page.id, { template, sizeKey, orientation, ...dims });
    modal.close();
    state.pages = await store.listPages(state.notebookId);
    await loadPage(page.id);
    await renderPageRail();
    toast("Page updated");
  };
}

function renameNotebookDialog() {
  const d = el(`<div><h3>Rename notebook</h3>
    <div class="field"><label>Name</label><input id="rn" value="${esc($("#wsTitle").value)}" autofocus></div>
    <div class="modal-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-ok>Rename</button></div></div>`);
  const modal = openModal(d);
  d.querySelector("[data-cancel]").onclick = modal.close;
  d.querySelector("[data-ok]").onclick = async () => { await store.updateNotebook(state.notebookId, { name: d.querySelector("#rn").value || "Untitled" }); $("#wsTitle").value = d.querySelector("#rn").value; modal.close(); };
}

function drawTemplatePreview(canvas, template) {
  canvas.width = 120; canvas.height = 160;
  const c = canvas.getContext("2d");
  c.fillStyle = state.theme === "dark" ? "#1e2126" : "#ffffff";
  c.fillRect(0, 0, 120, 160);
  c.strokeStyle = state.theme === "dark" ? "rgba(255,255,255,0.18)" : "rgba(20,24,32,0.18)";
  c.fillStyle = c.strokeStyle; c.lineWidth = 1;
  const W = 120, H = 160;
  if (template === "ruled") { for (let y = 20; y < H; y += 14) { c.beginPath(); c.moveTo(12, y); c.lineTo(W - 12, y); c.stroke(); } }
  else if (template.startsWith("grid")) { const g = template === "grid-small" ? 8 : template === "grid-large" ? 22 : 13; for (let x = g; x < W; x += g) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); } for (let y = g; y < H; y += g) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); } }
  else if (template === "dotted") { for (let x = 10; x < W; x += 12) for (let y = 10; y < H; y += 12) { c.beginPath(); c.arc(x, y, 1, 0, 7); c.fill(); } }
  else if (template === "graph") { for (let x = 6; x < W; x += 6) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); } for (let y = 6; y < H; y += 6) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); } }
}

/* ============================== import =================================== */
function importDialog(intoNotebook = false) {
  const d = el(`<div><h3>Import</h3>
    <p>Supported: InkSync (.inksync.json), PNG / JPEG images (added as a page background).</p>
    <input type="file" id="impFile" accept=".json,.inksync,image/*" style="width:100%">
    <div class="modal-actions"><button class="btn" data-cancel>Cancel</button></div></div>`);
  const modal = openModal(d);
  d.querySelector("[data-cancel]").onclick = modal.close;
  d.querySelector("#impFile").onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const parsed = await exporters.readImportFile(file);
      modal.close();
      if (parsed.type === "bundle") { for (const nb of parsed.data.notebooks) await store.importNotebook(nb); toast("Bundle imported"); }
      else if (parsed.type === "notebook") { const nb = await store.importNotebook(parsed.data); toast("Notebook imported"); renderNav(); openNotebook(nb.id); return; }
      else if (parsed.type === "image") { await importImageAsPage(parsed.dataURL, parsed.name, intoNotebook); }
      else if (parsed.type === "pdf") { toast("PDF import needs pdf.js — planned for the import phase", "info"); return; }
      renderNav(); renderLibrary();
    } catch (err) { console.error(err); toast("Import failed: " + err.message, "info"); }
  };
}
async function importImageAsPage(dataURL, name, intoNotebook) {
  const img = await exporters.loadImage(dataURL);
  let nbId = state.notebookId;
  if (!intoNotebook || !nbId) { const nb = await store.createNotebook({ name: name.replace(/\.[^.]+$/, ""), template: "blank" }); nbId = nb.id; }
  const ratio = img.width / img.height;
  const base = store.pageDims("A4", ratio < 1 ? "portrait" : "landscape");
  const p = await store.createPage(nbId, { template: "blank", ...base });
  await store.updatePage(p.id, { backdropSrc: dataURL });
  toast("Image imported as a page");
  renderNav(); openNotebook(nbId);
}

/* =============================== settings ================================ */
async function renderSettingsView(scroll) {
  const st = await store.stats();
  const s = await store.getSettings();
  const pref = s.theme || "system";
  scroll.innerHTML = "";
  const wrap = el(`<div class="settings-wrap"></div>`);

  wrap.append(el(`<div class="set-group"><h3>Appearance</h3>
    <div class="set-row"><div class="lbl"><div class="t">Theme</div><div class="d">Light or dark interface</div></div>
      <div class="seg" id="themeSeg"><button data-t="system" class="${pref === "system" ? "active" : ""}">System</button><button data-t="light" class="${pref === "light" ? "active" : ""}">Light</button><button data-t="dark" class="${pref === "dark" ? "active" : ""}">Dark</button></div></div>
    <div class="set-row"><div class="lbl"><div class="t">Default tool</div><div class="d">Selected when opening a notebook</div></div>
      <select id="defTool" class="btn" style="padding:6px 10px">${TOOLS.map((t) => `<option value="${t.id}" ${state.tool === t.id ? "selected" : ""}>${t.label}</option>`).join("")}</select></div>
    <div class="set-row"><div class="lbl"><div class="t">Pen colour</div><div class="d">Default ink colour</div></div>
      <input type="color" id="defColor" value="${state.toolCfg.pen?.color || "#16181d"}" style="width:44px;height:32px;border:none;background:none"></div>
    <div class="set-row"><div class="lbl"><div class="t">Pen width</div><div class="d"><span id="dwVal">${state.toolCfg.pen?.width || 2.4}</span> px</div></div>
      <input type="range" min="1" max="12" step="0.2" value="${state.toolCfg.pen?.width || 2.4}" id="defWidth" style="width:160px"></div>
  </div>`));

  wrap.append(el(`<div class="set-group"><h3>Data &amp; storage</h3>
    <div class="set-row"><div class="lbl"><div class="t">Notebooks</div><div class="d">${st.notebooks} active · ${st.trashed} in trash</div></div></div>
    <div class="set-row"><div class="lbl"><div class="t">Pages / strokes</div><div class="d">${st.pages} pages · ${st.strokes} strokes · ${st.folders} folders</div></div></div>
    <div class="set-row"><div class="lbl"><div class="t">Backup &amp; restore</div><div class="d">Export everything or import a bundle</div></div>
      <button class="btn sm" id="expAll">${icon("download", 14)}Export all</button>
      <button class="btn sm" id="impAny">${icon("upload", 14)}Import</button></div>
    <div class="set-row"><div class="lbl"><div class="t">Danger zone</div><div class="d">This device only — cloud sync not enabled</div></div>
      <button class="btn sm danger" id="wipe">Erase all data</button></div>
  </div>`));

  wrap.append(el(`<div class="set-group"><h3>App</h3>
    <div class="set-row"><div class="lbl"><div class="t">Install as app</div><div class="d">Add InkSync to your device home screen</div></div>
      <button class="btn sm" id="instBtn">${icon("download", 14)}Install</button></div>
    <div class="set-row"><div class="lbl"><div class="t">Offline support</div><div class="d">${"serviceWorker" in navigator ? "Service worker active — works offline" : "Not available in this browser"}</div></div></div>
    <div class="set-row"><div class="lbl"><div class="t">Version</div><div class="d">InkSync 0.1.0 — Foundation MVP (PWA)</div></div></div>
  </div>`));

  scroll.append(wrap);

  wrap.querySelector("#themeSeg").onclick = (e) => {
    const b = e.target.closest("[data-t]"); if (!b) return;
    const t = b.dataset.t; $$("#themeSeg button", wrap).forEach((n) => n.classList.toggle("active", n === b));
    applyTheme(resolveTheme(t), t);
  };
  wrap.querySelector("#defTool").onchange = (e) => selectTool(e.target.value);
  wrap.querySelector("#defColor").oninput = (e) => { state.toolCfg.pen.color = e.target.value; ink?.setConfig(cfgFor("pen")); persistDefault(); };
  wrap.querySelector("#defWidth").oninput = (e) => { state.toolCfg.pen.width = +e.target.value; wrap.querySelector("#dwVal").textContent = e.target.value; if (state.tool === "pen") ink?.setConfig({ width: +e.target.value }); persistDefault(); };
  wrap.querySelector("#expAll").onclick = async () => exporters.downloadJSON(await store.exportAll(), "InkSync-backup.inksync.json");
  wrap.querySelector("#impAny").onclick = () => importDialog();
  wrap.querySelector("#instBtn").onclick = installApp;
  wrap.querySelector("#wipe").onclick = async () => {
    if (!await confirmDialog("Erase all data?", "Every notebook, page and stroke stored on this device will be permanently deleted.", "Erase everything")) return;
    const dbs = await indexedDB.databases?.() || [];
    await new Promise((r) => { const req = indexedDB.deleteDatabase("inksync"); req.onsuccess = req.onerror = req.onblocked = () => r(); });
    location.reload();
  };
}

/* ================================ sync UI ================================ */
function renderConnectedView(scroll) {
  scroll.innerHTML = "";
  const role = localStorage.getItem("inksync.role") || "desktop";
  const room = localStorage.getItem("inksync.room") || genRoom();
  const joinRoom = localStorage.getItem("inksync.joinRoom") || "";
  localStorage.setItem("inksync.room", room);
  const wrap = el(`<div class="settings-wrap">
    <div class="set-group">
      <h3>Real-time handwriting sync</h3>
      <p style="color:var(--text-2);margin-top:0">Open a page on both devices. The laptop hosts a room; enter its code on the phone to write on the same page.</p>
      <div class="set-row"><div class="lbl"><div class="t">This device</div><div class="d">Name shown on other devices</div></div>
        <input id="devName" value="${esc(deviceName)}" style="width:180px;padding:7px 9px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2)"></div>
      <div class="set-row"><div class="lbl"><div class="t">Role</div><div class="d">Host shows a code; writer joins it</div></div>
        <div class="seg" id="roleSeg"><button data-r="desktop" class="active">Host (laptop)</button><button data-r="phone">Writer (phone)</button></div></div>
      <div class="set-row" id="hostRoomRow"><div class="lbl"><div class="t">Room code</div><div class="d">Share this code with the writer</div></div><div class="sync-code" id="roomCode">——</div></div>
      <div class="set-row hidden" id="writerRoomRow"><div class="lbl"><div class="t">Join code</div><div class="d">Enter the code shown on the laptop</div></div>
        <input id="joinCode" class="sync-code-input" value="" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ROOM CODE"></div>
      <div class="set-row"><div class="lbl"><div class="t">Relay URL</div><div class="d">Use the default for this site</div></div>
        <input id="wsUrl" value="${esc(wsUrlDefault())}" style="width:230px;padding:7px 9px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2)"></div>
      <div style="display:flex;gap:8px;justify-content:center">
        <button class="btn" id="genRoom">${icon("refresh", 15)}New code</button>
        <button class="btn" id="copyRoom">${icon("copy", 15)}Copy</button>
        <button class="btn primary" id="connBtn">${icon("link", 15)}Connect</button>
      </div>
      <div style="display:flex;gap:8px;justify-content:center;margin-top:10px">
        <button class="btn" id="disconnBtn" disabled>${icon("x", 15)}Disconnect</button>
      </div>
    </div>
    <div class="set-group">
      <h3>Status</h3>
      <div class="set-row"><div class="lbl"><div class="t">Connection</div><div class="d" id="stText">Not connected</div></div><span class="pill" id="stPill"><span class="dot"></span><span class="txt">Offline</span></span></div>
      <div class="set-row"><div class="lbl"><div class="t">Peers in room</div><div class="d" id="peerText">0</div></div></div>
    </div>
  </div>`);
  scroll.append(wrap);

  wrap.querySelector("#roomCode").textContent = room;
  wrap.querySelector("#joinCode").value = joinRoom;
  $$("#roleSeg button", wrap).forEach((b) => b.classList.toggle("active", b.dataset.r === role));

  const setRole = (nextRole) => {
    const isWriter = nextRole === "phone";
    wrap.querySelector("#hostRoomRow").classList.toggle("hidden", isWriter);
    wrap.querySelector("#writerRoomRow").classList.toggle("hidden", !isWriter);
    wrap.querySelector("#genRoom").classList.toggle("hidden", isWriter);
    wrap.querySelector("#copyRoom").classList.toggle("hidden", isWriter);
    wrap.querySelector("#connBtn").innerHTML = `${icon("link", 15)}${isWriter ? "Join room" : "Connect"}`;
  };
  setRole(role);
  wrap.querySelector("#roleSeg").onclick = (e) => {
    const b = e.target.closest("[data-r]");
    if (!b) return;
    $$("#roleSeg button", wrap).forEach((n) => n.classList.toggle("active", n === b));
    localStorage.setItem("inksync.role", b.dataset.r);
    setRole(b.dataset.r);
  };
  wrap.querySelector("#devName").onchange = (e) => { deviceName = e.target.value || deviceName; localStorage.setItem("inksync.device", deviceName); };
  wrap.querySelector("#genRoom").onclick = () => { const r = genRoom(); wrap.querySelector("#roomCode").textContent = r; localStorage.setItem("inksync.room", r); };
  wrap.querySelector("#copyRoom").onclick = () => { navigator.clipboard?.writeText(wrap.querySelector("#roomCode").textContent); toast("Room code copied"); };
  wrap.querySelector("#joinCode").oninput = (e) => {
    const input = e.target;
    input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
    localStorage.setItem("inksync.joinRoom", input.value);
  };
  wrap.querySelector("#connBtn").onclick = () => {
    const r = wrap.querySelector("#roleSeg button.active").dataset.r;
    const code = (r === "phone" ? wrap.querySelector("#joinCode").value : wrap.querySelector("#roomCode").textContent).trim().toUpperCase();
    if (!/^[A-Z0-9]{4,12}$/.test(code)) { toast("Enter a valid room code", "info"); return; }
    if (!state.pageId) { toast("Open a notebook page before connecting", "info"); return; }
    const url = wrap.querySelector("#wsUrl").value.trim();
    localStorage.setItem(r === "phone" ? "inksync.joinRoom" : "inksync.room", code);
    localStorage.setItem("inksync.role", r);
    if (r === "phone") state.syncTarget = null;
    connectSync({ room: code, role: r, wsUrl: url });
  };
  wrap.querySelector("#disconnBtn").onclick = () => { sync.disconnect(); state.syncTarget = null; updateSyncUI("offline"); $("#connPill").classList.add("hidden"); toast("Disconnected"); };
}

function genRoom() { return Math.random().toString(36).slice(2, 8).toUpperCase(); }
function wsUrlDefault() {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}${location.protocol === "https:" ? "/api/ws" : "/ws"}`;
}
function connectSync({ room, role, wsUrl }) {
  sync.connect({ room, role, deviceName, wsUrl: wsUrl || null });
  if (role === "desktop") sendSyncPageContext();
  updateSyncUI("connecting");
  toast("Connecting to room " + room);
}
function syncPageId() {
  return sync?.role === "phone" && state.syncTarget ? state.syncTarget.pageId : state.pageId;
}
function toRoomStroke(stroke) {
  const target = sync?.role === "phone" ? state.syncTarget : null;
  const page = ink?.page;
  if (!target || !page) return stroke;
  const sx = target.width / page.width, sy = target.height / page.height;
  return {
    ...stroke,
    pageId: target.pageId,
    width: (stroke.width || 1) * sx,
    ...(stroke.fontSize ? { fontSize: stroke.fontSize * sx } : {}),
    points: stroke.points?.map((point) => ({ ...point, x: point.x * sx, y: point.y * sy })) || [],
  };
}
function fromRoomStroke(stroke) {
  if (!stroke || !ink?.page) return null;
  if (sync?.role !== "phone") return stroke.pageId === state.pageId ? stroke : null;
  const target = state.syncTarget;
  if (!target || stroke.pageId !== target.pageId) return null;
  const sx = ink.page.width / target.width, sy = ink.page.height / target.height;
  return {
    ...stroke,
    pageId: state.pageId,
    width: (stroke.width || 1) * sx,
    ...(stroke.fontSize ? { fontSize: stroke.fontSize * sx } : {}),
    points: stroke.points?.map((point) => ({ ...point, x: point.x * sx, y: point.y * sy })) || [],
  };
}
function sendSyncPageContext() {
  if (sync?.role !== "desktop" || !sync.room || !state.pageId || !ink?.page) return;
  sync.send({ t: "page-context", pageId: state.pageId, width: ink.page.width, height: ink.page.height });
}
function updateSyncUI(status) {
  const text = { offline: "Not connected", connecting: "Connecting…", connected: "Connected", error: "Connection error" }[status] || "Not connected";
  const stText = $("#stText"); if (stText) stText.textContent = text;
  const pill = $("#stPill"); if (pill) { pill.className = "pill " + (status === "connected" ? "ok" : status === "connecting" ? "warn" : status === "error" ? "err" : ""); pill.querySelector(".txt").textContent = text; }
  const cp = $("#connPill");
  if (cp) { cp.classList.toggle("hidden", status !== "connected"); cp.className = "pill " + (status === "connected" ? "ok" : ""); }
  $("#disconnBtn")?.toggleAttribute("disabled", status === "offline");
  $("#connBtn")?.toggleAttribute("disabled", status === "connected");
}
function onSyncEvent(evt) {
  if (evt.type === "status") {
    if (sync?.role === "phone" && ["offline", "error"].includes(evt.status)) state.syncTarget = null;
    updateSyncUI(evt.status);
    return;
  }
  if (evt.type === "message") handleRemote(evt.msg);
}
function handleRemote(msg) {
  if (!msg || msg.from === sync.id) return;
  switch (msg.t) {
    case "page-context":
      if (sync.role === "phone" && msg.pageId && Number(msg.width) > 0 && Number(msg.height) > 0) {
        state.syncTarget = { pageId: msg.pageId, width: Number(msg.width), height: Number(msg.height) };
        toast("Laptop page connected", "pen");
      }
      break;
    case "request-context":
      sendSyncPageContext();
      break;
    case "stroke": {
      const stroke = fromRoomStroke(msg.stroke);
      if (stroke) {
        if (remotePartial?.id === stroke.id) remotePartial = null;
        ink?.addRemoteStroke(stroke); ink?.clearRemotePartial(); store.addStroke(stroke); setSaveStatus("saved");
      }
      break;
    }
    case "erase": {
      const sourcePageId = sync.role === "phone" ? state.syncTarget?.pageId : state.pageId;
      if (msg.pageId === sourcePageId && state.pageId) {
        ink?.removeRemoteStrokes(msg.ids);
        store.deleteStrokes(msg.ids, state.pageId);
      }
      break;
    }
    case "replace": {
      const sourcePageId = sync.role === "phone" ? state.syncTarget?.pageId : state.pageId;
      if (msg.pageId === sourcePageId && state.pageId) {
        const strokes = (msg.strokes || []).map(fromRoomStroke).filter(Boolean);
        ink?.setStrokes(strokes);
        store.replacePageStrokes(state.pageId, strokes);
      }
      break;
    }
    case "partial": {
      const stroke = fromRoomStroke(msg.stroke);
      if (stroke) {
        const offset = Math.max(0, Number(msg.offset) || 0);
        if (!remotePartial || remotePartial.id !== stroke.id || offset === 0) {
          remotePartial = { ...stroke, points: [] };
        }
        if (offset <= remotePartial.points.length) remotePartial.points.length = offset;
        remotePartial.points.push(...stroke.points);
        remotePartial = { ...stroke, points: remotePartial.points };
        ink?.setRemotePartial(remotePartial);
      }
      break;
    }
    case "presence": {
      const count = Math.max(1, msg.count || 1);
      const p = $("#peerText"); if (p) p.textContent = count;
      if (sync.role === "phone") {
        if (count <= 1) state.syncTarget = null;
        else sync.send({ t: "request-context" });
      }
      break;
    }
  }
}

/* ============================== shortcuts ================================ */
function wireShortcuts() {
  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if (typing) return;
    if ($("#workspaceView").classList.contains("hidden")) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") { e.preventDefault(); newNotebookDialog(); }
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); ink.undo(); }
    else if (mod && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) { e.preventDefault(); ink.redo(); }
    else if (e.key === "Escape" && state.padMode) togglePadMode();
    else if (e.key === "0") fitPage();
    else if (e.key === "+" || e.key === "=") { ink.setZoom(ink.getZoom() * 1.2); updateZoomLabel(); }
    else if (e.key === "-") { ink.setZoom(ink.getZoom() / 1.2); updateZoomLabel(); }
    else if (["1", "2", "3", "4", "5", "6", "7"].includes(e.key)) selectTool(TOOLS[+e.key - 1].id);
    else if (e.key === "PageDown") loadNextPage(1);
    else if (e.key === "PageUp") loadNextPage(-1);
  });
}
async function loadNextPage(dir) {
  const i = state.pages.findIndex((p) => p.id === state.pageId);
  const n = state.pages[i + dir];
  if (n) await loadPage(n.id);
}

/* ============================== install / SW ============================= */
function wireInstall() {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; $("#installBtn").classList.remove("hidden"); });
  $("#installBtn").onclick = installApp;
  window.addEventListener("appinstalled", () => { deferredInstall = null; $("#installBtn").classList.add("hidden"); toast("InkSync installed"); });
}
async function installApp() {
  if (deferredInstall) { deferredInstall.prompt(); const { outcome } = await deferredInstall.userChoice; if (outcome === "accepted") toast("Installing InkSync…"); deferredInstall = null; return; }
  toast("Use your browser menu → “Install app” / “Add to Home screen”", "info");
}
function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch((e) => console.warn("SW failed", e)));
}

/* ================================= start ================================= */
$("#brandLogo").innerHTML = icon("pen", 20);
boot().catch((e) => { console.error(e); document.body.innerHTML = `<div style="padding:24px;font-family:sans-serif">Failed to start InkSync: ${esc(e.message)}</div>`; });
