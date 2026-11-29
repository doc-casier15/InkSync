// InkSync — real-time synchronization client.
// Two transports are combined:
//   1. BroadcastChannel  -> instant sync between tabs of the same browser (no server needed).
//   2. WebSocket relay   -> sync across devices on the same network (see server/server.js).
// Messages are relayed verbatim; strokes carry unique ids so duplicates are naturally prevented.

const BC_NAME = "inksync-sync";

export class SyncManager {
  constructor() {
    this.id = Math.random().toString(36).slice(2) + Date.now().toString(36); // per-session identity
    this.room = null;
    this.role = "desktop";
    this.deviceName = "Device";
    this.ws = null;
    this.wsUrl = null;
    this.status = "offline"; // offline | connecting | connected | error
    this.handlers = new Set();
    this.queue = [];
    this.reconnectTimer = null;
    this.reconnectDelay = 800;
    this.attempts = 0;
    this.bc = null;
    this.lastSeq = 0;
    this._setupBC();
  }

  on(fn) { this.handlers.add(fn); return () => this.handlers.delete(fn); }
  _emit(evt) { for (const fn of this.handlers) { try { fn(evt); } catch (e) { console.error(e); } } }
  _setStatus(s, extra = {}) { this.status = s; this._emit({ type: "status", status: s, ...extra }); }

  _setupBC() {
    try {
      this.bc = new BroadcastChannel(BC_NAME);
      this.bc.onmessage = (e) => {
        const msg = e.data;
        if (!msg || msg.room !== this.room) return;
        if (msg.from === this.id) return;
        this._emit({ type: "message", msg });
      };
    } catch { this.bc = null; }
  }

  /* ------------------------------- connection ------------------------------ */
  connect({ wsUrl = null, room, role = "desktop", deviceName = "Device" }) {
    this.room = room;
    this.role = role;
    this.deviceName = deviceName;
    this.wsUrl = wsUrl;
    if (wsUrl) this._openWS();
    else this._setStatus(this.bc ? "connected" : "offline", { transport: "local" });
    this._emit({ type: "joined", room, role });
  }

  _openWS() {
    this._setStatus("connecting");
    try {
      this.ws = new WebSocket(this.wsUrl);
    } catch (e) { this._setStatus("error", { error: String(e) }); return; }

    this.ws.onopen = () => {
      this.reconnectDelay = 800;
      this.attempts = 0;
      this._sendRaw({ t: "hello", room: this.room, role: this.role, name: this.deviceName });
      this._setStatus("connected", { transport: "ws" });
      // flush queue
      for (const m of this.queue) this._sendRaw(m);
      this.queue.length = 0;
    };
    this.ws.onmessage = (e) => {
      let msg; try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.room && msg.room !== this.room) return;
      if (msg.from === this.id) return; // our own echo
      this._emit({ type: "message", msg });
    };
    this.ws.onclose = () => { this._setStatus("offline"); this._scheduleReconnect(); };
    this.ws.onerror = () => { this._setStatus("error"); };
  }

  _scheduleReconnect() {
    if (!this.wsUrl) return;
    if (this.attempts++ >= 8) { this._setStatus("error", { error: "Could not reach relay" }); return; }
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this._openWS(), this.reconnectDelay);
    this.reconnectDelay = Math.min(this.reconnectDelay * 1.7, 8000);
  }

  disconnect() {
    clearTimeout(this.reconnectTimer);
    if (this.ws) { try { this.ws.close(); } catch {} this.ws = null; }
    this.room = null;
    this.queue.length = 0;
    this._setStatus("offline");
  }

  /* --------------------------------- send --------------------------------- */
  send(payload) {
    const msg = { room: this.room, from: this.id, name: this.deviceName, seq: ++this.lastSeq, ...payload };
    // local tabs
    if (this.bc && this.room) { try { this.bc.postMessage(msg); } catch {} }
    // remote devices
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this._sendRaw(msg);
    else if (this.wsUrl) this.queue.push(msg);
    return msg;
  }

  _sendRaw(msg) { try { this.ws.send(JSON.stringify(msg)); } catch {} }
}
