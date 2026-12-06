"use client";

import { create } from "zustand";
import { WS_PATH, type ClientMessage, type ServerMessage } from "@claudix/shared";
import { WS_URL } from "@/lib/env";

type Status = "idle" | "connecting" | "open" | "closed";

interface ConnectionState {
  status: Status;
  serverVersion: string | null;
  lastPongMs: number | null;
  connect: () => void;
  disconnect: () => void;
  send: (msg: ClientMessage) => boolean;
}

let socket: WebSocket | null = null;
let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let wanted = false;
const pingSent = new Map<string, number>();

export const useConnection = create<ConnectionState>((set, get) => {
  function handle(msg: ServerMessage) {
    switch (msg.type) {
      case "hello":
        set({ serverVersion: msg.serverVersion });
        break;
      case "pong": {
        const sent = pingSent.get(msg.id);
        pingSent.delete(msg.id);
        if (sent !== undefined) set({ lastPongMs: Math.round(performance.now() - sent) });
        break;
      }
      case "error":
        console.warn("[claudix] server error", msg.code, msg.message);
        break;
    }
  }

  function open() {
    if (socket && socket.readyState <= WebSocket.OPEN) return;
    set({ status: "connecting" });
    const ws = new WebSocket(`${WS_URL}${WS_PATH}`);
    socket = ws;
    ws.onopen = () => {
      retry = 0;
      set({ status: "open" });
    };
    ws.onmessage = (ev) => {
      try {
        handle(JSON.parse(String(ev.data)) as ServerMessage);
      } catch {
        console.warn("[claudix] bad message", ev.data);
      }
    };
    ws.onclose = () => {
      if (socket === ws) socket = null;
      set({ status: "closed" });
      if (wanted) {
        // Exponential backoff, capped at 10s.
        const delay = Math.min(10_000, 500 * 2 ** retry++);
        retryTimer = setTimeout(open, delay);
      }
    };
  }

  return {
    status: "idle",
    serverVersion: null,
    lastPongMs: null,
    connect: () => {
      wanted = true;
      open();
    },
    disconnect: () => {
      wanted = false;
      if (retryTimer) clearTimeout(retryTimer);
      socket?.close();
      socket = null;
      set({ status: "idle" });
    },
    send: (msg) => {
      if (!socket || socket.readyState !== WebSocket.OPEN) return false;
      if (msg.type === "ping") pingSent.set(msg.id, performance.now());
      socket.send(JSON.stringify(msg));
      return get().status === "open";
    },
  };
});
