/**
 * Versioned JSON backup format.
 *
 * The whole file is validated and cross-checked *before* anything touches the
 * database. Validation is pure so the settings page can show a summary (and any
 * problems) to the user for confirmation first.
 *
 * Version history
 *  - v1: tasks, subtasks, categories, labels, label assignments, events, settings
 *  - v2: labels and priorities were removed (categories are the only grouping).
 *        v1 files are still accepted; their labels and priorities are ignored,
 *        with a warning in the summary.
 *  - v3: habits (and the habit link on a generated task). Both are optional, so
 *        v1 and v2 files still import unchanged.
 *  - v4: an optional `scope` describing a partial export (only open tasks, or a
 *        single category). Imports are additive either way; the scope only tells
 *        the reader what the file is.
 *  - v5: pinned tasks (`pinned`) and standalone `notes`. Both optional, so files
 *        written before they existed still import unchanged.
 *  - v6: goals (`goals`) and the goal link on a task (`goalId`). Both optional,
 *        so v1–v5 files still import unchanged (their tasks simply have no goal).
 */

import { z } from "zod";

import { DATE_ONLY_PATTERN, isValidDateOnly, isValidTimeZone } from "@/lib/dates";
import { GOAL_DESCRIPTION_MAX_LENGTH } from "@/lib/goals";
import {
  NAME_MAX_LENGTH,
  NOTE_CONTENT_MAX_LENGTH,
  NOTE_LABEL_LIMIT,
  NOTE_LABEL_MAX_LENGTH,
  NOTE_TITLE_MAX_LENGTH,
  NOTES_MAX_LENGTH,
  TITLE_MAX_LENGTH,
} from "@/lib/constants";

export const BACKUP_FORMAT = "kairos-backup";
export const BACKUP_VERSION = 6;
export const SUPPORTED_BACKUP_VERSIONS = [1, 2, 3, 4, 5, 6] as const;

const dateOnly = z
  .string()
  .regex(DATE_ONLY_PATTERN, "Dates must use the YYYY-MM-DD format.")
  .refine(isValidDateOnly, "Invalid calendar date.");

const timestamp = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: "Invalid timestamp.",
});

const nullableDateOnly = z.union([dateOnly, z.null()]);
const nullableTimestamp = z.union([timestamp, z.null()]);

export const backupCategorySchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(NAME_MAX_LENGTH),
  color: z.string().min(1).max(32),
  // Optional: files written before category icons existed simply omit it and
  // fall back to the schema default on import.
  icon: z.string().min(1).max(40).optional(),
  position: z.number().int(),
  createdAt: timestamp.optional(),
});

export const backupTaskSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(TITLE_MAX_LENGTH),
  notes: z.string().max(NOTES_MAX_LENGTH).nullable().optional(),
  status: z.enum(["TODO", "DONE"]),
  categoryId: z.string().max(64).nullable().optional(),
  /** v6: the goal this task serves. */
  goalId: z.string().max(64).nullable().optional(),
  parentId: z.string().max(64).nullable().optional(),
  scheduledDate: nullableDateOnly.optional(),
  dueDate: nullableDateOnly.optional(),
  position: z.number().int(),
  /** v5: whether the task is pinned to the top of its views. */
  pinned: z.boolean().optional(),
  createdAt: timestamp.optional(),
  updatedAt: timestamp.optional(),
  completedAt: nullableTimestamp.optional(),
  /** v3: the habit this task was generated from, and the day it belongs to. */
  habitId: z.string().max(64).nullable().optional(),
  habitDate: nullableDateOnly.optional(),
  /** Legacy (v1): Kairos no longer has priorities. Accepted and ignored. */
  priority: z.string().max(16).optional(),
});

/** v6: a goal, and the weight it gives its tasks in Magic Task. */
export const backupGoalSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(NAME_MAX_LENGTH),
  color: z.string().min(1).max(32).optional(),
  /** The goal's "why" note. Optional so files written before it still import. */
  description: z.string().max(GOAL_DESCRIPTION_MAX_LENGTH).nullable().optional(),
  /** Put-away flag; absent means active. */
  archived: z.boolean().optional(),
  weight: z.number().int().optional(),
  position: z.number().int().optional(),
  createdAt: timestamp.optional(),
});

export const backupHabitSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(TITLE_MAX_LENGTH),
  notes: z.string().max(NOTES_MAX_LENGTH).nullable().optional(),
  categoryId: z.string().max(64).nullable().optional(),
  /** The long-term goal this habit contributes to, when linked. */
  goalId: z.string().max(64).nullable().optional(),
  /** Weekday numbers, comma separated. Sanitised on import. */
  days: z.string().max(32).optional(),
  position: z.number().int().optional(),
  paused: z.boolean().optional(),
  /** The first day the habit is due. Inferred on import when absent. */
  startDate: nullableDateOnly.optional(),
  createdAt: timestamp.optional(),
});

