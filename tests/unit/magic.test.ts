import { describe, expect, it } from "vitest";

import { UNCATEGORIZED_ID } from "@/lib/categories";
import {
  DEFAULT_MAGIC_FILTERS,
  magicCandidates,
  pickMagicCandidate,
  type MagicFilters,
} from "@/lib/magic";
import type { TaskDTO } from "@/types/kairos";

function task(overrides: Partial<TaskDTO> & { id: string }): TaskDTO {
  return {
    title: "Task",
    notes: null,
    status: "TODO",
    categoryId: null,
    parentId: null,
    scheduledDate: null,
    dueDate: null,
    position: 0,
    pinned: false,
    createdAt: "2026-10-01T08:00:00.000Z",
    updatedAt: "2026-10-01T08:00:00.000Z",
    completedAt: null,
    habitId: null,
    subtasks: [],
    ...overrides,
  };
}

const work = "cat-work";
const home = "cat-home";

const roadmap = task({
  id: "roadmap",
  title: "Draft the Q4 roadmap",
  categoryId: work,
  scheduledDate: "2026-10-20",
  subtasks: [
    { id: "outline", title: "Outline the themes", status: "TODO", position: 0, completedAt: null },
    { id: "review", title: "Review with the team", status: "DONE", position: 1, completedAt: null },
  ],
});

const groceries = task({ id: "groceries", title: "Buy groceries", categoryId: home });
const loose = task({ id: "loose", title: "Call the dentist", categoryId: null });
const finished = task({
  id: "finished",
  title: "Send the invoice",
  status: "DONE",
  categoryId: work,
});
const habitDay = task({ id: "floss", title: "Floss", habitId: "habit-1", categoryId: home });
const doneParent = task({
  id: "archive",
  title: "Archive the year",
  status: "DONE",
  categoryId: work,
  subtasks: [
    // Stale data: the parent is done but this row is still open.
    { id: "orphan", title: "Mail the box", status: "TODO", position: 0, completedAt: null },
  ],
});

const tasks = [roadmap, groceries, loose, finished, habitDay, doneParent];

const ids = (filters?: Partial<MagicFilters>) =>
  magicCandidates(tasks, { ...DEFAULT_MAGIC_FILTERS, ...filters }).map((candidate) => candidate.id);

describe("magic candidates", () => {
  it("draws from open work only", () => {
    expect(ids()).toEqual(["roadmap", "outline", "groceries", "loose"]);
  });

  it("leaves out habit instances, which belong to Today and the habits page", () => {
    expect(ids()).not.toContain("floss");
  });

  it("leaves out subtasks of a completed parent", () => {
    expect(ids()).not.toContain("orphan");
  });

  it("leaves out completed subtasks", () => {
    expect(ids()).not.toContain("review");
  });

  it("describes a subtask by its parent and category", () => {
    const outline = magicCandidates(tasks).find((candidate) => candidate.id === "outline");
    expect(outline).toMatchObject({
      kind: "subtask",
      parentId: "roadmap",
      parentTitle: "Draft the Q4 roadmap",
      categoryId: work,
      scheduledDate: "2026-10-20",
    });
  });

  it("carries subtask progress on a top-level task", () => {
    const parent = magicCandidates(tasks).find((candidate) => candidate.id === "roadmap");
    expect(parent).toMatchObject({ kind: "parent", subtasksDone: 1, subtasksTotal: 2 });
  });

  it("narrows to one category", () => {
    expect(ids({ categoryId: home })).toEqual(["groceries"]);
  });

  it("treats the uncategorized bucket as a category of its own", () => {
    expect(ids({ categoryId: UNCATEGORIZED_ID })).toEqual(["loose"]);
  });

  it("narrows to parents or to subtasks", () => {
    expect(ids({ type: "parent" })).toEqual(["roadmap", "groceries", "loose"]);
    expect(ids({ type: "subtask" })).toEqual(["outline"]);
  });

  it("combines the category and type filters", () => {
    expect(ids({ categoryId: work, type: "subtask" })).toEqual(["outline"]);
    expect(ids({ categoryId: home, type: "subtask" })).toEqual([]);
  });
});

describe("drawing a task", () => {
  const candidates = magicCandidates(tasks);

  it("returns nothing when the pool is empty", () => {
    expect(pickMagicCandidate([])).toBeNull();
  });

  it("lands on the first task when the draw is at zero", () => {
    expect(pickMagicCandidate(candidates, { random: () => 0 })?.id).toBe("roadmap");
  });

  it("lands on the last task when the draw is at one", () => {
    // `random()` never returns 1 in practice, but an injected source can — the
    // index must still be inside the array.
    expect(pickMagicCandidate(candidates, { random: () => 1 })?.id).toBe("loose");
  });

  it("reaches every candidate across the unit interval", () => {
    const drawn = candidates.map(
      (_, index) =>
        pickMagicCandidate(candidates, { random: () => (index + 0.5) / candidates.length })?.id,
    );
    expect(drawn).toEqual(candidates.map((candidate) => candidate.id));
  });

  it("does not redraw the task on screen", () => {
    const pick = pickMagicCandidate(candidates, { random: () => 0, excludeId: "roadmap" });
    expect(pick?.id).toBe("outline");
  });

  it("repeats the only candidate rather than drawing nothing", () => {
    const only = candidates.filter((candidate) => candidate.id === "loose");
    expect(pickMagicCandidate(only, { excludeId: "loose" })?.id).toBe("loose");
  });
});
