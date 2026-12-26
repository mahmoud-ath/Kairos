import { describe, expect, it } from "vitest";

import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  buildBackupFile,
  parseBackupText,
  validateBackup,
} from "@/lib/backup";

/** A complete, consistent backup in the current format version. */
function validBackup() {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: "2026-10-04T12:00:00.000Z",
    data: {
      settings: { theme: "dark", timezone: "Europe/Berlin", weekStartsOn: 1 },
      categories: [
        { id: "cat-1", name: "Work", color: "#3b82f6", position: 0 },
        { id: "cat-2", name: "Home", color: "#22c55e", position: 1 },
      ],
      tasks: [
        {
          id: "task-1",
          title: "Write the report",
          notes: null,
          status: "TODO",
          categoryId: "cat-1",
          parentId: null,
          scheduledDate: "2026-10-04",
          dueDate: "2026-10-06",
          position: 0,
          createdAt: "2026-10-01T08:00:00.000Z",
          updatedAt: "2026-10-01T08:00:00.000Z",
          completedAt: null,
        },
        {
          id: "task-2",
          title: "Outline",
          status: "DONE",
          categoryId: "cat-1",
          parentId: "task-1",
          scheduledDate: null,
          dueDate: null,
          position: 0,
          completedAt: "2026-10-03T08:00:00.000Z",
        },
      ],
      events: [
        {
          id: "event-1",
          taskId: "task-2",
          action: "completed",
          timestamp: "2026-10-03T08:00:00.000Z",
          metadata: null,
        },
      ],
      // v4: `undefined` on a full backup; written explicitly so a test can set it.
      scope: undefined as
        | { kind: "all" | "open" | "category"; categoryId?: string | null; label?: string }
        | undefined,
    },
  };
}

/**
 * A minimal current-version file with habits, for the habit-specific checks.
 * `habits` is optional so a task can reference a habit the file does not carry.
 */
function habitBackup(input: { habits?: unknown[]; tasks: unknown[] }) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    data: {
      settings: { theme: "dark", timezone: "Europe/Berlin", weekStartsOn: 1 },
      categories: [],
      habits: input.habits ?? [],
      tasks: input.tasks,
    },
  };
}

describe("backup validation", () => {
  it("accepts a complete, consistent file and summarises it", () => {
    const result = validateBackup(validBackup());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.version).toBe(BACKUP_VERSION);
    expect(result.summary.tasks).toBe(1);
    expect(result.summary.subtasks).toBe(1);
    expect(result.summary.completedTasks).toBe(1);
    expect(result.summary.categories).toBe(2);
    expect(result.summary.events).toBe(1);
    expect(result.summary.timezone).toBe("Europe/Berlin");
    expect(result.summary.warnings).toEqual([]);
  });

  it("rejects an unsupported format", () => {
    const result = validateBackup({ ...validBackup(), format: "something-else" });
    expect(result.ok).toBe(false);
  });

  it("rejects an unsupported version", () => {
    const result = validateBackup({ ...validBackup(), version: 7 });
    expect(result.ok).toBe(false);
  });

  it("accepts a file with goals and keeps their task links", () => {
    const backup = {
      ...validBackup(),
      data: {
        ...validBackup().data,
        goals: [{ id: "goal-1", name: "Ship it", color: "#22c55e", weight: 3 }],
        events: [],
        tasks: [
          {
            id: "task-1",
            title: "Write the report",
            status: "TODO",
            categoryId: null,
            goalId: "goal-1",
            parentId: null,
            position: 0,
          },
        ],
      },
    };
    const result = validateBackup(backup);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.goals).toBe(1);
    expect(result.summary.warnings).toEqual([]);
  });

  it("warns when a task names a goal the file does not carry", () => {
    const backup = {
      ...validBackup(),
      data: {
        ...validBackup().data,
        events: [],
        tasks: [
          {
            id: "task-1",
            title: "Write the report",
            status: "TODO",
            categoryId: null,
            goalId: "missing-goal",
            parentId: null,
            position: 0,
          },
        ],
      },
    };
    const result = validateBackup(backup);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.warnings.some((warning) => warning.includes("goal"))).toBe(true);
  });

  it("treats a file without a scope as a full backup", () => {
    const result = validateBackup(validBackup());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.scope).toBeNull();
    expect(result.summary.partial).toBe(false);
  });

  it("summarises a partial export and flags it", () => {
    const backup = validBackup();
    backup.data.scope = { kind: "category", categoryId: "cat-1", label: "Work" };
    const result = validateBackup(backup);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.partial).toBe(true);
    expect(result.summary.scope).toEqual({
      kind: "category",
      categoryId: "cat-1",
      label: "Work",
    });
  });

  it("rejects a category export that names no category", () => {
    const backup = validBackup();
    backup.data.scope = { kind: "category" };
    const result = validateBackup(backup);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/does not name the category/);
  });

  it("rejects invalid JSON", () => {
    const result = parseBackupText("{ not json");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toMatch(/JSON/);
  });

  it("rejects a task that references a missing category", () => {
    const backup = validBackup();
    backup.data.tasks[0].categoryId = "cat-missing";
    const result = validateBackup(backup);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/missing category/);
  });

  it("rejects a subtask whose parent does not exist", () => {
    const backup = validBackup();
    backup.data.tasks[1].parentId = "task-missing";
    const result = validateBackup(backup);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/missing parent/);
  });

  it("rejects nesting deeper than one level", () => {
    const backup = validBackup();
    backup.data.tasks[1].parentId = "task-1";
    backup.data.tasks.push({
      ...backup.data.tasks[1],
      id: "task-3",
      title: "Too deep",
      parentId: "task-2",
    } as (typeof backup.data.tasks)[number]);
    const result = validateBackup(backup);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/one nesting level/);
  });

  it("rejects parent cycles", () => {
    const backup = validBackup();
    backup.data.tasks[0].parentId = "task-2";
    const result = validateBackup(backup);
    expect(result.ok).toBe(false);
  });

  it("rejects duplicate ids", () => {
    const backup = validBackup();
    backup.data.tasks.push({ ...backup.data.tasks[1] });
    const result = validateBackup(backup);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/Duplicate task id/);
  });

  it("warns about a subtask category mismatch and a completed task without a time", () => {
    const backup = validBackup();
    backup.data.tasks[1].categoryId = "cat-2";
    backup.data.tasks[1].completedAt = null as unknown as string;
    const result = validateBackup(backup);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.warnings.length).toBeGreaterThan(0);
  });

  it("warns when an event points at a missing task but keeps the file valid", () => {
    const backup = validBackup();
    backup.data.events.push({
      id: "event-2",
      taskId: "task-missing",
      action: "completed",
      timestamp: "2026-10-03T08:00:00.000Z",
      metadata: null,
    });
    const result = validateBackup(backup);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.summary.warnings.length).toBeGreaterThan(0);
  });
});