/** v5: a standalone note. Colour is sanitised on import. */
export const backupNoteSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().max(NOTE_TITLE_MAX_LENGTH).nullable().optional(),
  content: z.string().max(NOTE_CONTENT_MAX_LENGTH),
  color: z.string().max(32).optional(),
  pinned: z.boolean().optional(),
  /** Manual board order; optional so files written before dragging still load. */
  position: z.number().int().optional(),
  labels: z.array(z.string().max(NOTE_LABEL_MAX_LENGTH * 4)).max(NOTE_LABEL_LIMIT * 2).optional(),
  createdAt: timestamp.optional(),
  updatedAt: timestamp.optional(),
});

export const backupEventSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  taskId: z.string().max(64).nullable().optional(),
  action: z.string().min(1).max(40),
  timestamp,
  metadata: z.string().max(2000).nullable().optional(),
});

/**
 * What a file contains.
 *
 * - `all`    — everything (a full backup, and the shape of v1–v3 files)
 * - `open`   — unfinished tasks only
 * - `category` — one category, with its subtasks
 */
export const backupScopeSchema = z.object({
  kind: z.enum(["all", "open", "category"]),
  categoryId: z.string().max(64).nullable().optional(),
  label: z.string().max(80).optional(),
});

export type BackupScope = z.infer<typeof backupScopeSchema>;

export const backupSettingsSchema = z.object({
  theme: z.enum(["light", "dark", "system"]),
  timezone: z.string().min(1).refine(isValidTimeZone, "Unknown timezone."),
  weekStartsOn: z.number().int().min(0).max(6),
});

export const backupDataSchema = z.object({
  settings: backupSettingsSchema,
  categories: z.array(backupCategorySchema).max(500),
  tasks: z.array(backupTaskSchema).max(50000),
  events: z.array(backupEventSchema).max(500000).optional(),
  /** v3. Absent in older files, which simply have no habits. */
  habits: z.array(backupHabitSchema).max(1000).optional(),
  /** v5. Only a full export carries notes; older files simply have none. */
  notes: z.array(backupNoteSchema).max(50000).optional(),
  /** v6. Absent in older files, which simply have no goals. */
  goals: z.array(backupGoalSchema).max(500).optional(),
  /** Legacy (v1): ignored, reported as a warning. */
  labels: z.array(z.unknown()).max(5000).optional(),
  taskLabels: z.array(z.unknown()).max(200000).optional(),
  /** v4. Absent means a full export (the v1–v3 behaviour). */
  scope: backupScopeSchema.optional(),
});

export const backupFileSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
  ]),
  exportedAt: timestamp.optional(),
  data: backupDataSchema,
});

export type BackupFile = z.infer<typeof backupFileSchema>;
export type BackupTask = z.infer<typeof backupTaskSchema>;
export type BackupCategory = z.infer<typeof backupCategorySchema>;
export type BackupGoal = z.infer<typeof backupGoalSchema>;
export type BackupHabit = z.infer<typeof backupHabitSchema>;
export type BackupNote = z.infer<typeof backupNoteSchema>;
export type BackupEvent = z.infer<typeof backupEventSchema>;

export type BackupSummary = {
  version: number;
  exportedAt: string | null;
  /** What the file holds; `null` means a full export. */
  scope: BackupScope | null;
  /** True when the file is an extract, not a whole workspace. */
  partial: boolean;
  tasks: number;
  subtasks: number;
  completedTasks: number;
  categories: number;
  goals: number;
  habits: number;
  notes: number;
  events: number;
  timezone: string;
  theme: string;
  weekStartsOn: number;
  warnings: string[];
};

export type BackupValidation =
  | { ok: true; data: BackupFile; summary: BackupSummary }
  | { ok: false; errors: string[] };

/**
 * Validate a parsed backup object, including every cross-reference between
 * tasks, subtasks and categories.
 */
