"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

export interface NavPrompt {
  id: string;
  text: string;
}

function promptElement(scroller: HTMLElement | null, id: string) {
  return scroller?.querySelector<HTMLElement>(`[data-prompt-id="${CSS.escape(id)}"]`) ?? null;
}

/**
 * Right-edge navigator for the user's prompts in a conversation: one mark per
 * prompt, the one in view highlighted. Hovering shows the prompts as a list;
 * clicking jumps to that prompt.
 */
export function PromptNavigator({ prompts, scroller }: { prompts: NavPrompt[]; scroller: RefObject<HTMLDivElement | null> }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  const promptsRef = useRef(prompts);
  useEffect(() => {
    promptsRef.current = prompts;
  });
  // Changes only when a prompt is added or removed, not on every streamed chunk of Claude's reply.
  const promptKey = prompts.map((p) => p.id).join("|");

  // The prompt in view is the last one whose top has passed the upper third of the viewport.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !promptKey) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = el.getBoundingClientRect().top + el.clientHeight / 3;
      const list = promptsRef.current;
      let current = list[0]?.id ?? null;
      for (const p of list) {
        const node = promptElement(el, p.id);
        if (node && node.getBoundingClientRect().top <= line) current = p.id;
      }
      // Only set state when the highlighted prompt actually changes.
      if (current !== activeRef.current) {
        activeRef.current = current;
        setActiveId(current);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [promptKey, scroller]);

  const jump = (id: string) => {
    promptElement(scroller.current, id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    activeRef.current = id;
    setActiveId(id);
    // A mouse click shouldn't leave focus inside, which would keep the list open after the pointer leaves.
    if (document.activeElement instanceof HTMLElement && !document.activeElement.matches(":focus-visible")) document.activeElement.blur();
  };

  if (prompts.length < 2) return null;

  return (
    <nav aria-label="Your prompts" className="group/nav absolute top-1/2 right-2 z-10 hidden -translate-y-1/2 sm:block">
      {/* Marks */}
      <div className="flex max-h-[60vh] flex-col items-end gap-2 overflow-hidden py-2 pr-1 pl-3">
        {prompts.map((p, n) => (
          <button
            key={p.id}
            type="button"
            onClick={() => jump(p.id)}
            aria-label={`Prompt ${n + 1}: ${p.text.slice(0, 80)}`}
            aria-current={p.id === activeId ? "true" : undefined}
            className={`h-[3px] shrink-0 rounded-full transition-all ${
              p.id === activeId ? "w-5 bg-foreground" : "w-3 bg-muted-foreground/40 hover:bg-muted-foreground"
            }`}
          />
        ))}
      </div>

      {/* List on hover / keyboard focus. The right padding bridges the gap to the marks. */}
      <div className="pointer-events-none absolute top-1/2 right-full -translate-y-1/2 pr-1 opacity-0 transition-opacity duration-150 group-focus-within/nav:pointer-events-auto group-focus-within/nav:opacity-100 group-hover/nav:pointer-events-auto group-hover/nav:opacity-100">
        <ol className="max-h-[60vh] w-72 overflow-y-auto rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg">
          {prompts.map((p, n) => (
            <li key={p.id}>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => jump(p.id)}
                title={p.text}
                className={`flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors ${
                  p.id === activeId ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                }`}
              >
                <span className="w-4 shrink-0 text-right text-[11px] tabular-nums opacity-60">{n + 1}</span>
                <span className="line-clamp-2">{p.text.trim().replace(/\s+/g, " ")}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}
