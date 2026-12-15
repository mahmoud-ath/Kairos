import { describe, expect, it } from "vitest";

import { UNCATEGORIZED_ID } from "@/lib/categories";
import { compareDateOnly } from "@/lib/dates";
import {
  buildSections,
  buildViewCounts,
  COMPLETED_PREVIEW_LIMIT,
  defaultCategoryId,
  defaultScheduledDate,
  isHabitTask,
  isTaskOverdue,
  selectScopedTasks,
} from "@/lib/views";
import type { TaskLike } from "@/lib/views";

const TODAY = "2026-10-04"; // a Sunday

function task(overrides: Partial<TaskLike> & { id: string }): TaskLike {
  return {
    status: "TODO",
    categoryId: null,
    scheduledDate: null,
    dueDate: null,
    position: 0,
    completedAt: null,
    ...overrides,
  };
}

const undated = task({ id: "undated", position: 0 });
const scheduledToday = task({ id: "today", scheduledDate: TODAY, position: 1 });
const yesterday = task({ id: "yesterday", scheduledDate: "2026-10-03", position: 2 });
const overdueBySchedule = task({ id: "overdue-schedule", scheduledDate: "2026-10-02", position: 3 });
const overdueByDue = task({ id: "overdue-due", dueDate: "2026-10-01", position: 4 });
const overdueBoth = task({
  id: "overdue-both",
  scheduledDate: "2026-10-03",
  dueDate: "2026-09-30",
  position: 5,
});
const upcomingA = task({ id: "up-1", scheduledDate: "2026-10-05", position: 6 });
const upcomingB = task({ id: "up-2", scheduledDate: "2026-10-05", position: 7 });
const upcomingLater = task({ id: "up-3", scheduledDate: "2026-10-09", position: 8 });
const categorized = task({ id: "categorized", categoryId: "cat-1", position: 9 });
const doneToday = task({
  id: "done-today",
  status: "DONE",
  scheduledDate: TODAY,
  completedAt: "2026-10-04T09:00:00.000Z",
  position: 10,
});

const allTasks: TaskLike[] = [
  undated,
  scheduledToday,
  yesterday,
  overdueBySchedule,
  overdueByDue,
  overdueBoth,
  upcomingA,
  upcomingB,
  upcomingLater,
  categorized,
  doneToday,
];

describe("overdue rule", () => {
  it("is unfinished and past its deadline or planned day", () => {
    expect(isTaskOverdue(overdueBySchedule, TODAY)).toBe(true);
    expect(isTaskOverdue(overdueByDue, TODAY)).toBe(true);
    expect(isTaskOverdue(overdueBoth, TODAY)).toBe(true);
    expect(isTaskOverdue(yesterday, TODAY)).toBe(true);
    expect(isTaskOverdue(scheduledToday, TODAY)).toBe(false);
    expect(isTaskOverdue(upcomingA, TODAY)).toBe(false);
    expect(isTaskOverdue(doneToday, TODAY)).toBe(false);
  });

  it("treats a task due today as not overdue", () => {
    expect(isTaskOverdue(task({ id: "due-today", dueDate: TODAY }), TODAY)).toBe(false);
  });
});

