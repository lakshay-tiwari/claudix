"use client";

import { useState } from "react";
import { Minus, Moon, Plus, Sun } from "lucide-react";
import { DEFAULT_UI, UI_LIMITS } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IgnoredDirsDialog } from "@/components/files/ignored-dirs-dialog";
import { useUi } from "@/store/ui";

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <div className="text-sm">{label}</div>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; icon?: React.ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-md border p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 text-xs transition-colors ${
            value === o.value ? "bg-muted text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 rounded-full transition-colors ${checked ? "bg-primary" : "bg-muted ring-1 ring-border ring-inset"}`}
    >
      <span className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-background shadow-sm transition-transform ${checked ? "translate-x-4" : ""}`} />
    </button>
  );
}

export function SettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { prefs, update, saveError } = useUi();
  const [ignoredOpen, setIgnoredOpen] = useState(false);
  const [lo, hi] = UI_LIMITS.fontSize;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
            <DialogDescription>Saved to ~/.claudix/config.json on this machine.</DialogDescription>
          </DialogHeader>
          <div className="divide-y">
            <Row label="Theme">
              <Segmented
                label="Theme"
                value={prefs.theme}
                onChange={(theme) => update({ theme })}
                options={[
                  { value: "dark", label: "Dark", icon: <Moon className="size-3.5" /> },
                  { value: "light", label: "Light", icon: <Sun className="size-3.5" /> },
                ]}
              />
            </Row>
            <Row label="Text size" hint="Scales the whole interface.">
              <div className="flex items-center gap-1">
                <Button size="icon-xs" variant="outline" aria-label="Smaller text" disabled={prefs.fontSize <= lo} onClick={() => update({ fontSize: prefs.fontSize - 1 })}>
                  <Minus />
                </Button>
                <span className="w-12 text-center text-sm tabular-nums" aria-live="polite">
                  {prefs.fontSize}px
                </span>
                <Button size="icon-xs" variant="outline" aria-label="Larger text" disabled={prefs.fontSize >= hi} onClick={() => update({ fontSize: prefs.fontSize + 1 })}>
                  <Plus />
                </Button>
              </div>
            </Row>
            <Row label="Sidebar" hint="Repositories and conversations.">
              <Switch label="Show sidebar" checked={prefs.showSidebar} onChange={(showSidebar) => update({ showSidebar })} />
            </Row>
            <Row label="Files panel" hint="Explorer and changes.">
              <Switch label="Show files panel" checked={prefs.showExplorer} onChange={(showExplorer) => update({ showExplorer })} />
            </Row>
            <Row label="Ignored folders" hint="Hidden from the explorer only.">
              <Button size="sm" variant="outline" onClick={() => setIgnoredOpen(true)}>
                Edit…
              </Button>
            </Row>
            <Row label="Layout" hint="Panel sizes and visibility.">
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  update({ showSidebar: true, showExplorer: true, sidebarWidth: DEFAULT_UI.sidebarWidth, explorerWidth: DEFAULT_UI.explorerWidth, fontSize: DEFAULT_UI.fontSize })
                }
              >
                Reset
              </Button>
            </Row>
          </div>
          {saveError && <p className="text-xs text-warn">{saveError}</p>}
        </DialogContent>
      </Dialog>
      <IgnoredDirsDialog open={ignoredOpen} onOpenChange={setIgnoredOpen} />
    </>
  );
}