export function validateBackup(raw: unknown): BackupValidation {
  const parsed = backupFileSchema.safeParse(raw);
  if (!parsed.success) {
    const errors = parsed.error.issues
      .slice(0, 25)
      .map((issue) => `${issue.path.join(".") || "file"}: ${issue.message}`);
    return { ok: false, errors };
  }

  const file = parsed.data;
  const data = file.data;
  const errors: string[] = [];
  const warnings: string[] = [];
  const scope = data.scope ?? null;

  if (scope?.kind === "category" && !scope.categoryId) {
    errors.push("This file says it is a category export but does not name the category.");
  }

  if (file.version === 1) {
    const legacyLabels = (data.labels?.length ?? 0) + (data.taskLabels?.length ?? 0);
    if (legacyLabels > 0) {
      warnings.push(
        "This is a version 1 backup. Labels are no longer part of Kairos, so label data was ignored.",
      );
    }
    if (data.tasks.some((task) => task.priority && task.priority !== "NONE")) {
      warnings.push("Priorities are no longer part of Kairos and were ignored.");
    }
  }

  const categoryIds = new Set<string>();
  for (const category of data.categories) {
    if (categoryIds.has(category.id)) {
      errors.push(`Duplicate category id "${category.id}".`);
    }
    categoryIds.add(category.id);
  }

  const goalIds = new Set<string>();
  for (const goal of data.goals ?? []) {
    if (goalIds.has(goal.id)) errors.push(`Duplicate goal id "${goal.id}".`);
    goalIds.add(goal.id);
  }

  const habitIds = new Set<string>();
  for (const habit of data.habits ?? []) {
    if (habitIds.has(habit.id)) errors.push(`Duplicate habit id "${habit.id}".`);
    habitIds.add(habit.id);
    if (habit.goalId && !goalIds.has(habit.goalId)) {
      warnings.push(
        `Habit "${habit.id}" referenced a goal that is not in the file; it was imported without a goal.`,
      );
    }
  }

  const noteIds = new Set<string>();
  for (const note of data.notes ?? []) {
    if (noteIds.has(note.id)) errors.push(`Duplicate note id "${note.id}".`);
    noteIds.add(note.id);
  }

  const taskById = new Map<string, BackupTask>();
  const habitInstanceKeys = new Set<string>();
  for (const task of data.tasks) {
    if (taskById.has(task.id)) errors.push(`Duplicate task id "${task.id}".`);
    taskById.set(task.id, task);

    // One generated task per habit per day — the database enforces it.
    if (task.habitId && task.habitDate) {
      const key = `${task.habitId}@${task.habitDate}`;
      if (habitInstanceKeys.has(key)) {
        errors.push(
          `Task "${task.id}" is a second task for habit "${task.habitId}" on ${task.habitDate}.`,
        );
      }
      habitInstanceKeys.add(key);
    }
  }

  // Parent references, cycles and nesting depth.
  for (const task of data.tasks) {
    if (task.parentId) {
      if (task.parentId === task.id) {
        errors.push(`Task "${task.id}" is its own parent.`);
        continue;
      }
      const parent = taskById.get(task.parentId);
      if (!parent) {
        errors.push(`Task "${task.id}" references missing parent "${task.parentId}".`);
        continue;
      }
      if (parent.parentId) {
        errors.push(
          `Task "${task.id}" is nested under subtask "${parent.id}" — only one nesting level is allowed.`,
        );
      }
      if (parent.categoryId !== task.categoryId) {
        warnings.push(
          `Subtask "${task.id}" did not match its parent's category and was moved to the parent's category.`,
        );
      }
    }
    if (task.categoryId && !categoryIds.has(task.categoryId)) {
      errors.push(`Task "${task.id}" references missing category "${task.categoryId}".`);
    }
    if (task.goalId && !goalIds.has(task.goalId)) {
      warnings.push(
        `Task "${task.id}" references a goal that is not in the file; it was imported without a goal.`,
      );
    }
    if (task.habitId && !habitIds.has(task.habitId)) {
      warnings.push(
        `Task "${task.id}" belonged to a habit that is not in the file; it was imported as an ordinary task.`,
      );
    }
    if (task.status === "DONE" && !task.completedAt) {
      warnings.push(`Completed task "${task.id}" had no completion time; one was added.`);
    }
  }

  // Cycle detection over the parent links.
  const seen = new Set<string>();
  const inProgress = new Set<string>();
  const walk = (id: string): boolean => {
    if (inProgress.has(id)) return false;
    if (seen.has(id)) return true;
    inProgress.add(id);
    const task = taskById.get(id);
    if (task?.parentId && taskById.has(task.parentId)) {
      if (!walk(task.parentId)) return false;
    }
    inProgress.delete(id);
    seen.add(id);
    return true;
  };
  for (const task of data.tasks) {
    if (!walk(task.id)) {
      errors.push(`Parent links form a cycle at task "${task.id}".`);
      break;
    }
  }

  const events = data.events ?? [];
  for (const event of events) {
    if (event.taskId && !taskById.has(event.taskId)) {
      warnings.push(
        `Event "${event.id ?? event.action}" referenced a missing task and was kept without a task link.`,
      );
    }
  }

  if (errors.length > 0) return { ok: false, errors };

  const subtasks = data.tasks.filter((task) => task.parentId !== null).length;
  const completedTasks = data.tasks.filter((task) => task.status === "DONE").length;

  return {
    ok: true,
    data: file,
    summary: {
      version: file.version,
      exportedAt: file.exportedAt ?? null,
      scope,
      partial: scope !== null && scope.kind !== "all",
      tasks: data.tasks.length - subtasks,
      subtasks,
      completedTasks,
      categories: data.categories.length,
      goals: (data.goals ?? []).length,
      habits: (data.habits ?? []).length,
      notes: (data.notes ?? []).length,
      events: events.length,
      timezone: data.settings.timezone,
      theme: data.settings.theme,
      weekStartsOn: data.settings.weekStartsOn,
      warnings: [...new Set(warnings)].slice(0, 10),
    },
  };
}

