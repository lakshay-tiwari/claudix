"use client";

import { useEffect } from "react";
import { useConnection } from "@/store/connection";

const LABEL = { idle: "Offline", connecting: "Connecting…", open: "Connected", closed: "Disconnected" } as const;
const DOT = { idle: "bg-zinc-500", connecting: "bg-amber-500", open: "bg-emerald-500", closed: "bg-red-500" } as const;

/** Owns the app's WebSocket lifetime and shows its state. */
export function ConnectionIndicator() {
  const { status, serverVersion, connect, disconnect } = useConnection();

  useEffect(() => {
    connect();
    return disconnect;
  }, [connect, disconnect]);

  return (
    <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground" title={serverVersion ? `Server v${serverVersion}` : undefined}>
      <span className={`size-1.5 rounded-full ${DOT[status]}`} />
      {LABEL[status]}
    </div>
  );
}