describe("today view", () => {
  it("shows only today's tasks and leaves overdue work out", () => {
    const sections = buildSections({
      scope: { kind: "today" },
      tasks: allTasks,
      today: TODAY,
      includeCompleted: false,
    });

    expect(sections.map((section) => section.key)).toEqual(["today"]);
    expect(sections[0].tasks.map((t) => t.id)).toEqual(["today"]);

    // Overdue work is a backlog concern: it lives in All Tasks, grouped under
    // the day that makes it late, and never on the day's own page.
    const ids = sections.flatMap((section) => section.tasks.map((t) => t.id));
    expect(ids).not.toContain("yesterday");
    expect(ids).not.toContain("overdue-schedule");
    expect(ids).not.toContain("overdue-due");
    expect(ids).not.toContain("overdue-both");

    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it("can include completed tasks for today", () => {
    const sections = buildSections({
      scope: { kind: "today" },
      tasks: allTasks,
      today: TODAY,
      includeCompleted: true,
    });
    const completed = sections.find((section) => section.kind === "completed");
    expect(completed?.tasks.map((t) => t.id)).toEqual(["done-today"]);
  });
});

describe("all tasks view", () => {
  it("groups by day, latest day first, then unscheduled and completed", () => {
    const sections = buildSections({
      scope: { kind: "all" },
      tasks: allTasks,
      today: TODAY,
      includeCompleted: true,
    });

    expect(sections.map((section) => [section.title, section.kind])).toEqual([
      ["Fri, Oct 9", "upcoming"],
      ["Tomorrow", "upcoming"],
      ["Today", "today"],
      ["Yesterday", "past"],
      ["Fri, Oct 2", "past"],
      ["Thu, Oct 1", "past"],
      ["Wed, Sep 30", "past"],
      ["Unscheduled", "unscheduled"],
      ["Completed", "completed"],
    ]);
  });

  it("runs from the furthest day back to the earliest, with no day repeated", () => {
    const sections = buildSections({
      scope: { kind: "all" },
      tasks: allTasks,
      today: TODAY,
      includeCompleted: false,
    });
    const dates = sections
      .map((section) => section.date)
      .filter((date): date is string => date !== null);

    expect(dates).toEqual([...dates].sort(compareDateOnly).reverse());
  });

  it("shows yesterday as its own group instead of an overdue pile", () => {
    const sections = buildSections({
      scope: { kind: "all" },
      tasks: allTasks,
      today: TODAY,
      includeCompleted: false,
    });
    const yesterdayGroup = sections.find((section) => section.title === "Yesterday");
    expect(yesterdayGroup?.date).toBe("2026-10-03");
    expect(yesterdayGroup?.tasks.map((t) => t.id)).toEqual(["yesterday"]);
  });

  it("puts tasks with no dates in Unscheduled", () => {
    const sections = buildSections({
      scope: { kind: "all" },
      tasks: allTasks,
      today: TODAY,
      includeCompleted: false,
    });
    const unscheduled = sections.find((section) => section.key === "unscheduled");
    expect(unscheduled?.tasks.map((t) => t.id)).toEqual(["undated", "categorized"]);
  });

  it("orders each day by position", () => {
    const sections = buildSections({
      scope: { kind: "all" },
      tasks: allTasks,
      today: TODAY,
      includeCompleted: false,
    });
    const tomorrow = sections.find((section) => section.title === "Tomorrow");
    expect(tomorrow?.tasks.map((t) => t.id)).toEqual(["up-1", "up-2"]);
  });
});

describe("completed view", () => {
  it("orders by completion time, newest first", () => {
    const older = task({
      id: "older",
      status: "DONE",
      completedAt: "2026-10-01T08:00:00.000Z",
    });
    const sections = buildSections({
      scope: { kind: "completed" },
      tasks: [older, doneToday],
      today: TODAY,
      includeCompleted: true,
    });
    expect(sections[0].tasks.map((t) => t.id)).toEqual(["done-today", "older"]);
  });
});

describe("category view", () => {
  it("only shows tasks in that category", () => {
    const sections = buildSections({
      scope: { kind: "category", categoryId: "cat-1" },
      tasks: allTasks,
      today: TODAY,
      includeCompleted: false,
    });
    const ids = sections.flatMap((section) => section.tasks.map((t) => t.id));
    expect(ids).toEqual(["categorized"]);
  });

  it("groups a category by day, latest first, exactly like All Tasks", () => {
    const categorizedTasks = [
      task({ id: "c-overdue", categoryId: "cat-1", scheduledDate: "2026-10-02" }),
      task({ id: "c-today", categoryId: "cat-1", scheduledDate: TODAY }),
      task({ id: "c-up", categoryId: "cat-1", scheduledDate: "2026-10-09" }),
      task({ id: "c-none", categoryId: "cat-1" }),
      task({ id: "other", categoryId: "cat-2", scheduledDate: TODAY }),
    ];
    const sections = buildSections({
      scope: { kind: "category", categoryId: "cat-1" },
      tasks: categorizedTasks,
      today: TODAY,
      includeCompleted: false,
    });
    // No merged "Overdue" bucket: the late task sits under the day it is late for.
    expect(sections.map((section) => section.key)).toEqual([
      "date:2026-10-09",
      "date:2026-10-04",
      "date:2026-10-02",
      "unscheduled",
    ]);
    const sameAsAllTasks = buildSections({
      scope: { kind: "all" },
      tasks: categorizedTasks.filter((candidate) => candidate.categoryId === "cat-1"),
      today: TODAY,
      includeCompleted: false,
    });
    expect(sections.map((section) => section.key)).toEqual(
      sameAsAllTasks.map((section) => section.key),
    );
  });

  it("anchors a late task to its deadline, like All Tasks", () => {
    const late = [
      task({
        id: "late-by-due",
        categoryId: "cat-1",
        scheduledDate: "2026-09-28",
        dueDate: "2026-10-03",
      }),
    ];
    const sections = buildSections({
      scope: { kind: "category", categoryId: "cat-1" },
      tasks: late,
      today: TODAY,
      includeCompleted: false,
    });
    expect(sections[0]?.key).toBe("date:2026-10-03");
    expect(sections[0]?.tasks.map((entry) => entry.id)).toEqual(["late-by-due"]);
  });
});

describe("the completed preview in All Tasks", () => {
  // Fourteen completions, one per hour, so "newest first" is unambiguous.
  const manyDone = Array.from({ length: 14 }, (_, index) =>
    task({
      id: `done-${index}`,
      status: "DONE",
      completedAt: `2026-10-01T${String(index).padStart(2, "0")}:00:00.000Z`,
      position: index,
    }),
  );

  it("previews only the most recent completions", () => {
    const sections = buildSections({
      scope: { kind: "all" },
      tasks: manyDone,
      today: TODAY,
      includeCompleted: true,
    });
    const completed = sections.find((section) => section.kind === "completed");

    expect(completed?.tasks).toHaveLength(COMPLETED_PREVIEW_LIMIT);
    expect(completed?.tasks[0].id).toBe("done-13");
    // The true total travels with the shortened group so the count can say
    // "10 of 14" rather than lying about the size of the history.
    expect(completed?.total).toBe(14);
  });

  it("leaves the whole history in the Completed view", () => {
    const sections = buildSections({
      scope: { kind: "completed" },
      tasks: manyDone,
      today: TODAY,
      includeCompleted: true,
    });
    expect(sections[0].tasks).toHaveLength(14);
    expect(sections[0].total).toBeUndefined();
  });

  it("does not label a short history as shortened", () => {
    const sections = buildSections({
      scope: { kind: "all" },
      tasks: manyDone.slice(0, 3),
      today: TODAY,
      includeCompleted: true,
    });
    const completed = sections.find((section) => section.kind === "completed");

    expect(completed?.tasks).toHaveLength(3);
    expect(completed?.total).toBeUndefined();
  });

  it("still measures every completion when the scope is counted", () => {
    expect(selectScopedTasks({ kind: "all" }, manyDone, TODAY)).toHaveLength(14);
  });
});

describe("view counts", () => {
  it("counts unfinished tasks only, and agrees with the views", () => {
    const counts = buildViewCounts(allTasks, TODAY);
    expect(counts.today).toBe(1); // only what is planned for today
    expect(counts.overdue).toBe(4);
    expect(counts.all).toBe(10); // every unfinished task
    expect(counts.completed).toBe(1);
    expect(counts.open).toBe(10);
    expect(counts.unscheduled).toBe(2);
    expect(counts.byCategory).toEqual({ "cat-1": 1, [UNCATEGORIZED_ID]: 9 });
  });

  it("never shows a task twice in one view", () => {
    const scoped = selectScopedTasks({ kind: "today" }, allTasks, TODAY);
    expect(scoped.map((t) => t.id)).toEqual(["today", "done-today"]);
    expect(new Set(scoped.map((t) => t.id)).size).toBe(scoped.length);
  });

  it("counts every open task exactly once in All Tasks", () => {
    const ids = selectScopedTasks({ kind: "all" }, allTasks, TODAY).map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(allTasks.length);
  });
});

describe("quick-add defaults", () => {
  it("dates a new task to the day it is created in, in every view", () => {
    expect(defaultScheduledDate({ kind: "today" }, TODAY)).toBe(TODAY);
    expect(defaultScheduledDate({ kind: "all" }, TODAY)).toBe(TODAY);
    expect(defaultScheduledDate({ kind: "completed" }, TODAY)).toBe(TODAY);
    expect(defaultScheduledDate({ kind: "category", categoryId: "cat-1" }, TODAY)).toBe(TODAY);
  });

  it("defaults a category view to that category", () => {
    expect(defaultCategoryId({ kind: "category", categoryId: "cat-1" })).toBe("cat-1");
    expect(defaultCategoryId({ kind: "today" })).toBeNull();
  });
});

describe("habit instances are quarantined to Today", () => {
  // One habit instance planned today, one already completed today, and one that
  // a habit generated for a day that is now in the past.
  const habitToday = task({
    id: "habit-today",
    scheduledDate: TODAY,
    categoryId: "cat-1",
    habitId: "habit-1",
    position: 20,
  });
  const habitDoneToday = task({
    id: "habit-done",
    status: "DONE",
    scheduledDate: TODAY,
    completedAt: "2026-10-04T07:00:00.000Z",
    habitId: "habit-1",
    position: 21,
  });
  const habitStale = task({
    id: "habit-stale",
    scheduledDate: "2026-10-02",
    habitId: "habit-1",
    position: 22,
  });
  const tasks = [...allTasks, habitToday, habitDoneToday, habitStale];

  it("shows them in Today, next to the day's own tasks", () => {
    const sections = buildSections({
      scope: { kind: "today" },
      tasks,
      today: TODAY,
      includeCompleted: true,
    });

    expect(sections.map((section) => section.key)).toEqual(["today", "completed"]);
    expect(sections[0].tasks.map((t) => t.id)).toEqual(["today", "habit-today"]);
    // Ticking a habit instance off keeps it visible for the rest of the day.
    expect(sections[1].tasks.map((t) => t.id)).toEqual(["done-today", "habit-done"]);
  });

  it("leaves them out of All Tasks, Completed and category views", () => {
    const scoped = [
      selectScopedTasks({ kind: "all" }, tasks, TODAY),
      selectScopedTasks({ kind: "completed" }, tasks, TODAY),
      selectScopedTasks({ kind: "category", categoryId: "cat-1" }, tasks, TODAY),
    ].flatMap((list) => list.map((t) => t.id));

    expect(scoped).not.toContain("habit-today");
    expect(scoped).not.toContain("habit-done");
    expect(scoped).not.toContain("habit-stale");
  });

  it("counts them in Today and in their own badge, and nowhere else", () => {
    const counts = buildViewCounts(tasks, TODAY);
    expect(counts.today).toBe(2); // today's task plus the open habit instance
    expect(counts.habits).toBe(1); // only the habit still open today
    expect(counts.all).toBe(10); // habit instances are not part of All Tasks
    expect(counts.open).toBe(10);
    expect(counts.completed).toBe(1);
    expect(counts.overdue).toBe(4); // the stale instance is not overdue work
    expect(counts.unscheduled).toBe(2);
    expect(counts.byCategory).toEqual({ "cat-1": 1, [UNCATEGORIZED_ID]: 9 });
  });

  it("recognises a habit instance by its habit link", () => {
    expect(isHabitTask(habitToday)).toBe(true);
    expect(isHabitTask(scheduledToday)).toBe(false);
  });
});

describe("pinned tasks", () => {
  const pinnedToday = task({
    id: "pinned-today",
    scheduledDate: TODAY,
    pinned: true,
    position: 30,
  });
  const pinnedFuture = task({
    id: "pinned-future",
    scheduledDate: "2026-10-09",
    pinned: true,
    position: 31,
  });
  const pinnedUnscheduled = task({
    id: "pinned-none",
    categoryId: "cat-1",
    pinned: true,
    position: 32,
  });
  const completedPinned = task({
    id: "done-pinned",
    status: "DONE",
    pinned: true,
    scheduledDate: TODAY,
    completedAt: "2026-10-04T09:00:00.000Z",
    position: 33,
  });
  const tasks = [pinnedToday, pinnedFuture, pinnedUnscheduled, completedPinned, ...allTasks];

  it("leads All Tasks in their own section instead of their day group", () => {
    const sections = buildSections({
      scope: { kind: "all" },
      tasks,
      today: TODAY,
      includeCompleted: true,
    });

    expect(sections[0]).toMatchObject({ key: "pinned", title: "Pinned", kind: "pinned" });
    expect(sections[0].tasks.map((t) => t.id)).toEqual([
      "pinned-today",
      "pinned-future",
      "pinned-none",
    ]);

    // Each pinned task is listed once: not repeated in its date group or in
    // Unscheduled, and completed pinned work belongs to Completed only.
    const ids = sections.flatMap((section) => section.tasks.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
    const dateIds = sections
      .filter((section) => section.kind !== "pinned" && section.kind !== "completed")
      .flatMap((section) => section.tasks.map((t) => t.id));
    expect(dateIds).not.toContain("pinned-today");
    expect(dateIds).not.toContain("pinned-future");
    expect(dateIds).not.toContain("pinned-none");
    const completed = sections.find((section) => section.kind === "completed");
    expect(completed?.tasks.map((t) => t.id)).toContain("done-pinned");
  });

  it("pins a task to the top of Today only when it belongs to Today", () => {
    const sections = buildSections({
      scope: { kind: "today" },
      tasks,
      today: TODAY,
      includeCompleted: false,
    });

    expect(sections.map((section) => section.key)).toEqual(["pinned", "today"]);
    expect(sections[0].tasks.map((t) => t.id)).toEqual(["pinned-today"]);
    expect(sections[1].tasks.map((t) => t.id)).toEqual(["today"]);
  });

  it("keeps a category's pinned tasks in that category's Pinned section", () => {
    const sections = buildSections({
      scope: { kind: "category", categoryId: "cat-1" },
      tasks,
      today: TODAY,
      includeCompleted: false,
    });

    expect(sections[0].key).toBe("pinned");
    expect(sections[0].tasks.map((t) => t.id)).toEqual(["pinned-none"]);
    const unscheduled = sections.find((section) => section.key === "unscheduled");
    expect(unscheduled?.tasks.map((t) => t.id) ?? []).not.toContain("pinned-none");
  });

  it("still counts a pinned task once in every counter and scope", () => {
    const scoped = selectScopedTasks({ kind: "all" }, tasks, TODAY);
    const ids = scoped.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id === "pinned-today")).toHaveLength(1);

    const counts = buildViewCounts(tasks, TODAY);
    // allTasks contributes 10 open regular tasks; pinning adds three more.
    expect(counts.all).toBe(13);
    // Today: "today" + pinned-today are the two open tasks on the day's list.
    expect(counts.today).toBe(2);
  });
});
