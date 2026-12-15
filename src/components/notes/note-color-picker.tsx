"use client";

import { Check } from "lucide-react";

import { NOTE_COLORS, noteColorSwatch } from "@/lib/notes";
import { cn } from "@/lib/utils";
import type { NoteColor } from "@/types/kairos";

/**
 * The row of sticky-note colours. Each button is a radio-style toggle:
 * `aria-pressed` says which one is chosen, the title names the colour.
 */
export function NoteColorPicker({
  value,
  onChange,
  label = "Note color",
}: {
  value: NoteColor;
  onChange: (color: NoteColor) => void;
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {NOTE_COLORS.map((color) => {
        const active = color.id === value;
        return (
          <button
            key={color.id}
            type="button"
            aria-label={color.label}
            aria-pressed={active}
            title={color.label}
            onClick={() => onChange(color.id)}
            className={cn(
              "grid h-6 w-6 place-items-center rounded-full border border-black/10 transition-transform hover:scale-110 dark:border-white/15",
              noteColorSwatch(color.id),
              active && "ring-2 ring-ring ring-offset-1 ring-offset-background",
            )}
          >
            {active ? (
              <Check className="h-3 w-3 text-foreground" aria-hidden="true" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
