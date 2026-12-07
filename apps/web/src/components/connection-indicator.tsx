"use client";

import { useEffect } from "react";
import { useConnection } from "@/store/connection";

const LABEL = { idle: "Offline", connecting: "Connecting…", open: "Connected", closed: "Disconnected" } as const;
const DOT = { idle: "bg-muted-foreground", connecting: "bg-warn", open: "bg-ok", closed: "bg-danger" } as const;

/** Owns the app's WebSocket lifetime and shows its state. */
export function ConnectionIndicator({ compact }: { compact?: boolean }) {
  const { status, serverVersion, connect, disconnect } = useConnection();

  useEffect(() => {
    connect();
    return disconnect;
  }, [connect, disconnect]);

  return (
    <div className={`flex items-center gap-1.5 text-muted-foreground ${compact ? "text-[11px]" : "gap-2 px-3 py-2 text-xs"}`} title={serverVersion ? `Server v${serverVersion}` : undefined}>
      <span className={`size-1.5 rounded-full ${DOT[status]}`} />
      {LABEL[status]}
    </div>
  );
}
