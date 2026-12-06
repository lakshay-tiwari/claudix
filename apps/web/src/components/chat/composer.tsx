"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, Square } from "lucide-react";
import type { ChatPermissionMode } from "@claudix/shared";
import { Button } from "@/components/ui/button";

const MODES: { value: ChatPermissionMode; label: string; hint: string }[] = [
  { value: "default", label: "Ask before changes", hint: "Claude asks before editing files or running commands" },
  { value: "acceptEdits", label: "Auto-accept edits", hint: "File edits are applied without asking; commands still ask" },
  { value: "plan", label: "Plan only", hint: "Claude explores and proposes a plan without changing anything" },
];

interface Props {
  placeholder: string;
  running: boolean;
  disabled?: boolean;
  disabledReason?: string;
  mode: ChatPermissionMode;
  onModeChange: (mode: ChatPermissionMode) => void;
  onSubmit: (text: string) => boolean;
  onStop?: () => void;
}

export function Composer({ placeholder, running, disabled, disabledReason, mode, onModeChange, onSubmit, onStop }: Props) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const canSend = !disabled && !running && text.trim().length > 0;

  function submit() {
    if (!canSend) return;
    if (onSubmit(text.trim())) {
      setText("");
      requestAnimationFrame(() => ref.current && (ref.current.style.height = ""));
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-6 pb-5">
      <div className="rounded-xl border bg-card shadow-xs transition-[border-color,box-shadow] focus-within:border-ring/60 focus-within:shadow-sm">
        <textarea
          ref={ref}
          value={text}
          rows={2}
          placeholder={disabled && disabledReason ? disabledReason : placeholder}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            e.target.style.height = "";
            e.target.style.height = `${Math.min(e.target.scrollHeight, 280)}px`;
          }}
          onKeyDown={onKeyDown}
          aria-label="Message"
          className="block max-h-[280px] w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-sm outline-none placeholder:text-muted-foreground disabled:opacity-60"
        />
        <div className="flex items-center justify-between px-2 pb-2">
          <select
            value={mode}
            onChange={(e) => onModeChange(e.target.value as ChatPermissionMode)}
            title={MODES.find((m) => m.value === mode)?.hint}
            aria-label="Permission mode"
            className="rounded-md bg-transparent px-1.5 py-1 text-xs text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {MODES.map((m) => (
              <option key={m.value} value={m.value} className="bg-popover text-popover-foreground">
                {m.label}
              </option>
            ))}
          </select>
          {running ? (
            <Button size="icon-sm" variant="secondary" onClick={onStop} aria-label="Stop">
              <Square className="fill-current" />
            </Button>
          ) : (
            <Button size="icon-sm" onClick={submit} disabled={!canSend} aria-label="Send">
              <ArrowUp />
            </Button>
          )}
        </div>
      </div>
      <p className="mt-1.5 text-center text-[11px] text-muted-foreground/70">Enter to send · Shift+Enter for a new line</p>
    </div>
  );
}
