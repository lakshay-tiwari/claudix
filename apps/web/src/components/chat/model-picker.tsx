"use client";

import { useEffect } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { EffortLevel, ModelOption } from "@claudix/shared";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EFFORT_LABEL, modelLabel, useModels } from "@/store/models";

/** The aliases Claude Code offers in its own /model picker; everything else goes under "More models". */
const PRIMARY = new Set(["default", "opus", "fable", "sonnet", "haiku"]);

function ModelRow({ m, selected, onSelect }: { m: ModelOption; selected: boolean; onSelect: () => void }) {
  return (
    <DropdownMenuItem onClick={onSelect} className="items-start gap-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="text-sm">{m.displayName}</div>
        <div className="text-xs text-muted-foreground">{m.description}</div>
      </div>
      <Check className={`mt-0.5 size-4 shrink-0 ${selected ? "opacity-100" : "opacity-0"}`} />
    </DropdownMenuItem>
  );
}

export function ModelPicker({
  model,
  effort,
  onChange,
  disabled,
}: {
  model: string | null;
  effort: EffortLevel | null;
  onChange: (model: string | null, effort: EffortLevel | null) => void;
  disabled?: boolean;
}) {
  const { models, loaded, error, load } = useModels();
  useEffect(() => {
    void load();
  }, [load]);

  const current = model ?? "default";
  const selected = models.find((m) => m.value === current);
  const efforts = selected?.efforts ?? [];
  const primary = models.filter((m) => PRIMARY.has(m.value));
  const more = models.filter((m) => !PRIMARY.has(m.value));
  // "default" is Claude Code's default model: store it as null so the CLI keeps choosing.
  const pick = (value: string) => {
    const next = models.find((m) => m.value === value);
    const keepEffort = effort && next?.efforts.includes(effort) ? effort : null;
    onChange(value === "default" ? null : value, keepEffort);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label="Model"
        className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] text-foreground/90 transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50 data-popup-open:bg-muted"
      >
        <span>{loaded || model ? modelLabel(models, model) : "Model"}</span>
        {effort && <span className="text-muted-foreground">{EFFORT_LABEL[effort]}</span>}
        <ChevronDown className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" sideOffset={8} className="w-72">
        {error && <div className="px-2 py-1.5 text-xs text-danger">Couldn&apos;t load models: {error}</div>}
        {!loaded && <div className="px-2 py-1.5 text-xs text-muted-foreground">Loading models…</div>}
        <DropdownMenuGroup>
          {primary.map((m) => (
            <ModelRow key={m.value} m={m} selected={m.value === current} onSelect={() => pick(m.value)} />
          ))}
        </DropdownMenuGroup>
        {more.length > 0 && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="py-2 text-sm">More models</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-80 w-72">
              {more.map((m) => (
                <ModelRow key={m.value} m={m} selected={m.value === current} onSelect={() => pick(m.value)} />
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        {efforts.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="py-2 text-sm">
                Effort
                <span className="ml-auto pr-1 text-xs text-muted-foreground">{effort ? EFFORT_LABEL[effort] : "Model default"}</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-44">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Thinking effort</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={effort ?? "auto"} onValueChange={(v) => onChange(model, v === "auto" ? null : (v as EffortLevel))}>
                    <DropdownMenuRadioItem value="auto">Model default</DropdownMenuRadioItem>
                    {efforts.map((e) => (
                      <DropdownMenuRadioItem key={e} value={e}>
                        {EFFORT_LABEL[e]}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
