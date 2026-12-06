/**
 * WebSocket protocol between apps/web and apps/server.
 * Every message is a JSON object with a `type` discriminator.
 * Phase 1 only defines the connection handshake; later phases extend these unions.
 */

export const WS_PATH = "/ws";
export const PROTOCOL_VERSION = 1;

/** Messages sent by the browser. */
export type ClientMessage =
  | { type: "ping"; id: string };

/** Messages sent by the server. */
export type ServerMessage =
  | { type: "hello"; protocolVersion: number; serverVersion: string }
  | { type: "pong"; id: string; serverTime: number }
  | { type: "error"; code: ErrorCode; message: string };

export type ErrorCode = "bad_request" | "unknown_type" | "internal";

export function isClientMessage(value: unknown): value is ClientMessage {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  switch (v.type) {
    case "ping":
      return typeof v.id === "string";
    default:
      return false;
  }
}
