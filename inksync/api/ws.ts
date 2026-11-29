import http from "node:http";
import { WebSocket, WebSocketServer } from "ws";

type RelayMessage = {
  t?: string;
  room?: string;
  from?: string;
  name?: string;
  role?: string;
  [key: string]: unknown;
};

type Peer = WebSocket & {
  room?: string;
  deviceName?: string;
  role?: string;
};

const server = http.createServer((_request, response) => {
  response.writeHead(426, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Upgrade to WebSocket at this endpoint.");
});

const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });
const rooms = new Map<string, Set<Peer>>();

function broadcast(room: string, message: RelayMessage, except?: Peer) {
  const clients = rooms.get(room);
  if (!clients) return;
  const payload = JSON.stringify(message);
  for (const client of clients) {
    if (client !== except && client.readyState === WebSocket.OPEN) client.send(payload);
  }
}

function leave(peer: Peer) {
  if (!peer.room) return;
  const room = peer.room;
  const clients = rooms.get(room);
  clients?.delete(peer);
  peer.room = undefined;
  if (clients?.size) broadcast(room, { t: "presence", from: "server", room, count: clients.size });
  else rooms.delete(room);
}

wss.on("connection", (socket) => {
  const peer = socket as Peer;

  peer.on("message", (raw) => {
    let message: RelayMessage;
    try {
      const text = Array.isArray(raw)
        ? Buffer.concat(raw).toString("utf8")
        : Buffer.isBuffer(raw)
          ? raw.toString("utf8")
          : Buffer.from(raw).toString("utf8");
      message = JSON.parse(text) as RelayMessage;
    } catch {
      return;
    }

    if (message.t === "hello") {
      const room = String(message.room || "").toUpperCase();
      if (!/^[A-Z0-9]{4,12}$/.test(room)) {
        peer.close(1008, "Invalid room code");
        return;
      }
      leave(peer);
      peer.room = room;
      peer.deviceName = String(message.name || "Device").slice(0, 48);
      peer.role = String(message.role || "unknown");
      const clients = rooms.get(room) || new Set<Peer>();
      clients.add(peer);
      rooms.set(room, clients);
      broadcast(room, { t: "presence", from: "server", room, count: clients.size });
      return;
    }

    if (!peer.room || typeof message.t !== "string") return;
    broadcast(peer.room, { ...message, room: peer.room, name: peer.deviceName }, peer);
  });

  peer.on("close", () => leave(peer));
  peer.on("error", () => leave(peer));
});

export default server;