describe("version 1 compatibility", () => {
  it("still imports v1 files, ignoring labels and priorities", () => {
    const legacy = {
      format: BACKUP_FORMAT,
      version: 1,
      exportedAt: "2026-10-01T12:00:00.000Z",
      data: {
        ...validBackup().data,
        tasks: [
          { ...validBackup().data.tasks[0], priority: "HIGH" },
          { ...validBackup().data.tasks[1], priority: "NONE" },
        ],
        labels: [{ id: "label-1", name: "Deep work", color: "#f97316" }],
        taskLabels: [{ taskId: "task-1", labelId: "label-1" }],
      },
    };

    const result = validateBackup(legacy);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.version).toBe(1);
    expect(result.summary.tasks).toBe(1);
    expect(result.summary.warnings.join(" ")).toMatch(/Labels are no longer part of Kairos/);
    expect(result.summary.warnings.join(" ")).toMatch(/Priorities are no longer part of Kairos/);
  });
});

describe("backup export shape", () => {  it("is versioned and contains every entity the app can hold", () => {
    const file = buildBackupFile({
      settings: { theme: "system", timezone: "UTC", weekStartsOn: 1 },
      categories: [
        {
          id: "cat-1",
          name: "Work",
          color: "#3b82f6",
          position: 0,
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
        },
      ],
      tasks: [
        {
          id: "task-1",
          title: "Task",
          notes: "Notes",
          status: "TODO",
          categoryId: "cat-1",
          parentId: null,
          scheduledDate: new Date("2026-10-04T00:00:00.000Z"),
          dueDate: null,
          position: 0,
          createdAt: new Date("2026-10-01T00:00:00.000Z"),
          updatedAt: new Date("2026-10-02T00:00:00.000Z"),
          completedAt: null,
        },
      ],
      events: [],
      now: new Date("2026-10-04T12:00:00.000Z"),
    });

    expect(file.format).toBe(BACKUP_FORMAT);
    expect(file.version).toBe(BACKUP_VERSION);
    expect(file.exportedAt).toBe("2026-10-04T12:00:00.000Z");
    expect(file.data.tasks[0].scheduledDate).toBe("2026-10-04");
    expect(file.data.settings.timezone).toBe("UTC");
    expect("labels" in file.data).toBe(false);
  });

  it("carries habits and the task that belongs to one", () => {
    const file = buildBackupFile({
      settings: { theme: "light", timezone: "UTC", weekStartsOn: 1 },
      categories: [],
      habits: [
        {
          id: "habit-1",
          title: "Read for 20 minutes",
          notes: null,
          categoryId: null,
          days: "1,2,3,4,5",
          position: 0,
          paused: false,
          startDate: new Date("2026-01-01T00:00:00.000Z"),
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
        },
      ],
      tasks: [
        {
          id: "task-1",
          title: "Read for 20 minutes",
          notes: null,
          status: "DONE",
          categoryId: null,
          parentId: null,
          scheduledDate: new Date("2026-10-04T00:00:00.000Z"),
          dueDate: null,
          position: 0,
          createdAt: new Date("2026-10-04T00:00:00.000Z"),
          updatedAt: new Date("2026-10-04T00:00:00.000Z"),
          completedAt: new Date("2026-10-04T10:00:00.000Z"),
          habitId: "habit-1",
          habitDate: new Date("2026-10-04T00:00:00.000Z"),
        },
      ],
      events: [],
    });

    expect(file.data.habits).toHaveLength(1);
    expect(file.data.habits?.[0].startDate).toBe("2026-01-01");
    expect(file.data.tasks[0].habitId).toBe("habit-1");
    expect(file.data.tasks[0].habitDate).toBe("2026-10-04");

    const result = validateBackup(JSON.parse(JSON.stringify(file)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.habits).toBe(1);
  });

  it("keeps a task whose habit is missing from the file, with a warning", () => {
    const result = validateBackup(
      habitBackup({
        tasks: [
          {
            id: "task-1",
            title: "Read for 20 minutes",
            status: "TODO",
            position: 0,
            habitId: "habit-gone",
            habitDate: "2026-10-04",
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.habits).toBe(0);
    expect(result.summary.warnings.join(" ")).toMatch(
      /belonged to a habit that is not in the file/,
    );
  });

  it("rejects two tasks for the same habit on the same day", () => {
    const instance = {
      title: "Read",
      status: "TODO",
      position: 0,
      habitId: "habit-1",
      habitDate: "2026-10-04",
    };
    const result = validateBackup(
      habitBackup({
        habits: [
          { id: "habit-1", title: "Read", days: "0,1,2,3,4,5,6", position: 0 },
        ],
        tasks: [
          { ...instance, id: "a" },
          { ...instance, id: "b" },
        ],
      }),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join(" ")).toMatch(/second task for habit/);
  });

  it("round-trips through validation", () => {
    const file = buildBackupFile({
      settings: { theme: "light", timezone: "UTC", weekStartsOn: 0 },
      categories: [],
      tasks: [],
      events: [],
    });
    const result = validateBackup(JSON.parse(JSON.stringify(file)));
    expect(result.ok).toBe(true);
  });
});

describe("version 5 additions", () => {
  it("carries pinned tasks and notes, and counts them", () => {
    const file = buildBackupFile({
      settings: { theme: "system", timezone: "UTC", weekStartsOn: 1 },
      categories: [],
      notes: [
        {
          id: "note-1",
          title: "Ideas",
          content: "<h1>Ship notes</h1>",
          color: "yellow",
          pinned: true,
          position: 3,
          labels: ["Work", "Ideas"],
          createdAt: new Date("2026-12-01T09:00:00.000Z"),
          updatedAt: new Date("2026-12-02T09:00:00.000Z"),
        },
      ],
      tasks: [
        {
          id: "task-1",
          title: "Pinned task",
          notes: null,
          status: "TODO",
          categoryId: null,
          parentId: null,
          scheduledDate: null,
          dueDate: null,
          position: 0,
          pinned: true,
          createdAt: new Date("2026-12-01T09:00:00.000Z"),
          updatedAt: new Date("2026-12-01T09:00:00.000Z"),
          completedAt: null,
        },
      ],
      events: [],
    });

    expect(file.data.tasks[0].pinned).toBe(true);
    expect(file.data.notes?.[0]).toMatchObject({
      id: "note-1",
      color: "yellow",
      pinned: true,
      position: 3,
      labels: ["Work", "Ideas"],
    });

    const result = validateBackup(JSON.parse(JSON.stringify(file)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.notes).toBe(1);
  });

  it("rejects duplicate note ids", () => {
    const backup = validBackup();
    const note = { id: "note-1", content: "Hello" };
    (backup.data as { notes?: unknown[] }).notes = [note, note];
    const result = validateBackup(backup);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(" ")).toMatch(/Duplicate note id/);
  });
});
