// InkSync — handwriting / drawing engine.
// Coordinate model: all stroke points are stored in *page* coordinates (0..page.width/height).
// Zoom is applied via canvas backing-store scale + CSS size, so stroke data stays resolution independent.

import { uid } from "./store.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class InkCanvas {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} stage  scroll container
   * @param {HTMLElement} wrap   element wrapping the canvas (transform target)
   */
  constructor(canvas, stage, wrap, opts = {}) {
    this.canvas = canvas;
    this.stage = stage;
    this.wrap = wrap;
    this.ctx = canvas.getContext("2d");

    this.page = null;              // current page model
    this.strokes = [];             // committed strokes (source of truth for this page)
    this.tool = "pen";
    this.cfg = { color: "#16181d", width: 2.4, opacity: 1 };
    this.paper = "#ffffff";
    this.lineColor = "rgba(20,24,32,0.14)";
    this.theme = "light";

    this.zoom = 1;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.ss = 1;                    // effective backing scale = dpr*zoom (clamped)

    // committed raster (background + finished strokes)
    this.committed = document.createElement("canvas");
    this.cctx = this.committed.getContext("2d");
    this.liveCanvas = document.createElement("canvas");
    this.liveCanvas.className = "ink-live-layer";
    this.liveCtx = this.liveCanvas.getContext("2d");
    this.wrap.append(this.liveCanvas);
    this.baseDirty = true;

    this.current = null;            // in-progress stroke
    this.remotePartial = null;      // in-progress stroke streamed from a peer
    this.backdrop = null;           // decoded backdrop image (imported photo/scan)
    this.dirty = false;
    this.raf = null;
    this.history = [];
    this.redoStack = [];
    this.readOnly = false;

    // callbacks
    this.onCommit = opts.onCommit || (() => {});
    this.onErase = opts.onErase || (() => {});
    this.onProgress = opts.onProgress || (() => {});   // live partial stroke for sync
    this.onHistory = opts.onHistory || (() => {});
    this.onText = opts.onText || (() => {});

    this._pointers = new Map();
    this._pinch = null;
    this._bindEvents();
  }

  /* --------------------------------- setup -------------------------------- */
  async loadPage(page, strokes) {
    this.page = page;
    this.strokes = strokes.slice();
    this.history = [];
    this.redoStack = [];
    this.current = null;
    this.remotePartial = null;
    this.backdrop = null;
    this._resize();
    this._bake();
    this._request();
    if (page.backdropSrc) this._loadBackdrop(page.backdropSrc);
    this.onHistory(this.canUndo(), this.canRedo());
  }

  _loadBackdrop(src) {
    const img = new Image();
    img.onload = () => {
      if (this.page?.backdropSrc !== src) return; // page changed meanwhile
      this.backdrop = img;
      this._bake();
      this._request();
    };
    img.onerror = () => {};
    img.src = src;
  }

  setTheme(theme) {
    this.theme = theme;
    this.paper = theme === "dark" ? "#1e2126" : "#ffffff";
    this.lineColor = theme === "dark" ? "rgba(255,255,255,0.10)" : "rgba(20,24,32,0.14)";
    if (this.page) { this._bake(); this._request(); }
  }

  setTool(tool) { this.tool = tool; this.canvas.dataset.tool = tool;
    this.canvas.classList.toggle("tool-eraser", tool === "eraser");
    this.canvas.classList.toggle("tool-pan", tool === "pan");
  }
  setConfig(cfg) { this.cfg = { ...this.cfg, ...cfg }; }

  /* --------------------------------- view --------------------------------- */
  _resize() {
    if (!this.page) return;
    const { width, height } = this.page;
    this.ss = clamp(this.dpr * this.zoom, 1, 3);
    this.canvas.width = Math.round(width * this.ss);
    this.canvas.height = Math.round(height * this.ss);
    this.liveCanvas.width = this.canvas.width;
    this.liveCanvas.height = this.canvas.height;
    this.canvas.style.width = Math.round(width * this.zoom) + "px";
    this.canvas.style.height = Math.round(height * this.zoom) + "px";
    this.baseDirty = true;
    this.committed.width = this.canvas.width;
    this.committed.height = this.canvas.height;
    this.ctx.setTransform(this.ss, 0, 0, this.ss, 0, 0);
  }

  setZoom(z, anchor = null) {
    if (!this.page) return;
    const prev = this.zoom;
    this.zoom = clamp(z, 0.25, 5);
    if (anchor) {
      // keep the anchor point stationary inside the scroll container
      const sx = this.stage.scrollLeft, sy = this.stage.scrollTop;
      const rx = (sx + anchor.x) / prev, ry = (sy + anchor.y) / prev;
      this._resize();
      this.stage.scrollLeft = rx * this.zoom - anchor.x;
      this.stage.scrollTop = ry * this.zoom - anchor.y;
    } else {
      this._resize();
    }
    this._bake();
    this._request();
  }

  getZoom() { return this.zoom; }

  fit() {
    if (!this.page) return;
    const pad = 56;
    const zw = (this.stage.clientWidth - pad) / this.page.width;
    const zh = (this.stage.clientHeight - pad) / this.page.height;
    this.setZoom(Math.min(zw, zh, 1.6));
    this.stage.scrollLeft = (this.stage.scrollWidth - this.stage.clientWidth) / 2;
    this.stage.scrollTop = (this.stage.scrollHeight - this.stage.clientHeight) / 2;
  }

  /* -------------------------------- render -------------------------------- */
  _request() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = null; this._render(); }); }

  _bake() {
    const c = this.cctx, S = this.ss, page = this.page;
    if (!page) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.committed.width, this.committed.height);
    c.setTransform(S, 0, 0, S, 0, 0);

    // paper + optional backdrop
    c.fillStyle = page.bgColor || this.paper;
    c.fillRect(0, 0, page.width, page.height);
    if (this.backdrop) { try { c.drawImage(this.backdrop, 0, 0, page.width, page.height); } catch {} }

    this._drawTemplate(c, page);

    // strokes
    for (const s of this.strokes) this._drawStroke(c, s);
    this.baseDirty = true;
  }

  _drawTemplate(c, page) {
    const t = page.template;
    if (!t || t === "blank") return;
    c.save();
    c.strokeStyle = this.lineColor;
    c.fillStyle = this.lineColor;
    c.lineWidth = 1;
    const W = page.width, H = page.height;
    const line = (x1, y1, x2, y2) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };

    if (t === "ruled") {
      const gap = 34, top = gap * 2;
      for (let y = top; y < H - gap; y += gap) line(40, y, W - 40, y);
    } else if (t === "grid" || t === "grid-small" || t === "grid-large") {
      const gap = t === "grid-small" ? 18 : t === "grid-large" ? 52 : 30;
      for (let x = gap; x < W; x += gap) line(x, 0, x, H);
      for (let y = gap; y < H; y += gap) line(0, y, W, y);
    } else if (t === "dotted") {
      const gap = 28;
      for (let x = gap; x < W; x += gap)
        for (let y = gap; y < H; y += gap) { c.beginPath(); c.arc(x, y, 1.3, 0, Math.PI * 2); c.fill(); }
    } else if (t === "graph") {
      for (let x = 12; x < W; x += 12) line(x, 0, x, H);
      for (let y = 12; y < H; y += 12) line(0, y, W, y);
      c.lineWidth = 1.4;
      for (let x = 60; x < W; x += 60) line(x, 0, x, H);
      for (let y = 60; y < H; y += 60) line(0, y, W, y);
    }
    c.restore();
  }

  _drawStroke(c, s, alphaMul = 1) {
    if (s.tool === "text") {
      const size = Math.max(8, s.fontSize || 24);
      const maxWidth = Math.max(0, (this.page?.width || size) - (s.x || 0));
      if (!s.text || !maxWidth) return;
      c.save();
      c.globalAlpha = clamp((s.opacity ?? 1) * alphaMul, 0, 1);
      c.fillStyle = s.color || this.cfg.color;
      c.font = `${size}px ${s.fontFamily || "Arial, sans-serif"}`;
      c.textBaseline = "top";
      String(s.text).split(/\r?\n/).forEach((line, i) => {
        c.fillText(line, s.x || 0, (s.y || 0) + i * size * 1.3, maxWidth);
      });
      c.restore();
      return;
    }
    const pts = s.points;
    if (!pts || pts.length === 0) return;
    c.save();
    c.lineJoin = "round";
    c.strokeStyle = s.color;
    c.lineCap = s.tool === "highlighter" ? "round" : "round";
    c.globalAlpha = clamp((s.opacity ?? 1) * alphaMul, 0, 1);

    if (s.tool === "pencil") {
      c.globalAlpha *= 0.9;
      c.lineWidth = s.width;
    } else if (s.tool === "brush") {
      c.lineWidth = s.width;
    } else if (s.tool === "highlighter") {
      c.lineWidth = s.width;
    } else {
      c.lineWidth = s.width;
    }

    const pressureOn = pts.some((p) => p.p > 0);
    if (pts.length === 1) {
      c.beginPath();
      c.arc(pts[0].x, pts[0].y, Math.max(c.lineWidth / 2, 0.5), 0, Math.PI * 2);
      c.fillStyle = s.color; c.fill();
      c.restore(); return;
    }

    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      c.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    c.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    c.stroke();

    // brush/pencil texture pass for a richer feel
    if ((s.tool === "brush" || s.tool === "pencil") && pressureOn) {
      c.globalAlpha *= 0.35;
      c.lineWidth = Math.max(1, s.width * 0.5);
      c.stroke();
    }
    c.restore();
  }

  _render() {
    if (!this.page) return;
    if (this.baseDirty) {
      this.ctx.setTransform(this.ss, 0, 0, this.ss, 0, 0);
      this.ctx.clearRect(0, 0, this.page.width, this.page.height);
      this.ctx.drawImage(this.committed, 0, 0, this.page.width, this.page.height);
      this.baseDirty = false;
    }
    const live = this.liveCtx;
    live.setTransform(this.ss, 0, 0, this.ss, 0, 0);
    live.clearRect(0, 0, this.page.width, this.page.height);
    if (this.remotePartial) this._drawStroke(live, this.remotePartial);
    if (this.current) this._drawStroke(live, this.current);
  }

  /* ------------------------- remote / bulk updates ------------------------ */
  setStrokes(strokes) { this.strokes = strokes.slice(); this.remotePartial = null; this._bake(); this._request(); }
  setRemotePartial(stroke) { this.remotePartial = stroke; this._request(); }
  clearRemotePartial() { if (this.remotePartial) { this.remotePartial = null; this._request(); } }

  /* -------------------------------- input --------------------------------- */
  _bindEvents() {
    const el = this.canvas;
    el.addEventListener("pointerdown", (e) => this._down(e));
    el.addEventListener("pointermove", (e) => this._move(e));
    el.addEventListener("pointerup", (e) => this._up(e));
    el.addEventListener("pointercancel", (e) => this._up(e));
    el.addEventListener("pointerleave", (e) => { if (e.buttons === 0) this._up(e); });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const anchor = { x: e.clientX - this.stage.getBoundingClientRect().left, y: e.clientY - this.stage.getBoundingClientRect().top };
      this.setZoom(this.zoom * (e.deltaY < 0 ? 1.1 : 0.9), anchor);
      this.onZoom?.(this.zoom);
    }, { passive: false });
  }

  _pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / this.zoom, y: (e.clientY - r.top) / this.zoom, p: e.pressure > 0 && e.pointerType === "pen" ? e.pressure : 0 };
  }

  _down(e) {
    if (this.readOnly || !this.page) return;
    this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this._pointers.size === 2) { // begin pinch
      const [a, b] = [...this._pointers.values()];
      this._pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoom };
      this.current = null; this._request(); return;
    }
    if (this._pointers.size > 1) return;
    this.canvas.setPointerCapture?.(e.pointerId);

    if (this.tool === "pan") { this._panStart = { x: e.clientX, y: e.clientY, sl: this.stage.scrollLeft, st: this.stage.scrollTop }; return; }

    const pos = this._pos(e);
    if (this.tool === "text") {
      this.onText(pos);
      this._pointers.delete(e.pointerId);
      return;
    }
    if (this.tool === "eraser") { this._erasing = true; this._eraseAt(pos); return; }

    this.current = {
      id: uid(), pageId: this.page.id, tool: this.tool,
      color: this.cfg.color, width: this.cfg.width, opacity: this.cfg.opacity,
      points: [pos], ts: Date.now(),
    };
    this._request();
  }

  _move(e) {
    if (this._pointers.has(e.pointerId)) this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this._pinch && this._pointers.size >= 2) {
      const [a, b] = [...this._pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const nz = clamp(this._pinch.zoom * (d / this._pinch.dist), 0.25, 5);
      const anchor = { x: (a.x + b.x) / 2 - this.stage.getBoundingClientRect().left, y: (a.y + b.y) / 2 - this.stage.getBoundingClientRect().top };
      this.setZoom(nz, anchor);
      this.onZoom?.(this.zoom);
      return;
    }

    if (this._panStart) {
      this.stage.scrollLeft = this._panStart.sl - (e.clientX - this._panStart.x);
      this.stage.scrollTop = this._panStart.st - (e.clientY - this._panStart.y);
      return;
    }

    if (this._erasing) { this._eraseAt(this._pos(e)); return; }
    if (!this.current) return;

    const coalesced = e.getCoalescedEvents?.();
    const samples = coalesced?.length ? coalesced : [e];
    let changed = false;
    for (const sample of samples) {
      const pos = this._pos(sample);
      const last = this.current.points[this.current.points.length - 1];
      if (Math.hypot(pos.x - last.x, pos.y - last.y) < 0.35) continue;
      this.current.points.push(pos);
      changed = true;
    }
    if (!changed) return;
    this.onProgress(this.current);
    this._request();
  }

  _up(e) {
    this._pointers.delete(e.pointerId);
    if (this._pointers.size < 2) this._pinch = null;

    if (this._panStart) { this._panStart = null; return; }
    if (this._erasing) { this._erasing = false; return; }
    if (!this.current) return;

    const stroke = this.current;
    this.current = null;
    if (stroke.points.length === 1) stroke.points.push({ ...stroke.points[0], x: stroke.points[0].x + 0.01 });
    this.strokes.push(stroke);
    this.history.push({ op: "add", stroke });
    this.redoStack.length = 0;
    this._drawStroke(this.cctx, stroke);   // bake incrementally
    this.baseDirty = true;
    this._request();
    this.onHistory(this.canUndo(), this.canRedo());
    this.onCommit(stroke);
  }

  _eraseAt(pos) {
    const r = Math.max(10, (this.cfg.width || 4) * 2.4);
    const hit = [];
    for (const s of this.strokes) {
      if (this._strokeNear(s, pos, r)) hit.push(s);
    }
    if (!hit.length) return;
    const ids = new Set(hit.map((s) => s.id));
    this.strokes = this.strokes.filter((s) => !ids.has(s.id));
    this.history.push({ op: "erase", strokes: hit });
    this.redoStack.length = 0;
    this._bake(); this._request();
    this.onHistory(this.canUndo(), this.canRedo());
    this.onErase(hit);
  }

  _strokeNear(s, pos, r) {
    if (s.tool === "text") {
      const size = Math.max(8, s.fontSize || 24);
      const lines = String(s.text || "").split(/\r?\n/);
      this.ctx.save();
      this.ctx.font = `${size}px ${s.fontFamily || "Arial, sans-serif"}`;
      const width = Math.max(1, ...lines.map((line) => this.ctx.measureText(line).width || line.length * size * 0.6));
      this.ctx.restore();
      return pos.x >= s.x - r && pos.x <= s.x + width + r
        && pos.y >= s.y - r && pos.y <= s.y + lines.length * size * 1.3 + r;
    }
    const pts = s.points;
    const rr = r + (s.width || 1) / 2;
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i].x - pos.x, dy = pts[i].y - pos.y;
      if (dx * dx + dy * dy <= rr * rr) return true;
      if (i > 0 && this._segNear(pts[i - 1], pts[i], pos, rr)) return true;
    }
    return false;
  }
  _segNear(a, b, p, r) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
    t = clamp(t, 0, 1);
    const cx = a.x + t * dx, cy = a.y + t * dy;
    return Math.hypot(p.x - cx, p.y - cy) <= r;
  }

  /* ------------------------------ history --------------------------------- */
  canUndo() { return this.history.length > 0; }
  canRedo() { return this.redoStack.length > 0; }

  undo() {
    const op = this.history.pop();
    if (!op) return;
    if (op.op === "add") {
      const i = this.strokes.findIndex((s) => s.id === op.stroke.id);
      if (i >= 0) this.strokes.splice(i, 1);
    } else if (op.op === "erase") {
      this.strokes.push(...op.strokes);
    } else if (op.op === "clear") {
      this.strokes.push(...op.strokes);
    }
    this.redoStack.push(op);
    this._bake(); this._request();
    this.onHistory(this.canUndo(), this.canRedo());
    this.emitModelChange();
  }

  redo() {
    const op = this.redoStack.pop();
    if (!op) return;
    if (op.op === "add") this.strokes.push(op.stroke);
    else if (op.op === "erase") { const ids = new Set(op.strokes.map((s) => s.id)); this.strokes = this.strokes.filter((s) => !ids.has(s.id)); }
    else if (op.op === "clear") { const ids = new Set(op.strokes.map((s) => s.id)); this.strokes = this.strokes.filter((s) => !ids.has(s.id)); }
    this.history.push(op);
    this._bake(); this._request();
    this.onHistory(this.canUndo(), this.canRedo());
    this.emitModelChange();
  }

  emitModelChange() { this.onCommit(null, { model: true }); }

  clear() {
    if (!this.strokes.length) return;
    const removed = this.strokes;
    this.strokes = [];
    this.history.push({ op: "clear", strokes: removed });
    this.redoStack.length = 0;
    this._bake(); this._request();
    this.onHistory(this.canUndo(), this.canRedo());
    this.onErase(removed);
  }

  /* ------------------------- programmatic / remote ------------------------ */
  // Add a stroke from a remote device or an import. Not added to local undo history.
  addRemoteStroke(stroke) {
    if (this.strokes.some((s) => s.id === stroke.id)) return false; // duplicate prevention
    this.strokes.push(stroke);
    this._drawStroke(this.cctx, stroke);
    this.baseDirty = true;
    this._request();
    return true;
  }
  addText(stroke) {
    this.strokes.push(stroke);
    this.history.push({ op: "add", stroke });
    this.redoStack.length = 0;
    this._bake();
    this._request();
    this.onHistory(this.canUndo(), this.canRedo());
    this.onCommit(stroke);
  }
  removeRemoteStrokes(ids) {
    const set = new Set(ids);
    const before = this.strokes.length;
    this.strokes = this.strokes.filter((s) => !set.has(s.id));
    if (this.strokes.length !== before) { this._bake(); this._request(); }
  }

  /* -------------------------------- export -------------------------------- */
  // Render page (background + strokes) to a PNG data URL at `scale`x.
  toDataURL(scale = 2, { transparent = false } = {}) {
    const page = this.page;
    const cv = document.createElement("canvas");
    cv.width = Math.round(page.width * scale);
    cv.height = Math.round(page.height * scale);
    const c = cv.getContext("2d");
    c.setTransform(scale, 0, 0, scale, 0, 0);
    if (!transparent) { c.fillStyle = page.bgColor || this.paper; c.fillRect(0, 0, page.width, page.height); }
    if (this.backdrop) { try { c.drawImage(this.backdrop, 0, 0, page.width, page.height); } catch {} }
    this._drawTemplate(c, page);
    for (const s of this.strokes) this._drawStroke(c, s);
    return cv.toDataURL("image/png");
  }

  toCanvas(scale = 2, { transparent = false } = {}) {
    const page = this.page;
    const cv = document.createElement("canvas");
    cv.width = Math.round(page.width * scale);
    cv.height = Math.round(page.height * scale);
    const c = cv.getContext("2d");
    c.setTransform(scale, 0, 0, scale, 0, 0);
    if (!transparent) { c.fillStyle = page.bgColor || this.paper; c.fillRect(0, 0, page.width, page.height); }
    if (this.backdrop) { try { c.drawImage(this.backdrop, 0, 0, page.width, page.height); } catch {} }
    this._drawTemplate(c, page);
    for (const s of this.strokes) this._drawStroke(c, s);
    return cv;
  }

  renderThumb(canvas, w, h) {
    const page = this.page;
    canvas.width = w * 2; canvas.height = h * 2;
    const c = canvas.getContext("2d");
    const s = Math.min((w * 2) / page.width, (h * 2) / page.height);
    c.setTransform(s, 0, 0, s, 0, 0);
    c.fillStyle = page.bgColor || this.paper; c.fillRect(0, 0, page.width, page.height);
    this._drawTemplate(c, page);
    for (const stroke of this.strokes) this._drawStroke(c, stroke);
  }

  // Render any page + strokes to a fresh canvas (used by import/export + PDF).
  static renderPage(page, strokes, scale = 2, { theme = "dark", transparent = false } = {}) {
    const cv = document.createElement("canvas");
    const ic = new InkCanvas(cv, document.createElement("div"), document.createElement("div"));
    ic.setTheme(theme);
    ic.page = page;
    ic.strokes = strokes;
    return ic.toCanvas(scale, { transparent });
  }

  destroy() { if (this.raf) cancelAnimationFrame(this.raf); }
}
