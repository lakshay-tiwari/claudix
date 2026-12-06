"use client";

import { useEffect, useState } from "react";
import { Activity, RefreshCw, Server, Unplug } from "lucide-react";
import type { HealthResponse } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { SERVER_URL } from "@/lib/env";
import { useConnection } from "@/store/connection";

export function StatusPanel() {
  const { status, serverVersion, lastPongMs, connect, disconnect, send } = useConnection();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  function refresh() {
    return api<HealthResponse>("/health").then(
      (h) => {
        setHealth(h);
        setHealthError(null);
      },
      (err: unknown) => {
        setHealth(null);
        setHealthError(err instanceof Error ? err.message : String(err));
      },
    );
  }

  useEffect(() => {
    connect();
    void api<HealthResponse>("/health").then(setHealth, (err: unknown) => setHealthError(String(err)));
    return disconnect;
  }, [connect, disconnect]);

  const dot = status === "open" ? "bg-emerald-500" : status === "connecting" ? "bg-amber-500" : "bg-red-500";

  return (
    <div className="w-full max-w-md rounded-xl border bg-card p-5 text-sm">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-base font-medium tracking-tight">Claudix</h1>
        <span className="flex items-center gap-2 text-muted-foreground">
          <span className={`size-2 rounded-full ${dot}`} />
          {status}
        </span>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-muted-foreground">
        <dt className="flex items-center gap-2"><Server className="size-3.5" />Server</dt>
        <dd className="truncate font-mono text-foreground">{SERVER_URL}</dd>
        <dt>Health</dt>
        <dd className="text-foreground">{health ? `ok · v${health.version} · up ${health.uptimeSec}s` : (healthError ?? "…")}</dd>
        <dt>Agent SDK</dt>
        <dd className="text-foreground">{health ? (health.agentSdk.installed ? "installed" : "missing") : "…"}</dd>
        <dt>Config</dt>
        <dd className="truncate font-mono text-foreground">{health?.configPath ?? "…"}</dd>
        <dt>WebSocket</dt>
        <dd className="text-foreground">{serverVersion ? `hello from v${serverVersion}` : "—"}{lastPongMs !== null && ` · ${lastPongMs} ms`}</dd>
      </dl>

      <div className="mt-5 flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => send({ type: "ping", id: crypto.randomUUID() })} disabled={status !== "open"}>
          <Activity /> Ping
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void refresh()}>
          <RefreshCw /> Health
        </Button>
        {status !== "open" && (
          <Button size="sm" variant="ghost" onClick={connect}>
            <Unplug /> Reconnect
          </Button>
        )}
      </div>
    </div>
  );
}
