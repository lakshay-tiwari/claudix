"use client";

import { useConnection } from "@/store/connection";

const LABEL = { idle: "Offline", connecting: "Connecting…", open: "Connected", closed: "Disconnected" } as const;
const DOT = { idle: "bg-muted-foreground", connecting: "bg-warn", open: "bg-ok", closed: "bg-danger" } as const;

/** Shows the WebSocket state. The connection itself is owned by AppShell, so it stays up when the sidebar is hidden. */
export function ConnectionIndicator({ compact }: { compact?: boolean }) {
  const { status, serverVersion } = useConnection();

  return (
    <div className={`flex items-center gap-1.5 text-muted-foreground ${compact ? "text-[11px]" : "gap-2 px-3 py-2 text-xs"}`} title={serverVersion ? `Server v${serverVersion}` : undefined}>
      <span className={`size-1.5 rounded-full ${DOT[status]}`} />
      {LABEL[status]}
    </div>
  );
}
