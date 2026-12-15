"use client";

import { Check, Dices, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { useAppData } from "@/components/app-data";
import { LinkifiedText } from "@/components/linkified-text";
import { celebrateCompletion } from "@/components/tasks/celebration";
import { DateChip, SubtaskProgressLabel } from "@/components/tasks/task-bits";
import { CategoryGlyph } from "@/components/taxonomy/category-glyph";
import { Button } from "@/components/ui/button";
import { UNCATEGORIZED_COLOR, UNCATEGORIZED_ID } from "@/lib/categories";
import { UNCATEGORIZED_LABEL } from "@/lib/constants";
import { compareDateOnly } from "@/lib/dates";
import {
  DEFAULT_MAGIC_FILTERS,
  magicCandidates,
  pickMagicCandidate,
  type MagicCandidate,
  type MagicFilters,
  type MagicTypeFilter,
} from "@/lib/magic";
import { setTaskStatusAction } from "@/server/actions/tasks";
import type { TaskDTO } from "@/types/kairos";

/** The type filter, in the order the select offers them. */
const TYPE_OPTIONS: { value: MagicTypeFilter; label: string }[] = [
  { value: "any", label: "Parents & subtasks" },
  { value: "parent", label: "Parent tasks" },
  { value: "subtask", label: "Subtasks" },
];

/**
 * One open task, drawn at random.
 *
 * The first draw happens on the server (`/magic` passes the id in), so the card
 * is part of the page that was painted instead of popping in after hydration.
 * Every later draw — a filter change, "Pick another", finishing the task — is
 * client-side, because those are interactions.
 *
 * Filters are local state: they describe this page only and must not follow the
 * reader into another view.
 */
export function MagicView({
  tasks,
  initialPickId,
}: {
  /** Every top-level task; the candidate rules flatten out the subtasks. */
  tasks: TaskDTO[];
  /** The task the server drew, if the pool was not empty. */
  initialPickId: string | null;
}) {
  const { categories, today } = useAppData();
  const router = useRouter();
  const [filters, setFilters] = useState<MagicFilters>(DEFAULT_MAGIC_FILTERS);
  const [pickId, setPickId] = useState<string | null>(initialPickId);
  // Tasks finished from this card are hidden straight away: `router.refresh()`
  // lands a moment later, and the draw must not offer the row it just closed.
  const [finishedIds, setFinishedIds] = useState<readonly string[]>([]);
  const [completing, setCompleting] = useState(false);
  const [, startTransition] = useTransition();

  const pool = useMemo(
    () =>
      magicCandidates(tasks, filters).filter(
        (candidate) => !finishedIds.includes(candidate.id),
      ),
    [tasks, filters, finishedIds],
  );
  const pick = useMemo(
    () => pool.find((candidate) => candidate.id === pickId) ?? null,
    [pool, pickId],
  );

  const filtersActive =
    filters.categoryId !== null || filters.type !== DEFAULT_MAGIC_FILTERS.type;

  const category = pick?.categoryId
    ? (categories.find((candidate) => candidate.id === pick.categoryId) ?? null)
    : null;

  /** Draw again from a pool, keeping the card on screen when nothing is left. */
  function drawFrom(next: readonly MagicCandidate[], excludeId: string | null) {
    setPickId(pickMagicCandidate(next, { excludeId })?.id ?? null);
  }

  function changeCategory(value: string) {
    const next: MagicFilters = { ...filters, categoryId: value === "" ? null : value };
    setFilters(next);
    // A new pool deserves a card from that pool, not whatever survives of the
    // old draw.
    drawFrom(
      magicCandidates(tasks, next).filter((candidate) => !finishedIds.includes(candidate.id)),
      pickId,
    );
  }

  function changeType(value: MagicTypeFilter) {
    const next: MagicFilters = { ...filters, type: value };
    setFilters(next);
    drawFrom(
      magicCandidates(tasks, next).filter((candidate) => !finishedIds.includes(candidate.id)),
      pickId,
    );
  }

  function resetFilters() {
    setFilters(DEFAULT_MAGIC_FILTERS);
    drawFrom(
      magicCandidates(tasks, DEFAULT_MAGIC_FILTERS).filter(
        (candidate) => !finishedIds.includes(candidate.id),
      ),
      pickId,
    );
  }

  function pickAnother() {
    drawFrom(pool, pickId);
  }

  async function complete() {
    if (!pick) return;
    setCompleting(true);
    const result = await setTaskStatusAction({ id: pick.id, status: "DONE" });
    setCompleting(false);

    if (!result.ok) {
      toast.error("Couldn't complete the task", { description: result.error });
      return;
    }

    celebrateCompletion(pick.kind === "subtask" ? "subtask" : "task", pick.title);

    // Completing a parent completes its subtasks too (the server enforces it),
    // so those must leave the pool even though this render still shows them open.
    const closed =
      pick.kind === "parent"
        ? [
            pick.id,
            ...(tasks.find((task) => task.id === pick.id)?.subtasks.map((subtask) => subtask.id) ??
              []),
          ]
        : [pick.id];
    const remaining = pool.filter((candidate) => !closed.includes(candidate.id));
    setFinishedIds((previous) => [...previous, ...closed]);
    setPickId(pickMagicCandidate(remaining, { excludeId: pick.id })?.id ?? null);

    // Sidebar counters and every other view are stale now.
    startTransition(() => router.refresh());
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-6 sm:px-6">
      <header>
        <h1 className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
          Magic Task
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">
          One open task, drawn at random. Finish it, and the next one is already waiting.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Filter by category"
          value={filters.categoryId ?? ""}
          onChange={(event) => changeCategory(event.target.value)}
          className="h-8 max-w-48 rounded-md border border-border bg-background px-2 text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">All categories</option>
          {categories.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
          <option value={UNCATEGORIZED_ID}>{UNCATEGORIZED_LABEL}</option>
        </select>

        <select
          aria-label="Filter by task type"
          value={filters.type}
          onChange={(event) => changeType(event.target.value as MagicTypeFilter)}
          className="h-8 max-w-48 rounded-md border border-border bg-background px-2 text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <Button
          variant="outline"
          size="sm"
          className="h-8"
          onClick={pickAnother}
          disabled={pool.length === 0}
        >
          <Dices className="mr-1.5 h-3.5 w-3.5" />
          Pick another
        </Button>

        <span className="ml-auto text-xs tabular-nums text-muted-foreground">
          {pool.length} open task{pool.length === 1 ? "" : "s"}
        </span>
      </div>

      {pick ? (
        <section
          key={pick.id}
          aria-live="polite"
          aria-label="The task to focus on"
          className="animate-fade-up rounded-xl border border-border bg-gradient-to-br from-primary/10 via-card to-card p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Drawn for you
            </span>
            <span>{pick.kind === "subtask" ? "Subtask" : "Task"}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex min-w-0 items-center gap-1.5">
              {category ? (
                <>
                  <CategoryGlyph icon={category.icon} color={category.color} className="h-3.5 w-3.5" />
                  <span className="truncate">{category.name}</span>
                </>
              ) : (
                <>
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: UNCATEGORIZED_COLOR }}
                  />
                  <span className="truncate">{UNCATEGORIZED_LABEL}</span>
                </>
              )}
            </span>
          </div>

          <h2 className="mt-3 text-xl font-semibold leading-snug tracking-tight">{pick.title}</h2>

          {pick.parentTitle ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Subtask of <span className="font-medium text-foreground">{pick.parentTitle}</span>
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            {pick.scheduledDate ? (
              <DateChip
                date={pick.scheduledDate}
                today={today}
                kind="scheduled"
                overdue={compareDateOnly(pick.scheduledDate, today) < 0}
              />
            ) : null}
            {pick.dueDate ? (
              <DateChip
                date={pick.dueDate}
                today={today}
                kind="due"
                overdue={compareDateOnly(pick.dueDate, today) < 0}
              />
            ) : null}
            {pick.subtasksTotal > 0 ? (
              <SubtaskProgressLabel done={pick.subtasksDone} total={pick.subtasksTotal} />
            ) : null}
          </div>

          {pick.notes ? (
            <p className="mt-3 line-clamp-3 break-words whitespace-pre-line rounded-md bg-background/60 p-3 text-sm text-muted-foreground">
              <LinkifiedText text={pick.notes} />
            </p>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button onClick={() => void complete()} disabled={completing} aria-busy={completing}>
              <Check className="mr-1.5 h-4 w-4" />
              {completing ? "Finishing…" : "Mark complete"}
            </Button>
            <Button variant="outline" asChild>
              <Link href="/tasks" prefetch={false}>
                Open in All Tasks
              </Link>
            </Button>
          </div>
        </section>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-6 py-12 text-center">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-muted text-muted-foreground">
            <Dices className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-medium">
              {filtersActive ? "Nothing left in this pool" : "Nothing to draw yet"}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
              {filtersActive
                ? "No open task matches these filters. Widen them to draw from more work."
                : "Every task here is finished. Add one and come back."}
            </p>
          </div>
          {filtersActive ? (
            <Button size="sm" onClick={resetFilters}>
              <X className="mr-1.5 h-3.5 w-3.5" />
              Reset filters
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