/** Validate raw JSON text (used by the import preview). */
export function parseBackupText(text: string): BackupValidation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["The file is not valid JSON."] };
  }
  return validateBackup(parsed);
}

/** Build the export payload from already-loaded database rows. */
export function buildBackupFile(input: {
  settings: { theme: string; timezone: string; weekStartsOn: number };
  categories: Array<{
    id: string;
    name: string;
    color: string;
    icon?: string;
    position: number;
    createdAt: Date;
  }>;
  /** Optional so a v2-shaped call site (without habits) still compiles. */
  habits?: Array<{
    id: string;
    title: string;
    notes: string | null;
    categoryId: string | null;
    goalId?: string | null;
    days: string;
    position: number;
    paused: boolean;
    startDate: Date;
    createdAt: Date;
  }>;
  /** v6: goals. Optional so older call sites keep compiling. */
  goals?: Array<{
    id: string;
    name: string;
    color: string;
    description?: string | null;
    archived?: boolean;
    weight: number;
    position: number;
    createdAt: Date;
  }>;
  /** Optional so a call site built before notes existed still compiles. */
  notes?: Array<{
    id: string;
    title: string | null;
    content: string;
    color: string;
    pinned: boolean;
    position?: number;
    labels?: string[];
    createdAt: Date;
    updatedAt: Date;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    notes: string | null;
    status: string;
    categoryId: string | null;
    goalId?: string | null;
    parentId: string | null;
    scheduledDate: Date | null;
    dueDate: Date | null;
    position: number;
    pinned?: boolean;
    createdAt: Date;
    updatedAt: Date;
    completedAt: Date | null;
    habitId?: string | null;
    habitDate?: Date | null;
  }>;
  events: Array<{
    id: string;
    taskId: string | null;
    action: string;
    timestamp: Date;
    metadata: string | null;
  }>;
  /** v4: what this file holds. Omitted for a full export. */
  scope?: BackupScope;
  now?: Date;
}): BackupFile {
  const dateOnly = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: (input.now ?? new Date()).toISOString(),
    data: {
      scope: input.scope,
      settings: {
        theme: input.settings.theme as BackupFile["data"]["settings"]["theme"],
        timezone: input.settings.timezone,
        weekStartsOn: input.settings.weekStartsOn,
      },
      categories: input.categories.map((category) => ({
        id: category.id,
        name: category.name,
        color: category.color,
        icon: category.icon,
        position: category.position,
        createdAt: category.createdAt.toISOString(),
      })),
      goals: (input.goals ?? []).map((goal) => ({
        id: goal.id,
        name: goal.name,
        color: goal.color,
        description: goal.description ?? null,
        archived: goal.archived ?? false,
        weight: goal.weight,
        position: goal.position,
        createdAt: goal.createdAt.toISOString(),
      })),
      habits: (input.habits ?? []).map((habit) => ({
        id: habit.id,
        title: habit.title,
        notes: habit.notes,
        categoryId: habit.categoryId,
        goalId: habit.goalId ?? null,
        days: habit.days,
        position: habit.position,
        paused: habit.paused,
        startDate: dateOnly(habit.startDate),
        createdAt: habit.createdAt.toISOString(),
      })),
      tasks: input.tasks.map((task) => ({
        id: task.id,
        title: task.title,
        notes: task.notes,
        status: task.status as BackupTask["status"],
        categoryId: task.categoryId,
        goalId: task.goalId ?? null,
        parentId: task.parentId,
        scheduledDate: dateOnly(task.scheduledDate),
        dueDate: dateOnly(task.dueDate),
        position: task.position,
        pinned: task.pinned ?? false,
        createdAt: task.createdAt.toISOString(),
        updatedAt: task.updatedAt.toISOString(),
        completedAt: task.completedAt ? task.completedAt.toISOString() : null,
        habitId: task.habitId ?? null,
        habitDate: dateOnly(task.habitDate ?? null),
      })),
      notes: (input.notes ?? []).map((note) => ({
        id: note.id,
        title: note.title,
        content: note.content,
        color: note.color,
        pinned: note.pinned,
        position: note.position ?? 0,
        labels: note.labels ?? [],
        createdAt: note.createdAt.toISOString(),
        updatedAt: note.updatedAt.toISOString(),
      })),
      events: input.events.map((event) => ({
        id: event.id,
        taskId: event.taskId,
        action: event.action,
        timestamp: event.timestamp.toISOString(),
        metadata: event.metadata,
      })),
    },
  };
}
