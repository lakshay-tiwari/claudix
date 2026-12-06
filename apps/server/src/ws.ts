import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { FastifyBaseLogger } from "fastify";
import { WebSocketServer, type WebSocket } from "ws";
import {
  PROTOCOL_VERSION,
  WS_PATH,
  isClientMessage,
  type ClientMessage,
  type ServerMessage,
} from "@claudix/shared";
import { isAllowedHost, isAllowedOrigin } from "./security";
import { SERVER_VERSION } from "./version";

const MAX_PAYLOAD = 4 * 1024 * 1024;
const HEARTBEAT_MS = 30_000;

export function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

export function createWsServer(log: FastifyBaseLogger) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });
  const alive = new WeakMap<WebSocket, boolean>();

  /** Called from the HTTP server's 'upgrade' event. Rejects foreign origins and hosts. */
  function handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== WS_PATH || !isAllowedHost(req.headers.host) || !isAllowedOrigin(req.headers.origin)) {
      log.warn({ origin: req.headers.origin, host: req.headers.host, path: url.pathname }, "ws upgrade rejected");
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  }

  wss.on("connection", (ws) => {
    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));
    ws.on("error", (err) => log.warn({ err }, "ws error"));
    ws.on("close", () => log.debug("ws closed"));

    ws.on("message", (data, isBinary) => {
      if (isBinary) return send(ws, { type: "error", code: "bad_request", message: "Binary frames are not supported" });
      let parsed: unknown;
      try {
        parsed = JSON.parse(data.toString());
      } catch {
        return send(ws, { type: "error", code: "bad_request", message: "Invalid JSON" });
      }
      if (!isClientMessage(parsed)) {
        return send(ws, { type: "error", code: "unknown_type", message: "Unknown or malformed message" });
      }
      try {
        dispatch(ws, parsed);
      } catch (err) {
        log.error({ err }, "ws handler failed");
        send(ws, { type: "error", code: "internal", message: "Internal server error" });
      }
    });

    send(ws, { type: "hello", protocolVersion: PROTOCOL_VERSION, serverVersion: SERVER_VERSION });
  });

  // Drop connections that stop answering pings (e.g. a closed laptop lid).
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  function dispatch(ws: WebSocket, msg: ClientMessage): void {
    switch (msg.type) {
      case "ping":
        send(ws, { type: "pong", id: msg.id, serverTime: Date.now() });
        break;
    }
  }

  async function close(): Promise<void> {
    clearInterval(heartbeat);
    for (const ws of wss.clients) ws.close(1001, "server shutting down");
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  }

  return { handleUpgrade, close };
}
