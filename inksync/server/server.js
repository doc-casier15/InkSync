// InkSync relay + static server — zero dependencies (Node http + crypto).
//   * Serves the PWA (so a phone can load the app from the laptop over the LAN).
//   * /ws  -> a minimal RFC6455 WebSocket relay that forwards messages within a room.
// Run:  node server/server.js  [port]

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2",
};

/* ------------------------------ static files ----------------------------- */
const server = http.createServer((req, res) => {
  if (req.url === "/health") { res.writeHead(200); res.end("ok"); return; }

  let urlPath = decodeURIComponent(req.url.split("?")[0]);
  if (urlPath === "/" || urlPath === "") urlPath = "/index.html";
  const filePath = path.join(ROOT, path.normalize(urlPath));

  if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end("Forbidden"); return; }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      // SPA fallback
      fs.readFile(path.join(ROOT, "index.html"), (e2, html) => {
        if (e2) { res.writeHead(404); res.end("Not found"); return; }
        res.writeHead(200, { "Content-Type": MIME[".html"] }); res.end(html);
      });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
});

/* -------------------------------- rooms ---------------------------------- */
const rooms = new Map(); // room -> Set<client>
function join(room, client) {
  if (!rooms.has(room)) rooms.set(room, new Set());
  rooms.get(room).add(client);
  client.room = room;
}
function leave(client) {
  const set = rooms.get(client.room);
  if (!set) return;
  set.delete(client);
  if (set.size === 0) rooms.delete(client.room);
  broadcast(client, { t: "presence", room: client.room, count: set.size });
}
function broadcast(sender, obj, includeSelf = false) {
  const set = rooms.get(sender.room);
  if (!set) return;
  const data = JSON.stringify(obj);
  for (const c of set) {
    if (!includeSelf && c === sender) continue;
    try { sendFrame(c.socket, 0x1, Buffer.from(data)); } catch {}
  }
}

/* ------------------------------ websocket -------------------------------- */
const clients = new Set();

server.on("upgrade", (req, socket) => {
  if (!req.url.startsWith("/ws")) { socket.destroy(); return; }
  const key = req.headers["sec-websocket-key"];
  if (!key) { socket.destroy(); return; }
  const accept = crypto.createHash("sha1").update(key + GUID).digest("base64");

  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
    "Upgrade: websocket\r\n" +
    "Connection: Upgrade\r\n" +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  socket.setNoDelay(true);

  const client = { socket, room: null, name: "device", role: "unknown", alive: true, buf: Buffer.alloc(0) };
  clients.add(client);

  socket.on("data", (chunk) => {
    client.buf = Buffer.concat([client.buf, chunk]);
    let frame;
    while ((frame = readFrame(client.buf)) ) {
      client.buf = client.buf.subarray(frame.total);
      if (frame.opcode === 0x8) { socket.end(); return; }          // close
      if (frame.opcode === 0x9) { sendFrame(socket, 0xA, frame.payload); continue; } // ping -> pong
      if (frame.opcode === 0xA) { client.alive = true; continue; }  // pong
      if (frame.opcode === 0x1) {                                   // text
        let msg; try { msg = JSON.parse(frame.payload.toString("utf8")); } catch { continue; }
        handle(client, msg);
      }
    }
  });

  const cleanup = () => { clients.delete(client); leave(client); };
  socket.on("close", cleanup);
  socket.on("error", cleanup);
});

function handle(client, msg) {
  if (msg.t === "hello") {
    if (client.room) leave(client);
    client.name = msg.name || "device";
    client.role = msg.role || "unknown";
    join(msg.room || "default", client);
    broadcast(client, { t: "presence", room: client.room, from: "server", count: rooms.get(client.room)?.size || 1 }, true);
    console.log(`[join] ${client.name} (${client.role}) -> room ${client.room}  (${rooms.get(client.room)?.size} connected)`);
    return;
  }
  // Relay verbatim to the rest of the room. Keep the sender's `from` (session id)
  // so peers can de-duplicate their own echoes; add a friendly display name.
  if (client.room) broadcast(client, { ...msg, room: client.room, name: client.name });
}

/* --------------------------- frame (de)serialise ------------------------- */
function readFrame(buf) {
  if (buf.length < 2) return null;
  const fin = (buf[0] & 0x80) !== 0;
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let len = buf[1] & 0x7f;
  let offset = 2;
  if (len === 126) { if (buf.length < 4) return null; len = buf.readUInt16BE(2); offset = 4; }
  else if (len === 127) { if (buf.length < 10) return null; len = Number(buf.readBigUInt64BE(2)); offset = 10; }
  let mask;
  if (masked) { if (buf.length < offset + 4) return null; mask = buf.subarray(offset, offset + 4); offset += 4; }
  if (buf.length < offset + len) return null;
  const payload = Buffer.from(buf.subarray(offset, offset + len));
  if (masked) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
  return { fin, opcode, payload, total: offset + len };
}

function sendFrame(socket, opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) { header = Buffer.alloc(2); header[1] = len; }
  else if (len < 65536) { header = Buffer.alloc(4); header[1] = 126; header.writeUInt16BE(len, 2); }
  else { header = Buffer.alloc(10); header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
  header[0] = 0x80 | opcode;
  socket.write(Buffer.concat([header, payload]));
}

/* ------------------------------- heartbeat ------------------------------- */
setInterval(() => {
  for (const c of clients) {
    if (!c.alive) { try { c.socket.destroy(); } catch {} clients.delete(c); leave(c); continue; }
    c.alive = false;
    try { sendFrame(c.socket, 0x9, Buffer.alloc(0)); } catch {}
  }
}, 30000);

/* --------------------------------- start --------------------------------- */
server.listen(PORT, () => {
  const nets = os.networkInterfaces();
  const addrs = [];
  for (const name of Object.keys(nets)) for (const ni of nets[name]) {
    if (ni.family === "IPv4" && !ni.internal) addrs.push(ni.address);
  }
  console.log(`\n  InkSync server running\n`);
  console.log(`  Local:   http://localhost:${PORT}`);
  addrs.forEach((a) => console.log(`  Network: http://${a}:${PORT}   (open on your phone)`));
  console.log(`  WebSocket relay: ws://<host>:${PORT}/ws\n`);
});
