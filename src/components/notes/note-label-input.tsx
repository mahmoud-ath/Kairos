"use client";

import { Tag, X } from "lucide-react";
import { useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { NOTE_LABEL_LIMIT, NOTE_LABEL_MAX_LENGTH } from "@/lib/constants";
import {
  addNoteLabels,
  parseNoteLabelInput,
  removeNoteLabel,
} from "@/lib/notes";

/**
 * Labels for one note: chips with a remove button, plus a small input that
 * accepts a label on Enter or comma. Existing labels are offered as
 * suggestions so spellings stay consistent across the board.
 */
export function NoteLabelInput({
  labels,
  onChange,
  suggestions = [],
  ariaLabel = "Add label",
}: {
  labels: readonly string[];
  onChange: (labels: string[]) => void;
  suggestions?: readonly string[];
  ariaLabel?: string;
}) {
  const [draft, setDraft] = useState("");
  const listId = useId();

  function commit(raw: string) {
    const parsed = parseNoteLabelInput(raw);
    if (parsed.length === 0) {
      setDraft("");
      return;
    }
    onChange(addNoteLabels(labels, parsed));
    setDraft("");
  }

  const atLimit = labels.length >= NOTE_LABEL_LIMIT;
  const availableSuggestions = suggestions.filter(
    (suggestion) =>
      !labels.some((label) => label.toLowerCase() === suggestion.toLowerCase()),
  );

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Tag className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      {labels.map((label) => (
        <span
          key={label}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-background/60 px-2 py-0.5 text-[11px] font-medium"
        >
          {label}
          <button
            type="button"
            aria-label={`Remove label ${label}`}
            onClick={() => onChange(removeNoteLabel(labels, label))}
            className="grid h-4 w-4 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </span>
      ))}
      <Input
        list={listId}
        value={draft}
        maxLength={NOTE_LABEL_MAX_LENGTH}
        aria-label={ariaLabel}
        placeholder={atLimit ? "Label limit reached" : "Add label…"}
        disabled={atLimit && draft.length === 0}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            commit(draft);
          } else if (event.key === "Backspace" && draft.length === 0 && labels.length > 0) {
            onChange(labels.slice(0, -1));
          }
        }}
        onBlur={() => commit(draft)}
        className="h-7 min-w-28 flex-1 border-0 bg-transparent px-1 text-xs shadow-none focus-visible:ring-0"
      />
      <datalist id={listId}>
        {availableSuggestions.map((suggestion) => (
          <option key={suggestion} value={suggestion} />
        ))}
      </datalist>
    </div>
  );
}
