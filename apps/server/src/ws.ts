import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { FastifyBaseLogger } from "fastify";
import { WebSocketServer, type WebSocket } from "ws";
import {
  PROTOCOL_VERSION,
  WS_PATH,
  isClientMessage,
  CLIENT_MESSAGE_TYPES,
  type ClientMessage,
  type ServerMessage,
} from "@claudix/shared";
import { randomUUID } from "node:crypto";
import { isAllowedHost, isAllowedOrigin } from "./security";
import { SERVER_VERSION } from "./version";
import { ChatError, type Registry } from "./agent/registry";
import type { Client } from "./agent/session-run";
import type { WatchHub } from "./explorer/watch-hub";
import { HttpError } from "./errors";

const MAX_PAYLOAD = 4 * 1024 * 1024;
const HEARTBEAT_MS = 30_000;

export function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

export function createWsServer(log: FastifyBaseLogger, registry: Registry, hub: WatchHub) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });
  const alive = new WeakMap<WebSocket, boolean>();
  const clients = new WeakMap<WebSocket, Client>();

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
    const client: Client = { id: randomUUID(), send: (msg) => send(ws, msg) };
    clients.set(ws, client);
    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));
    ws.on("error", (err) => log.warn({ err }, "ws error"));
    ws.on("close", () => {
      log.debug({ client: client.id }, "ws closed");
      registry.detachClient(client);
      void hub.dropClient(client);
    });

    ws.on("message", (data, isBinary) => {
      if (isBinary) return send(ws, { type: "error", code: "bad_request", message: "Binary frames are not supported" });
      let parsed: unknown;
      try {
        parsed = JSON.parse(data.toString());
      } catch {
        return send(ws, { type: "error", code: "bad_request", message: "Invalid JSON" });
      }
      if (!isClientMessage(parsed)) {
        const type = (parsed as { type?: unknown } | null)?.type;
        const known = typeof type === "string" && (CLIENT_MESSAGE_TYPES as readonly string[]).includes(type);
        return send(ws, known
          ? { type: "error", code: "bad_request", message: `Invalid ${type} message` }
          : { type: "error", code: "unknown_type", message: "Unknown message type" });
      }
      const msg = parsed;
      dispatch(client, msg).catch((err: unknown) => {
        const ids = {
          requestId: "requestId" in msg ? msg.requestId : undefined,
          sessionId: "sessionId" in msg ? msg.sessionId : undefined,
        };
        if (err instanceof HttpError) {
          send(ws, { type: "error", code: err.code === "not_found" ? "not_found" : "bad_request", message: err.message, ...ids });
        } else if (err instanceof ChatError) {
          send(ws, { type: "error", code: err.code, message: err.message, ...ids });
        } else {
          log.error({ err, type: msg.type }, "ws handler failed");
          send(ws, { type: "error", code: "internal", message: "Internal server error", ...ids });
        }
      });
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

  async function dispatch(client: Client, msg: ClientMessage): Promise<void> {
    switch (msg.type) {
      case "ping":
        client.send({ type: "pong", id: msg.id, serverTime: Date.now() });
        return;
      case "chat.start": {
        await registry.start(client, msg.requestId, msg.repoId, msg.prompt, msg.permissionMode, { model: msg.model, effort: msg.effort });
        return;
      }
      case "chat.send": {
        const run = await registry.send(client, msg.sessionId, msg.repoId, msg.prompt, msg.permissionMode, { model: msg.model, effort: msg.effort });
        client.send({ type: "chat.accepted", requestId: msg.requestId, sessionId: run.sessionId });
        return;
      }
      case "chat.cancel":
        await registry.get(msg.sessionId).cancel();
        return;
      case "chat.attach":
        registry.get(msg.sessionId).attach(client);
        return;
      case "chat.close":
        registry.get(msg.sessionId).close("Closed by user");
        return;
      case "chat.setPermissionMode":
        await registry.get(msg.sessionId).setPermissionMode(msg.mode);
        return;
      case "chat.setModel":
        await registry.setModel(msg.sessionId, msg.model, msg.effort);
        return;
      case "fs.watch":
        await hub.setDirs(client, msg.repoId, msg.dirs);
        return;
      case "fs.unwatch":
        await hub.unwatch(client, msg.repoId);
        return;
      case "permission.respond": {
        const run = registry.get(msg.sessionId);
        if (!run.hasClient(client)) throw new ChatError("bad_request", "Attach to the session before responding.");
        if (!run.respond(msg.requestId, msg.decision, msg.remember ?? (msg.rememberForSession ? "session" : undefined), msg.message)) {
          throw new ChatError("not_found", "This permission request is no longer pending.");
        }
        return;
      }
    }
  }

  async function close(): Promise<void> {
    clearInterval(heartbeat);
    for (const ws of wss.clients) ws.close(1001, "server shutting down");
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  }

  return { handleUpgrade, close };
}
