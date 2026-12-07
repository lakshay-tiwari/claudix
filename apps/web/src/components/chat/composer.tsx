"use client";

import { forwardRef, useImperativeHandle, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, Square } from "lucide-react";
import type { ChatPermissionMode, EffortLevel } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { ModelPicker } from "./model-picker";

const MODES: { value: ChatPermissionMode; label: string; hint: string }[] = [
  { value: "default", label: "Ask", hint: "Claude asks before editing files or running commands" },
  { value: "acceptEdits", label: "Auto-edit", hint: "File edits are applied without asking; commands still ask" },
  { value: "plan", label: "Plan", hint: "Claude explores and proposes a plan without changing anything" },
];

export interface ComposerHandle {
  /** Replace the draft and focus the input (used by the suggestion chips). */
  fill: (text: string) => void;
}

interface Props {
  placeholder: string;
  running: boolean;
  disabled?: boolean;
  disabledReason?: string;
  mode: ChatPermissionMode;
  onModeChange: (mode: ChatPermissionMode) => void;
  model: string | null;
  effort: EffortLevel | null;
  onModelChange: (model: string | null, effort: EffortLevel | null) => void;
  onSubmit: (text: string) => boolean;
  onStop?: () => void;
  /** Larger, centred variant for the start screen. */
  hero?: boolean;
}

export const Composer = forwardRef<ComposerHandle, Props>(function Composer(
  { placeholder, running, disabled, disabledReason, mode, onModeChange, model, effort, onModelChange, onSubmit, onStop, hero },
  handle,
) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const canSend = !disabled && !running && text.trim().length > 0;

  const resize = (el: HTMLTextAreaElement) => {
    el.style.height = "";
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  };

  useImperativeHandle(handle, () => ({
    fill: (t) => {
      setText(t);
      requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        resize(el);
        el.focus();
        el.setSelectionRange(t.length, t.length);
      });
    },
  }));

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
    <div className={hero ? "w-full" : "mx-auto w-full max-w-3xl px-6 pb-4"}>
      <div className="rounded-2xl border bg-composer shadow-[0_1px_2px_rgb(0_0_0/0.04),0_4px_16px_rgb(0_0_0/0.06)] transition-[border-color,box-shadow] focus-within:border-ring/60 dark:shadow-[0_4px_20px_rgb(0_0_0/0.25)]">
        <textarea
          ref={ref}
          value={text}
          rows={hero ? 2 : 1}
          placeholder={disabled && disabledReason ? disabledReason : placeholder}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            resize(e.target);
          }}
          onKeyDown={onKeyDown}
          aria-label="Message"
          className={`block max-h-80 w-full resize-none bg-transparent px-4 pt-3.5 pb-1 outline-none placeholder:text-muted-foreground disabled:opacity-60 ${hero ? "min-h-14 text-[15px]" : "text-[15px]"}`}
        />
        <div className="flex items-center gap-2 px-2.5 pt-1 pb-2.5">
          <div role="radiogroup" aria-label="Permission mode" className="flex items-center rounded-lg border p-0.5">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={mode === m.value}
                title={m.hint}
                onClick={() => onModeChange(m.value)}
                className={`rounded-md px-2.5 py-1 text-[13px] transition-colors ${
                  mode === m.value ? "bg-muted text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <ModelPicker model={model} effort={effort} onChange={onModelChange} />
            {running ? (
              <Button size="icon-sm" variant="secondary" className="size-8 rounded-lg" onClick={onStop} aria-label="Stop">
                <Square className="fill-current" />
              </Button>
            ) : (
              <Button
                size="icon-sm"
                onClick={submit}
                disabled={!canSend}
                aria-label="Send"
                className="size-8 rounded-lg bg-brand text-white hover:bg-brand/90 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
              >
                <ArrowUp />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
