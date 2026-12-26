/**
 * Shared value types for Kairos.
 *
 * These are the shapes that cross the server/client boundary, so dates are
 * serialized as strings:
 *  - date-only values (`scheduledDate`, `dueDate`) use `YYYY-MM-DD`
 *  - timestamps (`createdAt`, `completedAt`, ...) use ISO-8601 UTC strings
 */

export type TaskStatus = "TODO" | "DONE";
export type ThemePreference = "light" | "dark" | "system";

/** Root font-size scale for the whole app (see FONT_SCALES in lib/constants). */
export type FontScale = "compact" | "default" | "large" | "larger";

/** How the workspace sidebar is presented on wide screens. */
export type NavMode = "expanded" | "rail";

/** Colour id for a standalone note (the palette lives in `lib/notes.ts`). */
export type NoteColor =
  | "default"
  | "yellow"
  | "green"
  | "blue"
  | "pink"
  | "purple"
  | "orange"
  | "teal";

/** A free-form note shown in the Notes view. */
export type NoteDTO = {
  id: string;
  title: string | null;
  /** Rich-text HTML subset (see `src/lib/note-format.ts`). */
  content: string;
  color: NoteColor;
  pinned: boolean;
  /** Manual order within the pinned/unpinned groups; smaller comes first. */
  position: number;
  /** Labels for filtering the Notes board only. */
  labels: string[];
  createdAt: string;
  updatedAt: string;
};

export type SubtaskDTO = {
  id: string;
  title: string;
  status: TaskStatus;
  position: number;
  completedAt: string | null;
};

export type TaskDTO = {
  id: string;
  title: string;
  notes: string | null;
  status: TaskStatus;
  /** Tasks have at most one category; subtasks inherit their parent's. */
  categoryId: string | null;
  /**
   * The goal this task serves, or `null`. Subtasks inherit their parent's goal
   * (the DTO carries the parent's value so the row and filters agree).
   */
  goalId: string | null;
  parentId: string | null;
  scheduledDate: string | null;
  dueDate: string | null;
  position: number;
  /** Pinned tasks lead every view they belong to (see `buildSections`). */
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  /**
   * Set when this task is one day's generated instance of a habit. Such a task
   * is configured on the Habits page, only ever appears in Today, and is never
   * renamed, moved, nested or deleted from the task list.
   */
  habitId: string | null;
  subtasks: SubtaskDTO[];
};

export type CategoryDTO = {
  id: string;
  name: string;
  color: string;
  /** Lucide icon name (see `src/lib/category-icons.ts`). */
  icon: string;
  position: number;
  /**
   * URL-safe, unique form of `name` — the category's address is
   * `/categories/<slug>` (see `categorySlugMap` in `lib/categories.ts`).
   */
  slug: string;
  /** Unfinished top-level tasks in this category. */
  openTaskCount: number;
};

/**
 * A goal: the outcome a set of tasks serves.
 *
 * `weight` (1–10) biases the Magic Task draw — a task in a goal of weight 3 is
 * three times as likely to be drawn as one with the baseline weight of 1. Tasks
 * without a goal get the baseline, so a goal only ever makes its work more
 * likely, never invisible.
 */
export type GoalDTO = {
  id: string;
  name: string;
  /** URL-safe, unique form of `name`; the detail page lives at `/goals/<slug>`. */
  slug: string;
  color: string;
  /** The goal's "why": a short note on what this outcome is for. */
  description: string | null;
  /** Put away without deleting. Archived goals are hidden from the active list. */
  archived: boolean;
  weight: number;
  position: number;
  /** Unfinished top-level tasks in this goal. */
  openTaskCount: number;
  /** Every top-level task in this goal, finished or not. */
  taskCount: number;
  createdAt: string;
};

/** A task that could still be attached to a goal from its detail drawer. */
export type GoalCandidateDTO = {
  id: string;
  title: string;
  status: TaskStatus;
  categoryId: string | null;
  goalId: string | null;
  scheduledDate: string | null;
};

/** Everything the goal detail drawer shows for one goal. */
export type GoalDetailDTO = {
  goal: GoalDTO;
  /** Top-level, non-habit tasks currently linked to this goal. */
  tasks: TaskDTO[];
  /** Every habit, linked or not, so the drawer can link and unlink them. */
  habits: HabitDTO[];
  /** Open tasks not in this goal, offered under "Attach existing task". */
  candidates: GoalCandidateDTO[];
};

export type SettingsDTO = {
  theme: ThemePreference;
  timezone: string;
  weekStartsOn: number;
  /** How the account is greeted; `null` falls back to an email-derived name. */
  nickname: string | null;
  /** Chosen avatar id (see `src/lib/avatars.ts`). */
  avatarId: string;
  /** Root font-size scale for the whole interface. */
  fontScale: FontScale;
  /** Expanded sidebar list, or the icon-only rail. */
  navMode: NavMode;
  /** Hour of the day (0-23, in this account's timezone) for the daily reminder. */
  reminderHour: number;
  /**
   * Whether the top bar offers the JSON task export/import tools.
   *
   * Off by default. The tools move *tasks* (and their subtasks) between
   * workspaces; the full workspace backup stays on the settings page.
   */
  dataToolsEnabled: boolean;
};

/**
 * The settings one request works from.
 *
 * The same shape the client sees (`SettingsDTO`), named for the server side. It
 * lives here rather than in `server/services/settings.ts` so that `lib/` can
 * describe a request context without importing from `server/` — the boundary rule
 * in eslint.config.mjs enforces that direction.
 */
export type SettingsRecord = SettingsDTO;

/** The parts of the profile a person can change themselves. */
export type ProfileDTO = {
  nickname: string | null;
  avatarId: string;
};

/**
 * Lightweight task shape used for counters and trees where the full DTO is not
 * needed. Satisfies the `TaskLike` contract used by the grouping helpers.
 */
export type TaskSummary = {
  id: string;
  status: TaskStatus;
  categoryId: string | null;
  scheduledDate: string | null;
  dueDate: string | null;
  position: number;
  completedAt: string | null;
  /** Non-null when this row is a generated habit instance (see `TaskDTO`). */
  habitId: string | null;
};

/**
 * What narrows a task list: a text search, a category and a goal.
 *
 * `categoryId` is a real category id, `UNCATEGORIZED_ID` (the bucket for tasks
 * with no category, see `lib/categories.ts`), or `null` for "no category filter".
 * `goalId` follows the same convention with `UNASSIGNED_GOAL_ID` (see
 * `lib/goals.ts`).
 */
export type TaskFilters = {
  query: string;
  categoryId: string | null;
  /** Optional so a caller that does not offer the goal control can omit it. */
  goalId?: string | null;
};

/**
 * A habit: the recipe a daily task is generated from.
 *
 * `days` is already parsed into weekday numbers here, so the client never has to
 * know how the value is stored.
 */
export type HabitDTO = {
  id: string;
  title: string;
  notes: string | null;
  categoryId: string | null;
  /** The long-term goal this habit contributes to, if any. */
  goalId: string | null;
  /** Weekday numbers the habit is due on (0 = Sunday … 6 = Saturday). */
  days: number[];
  position: number;
  /** A paused habit keeps its history but generates no new days. */
  paused: boolean;
  /** The first day the habit is due; earlier days are not counted either way. */
  startDate: string;
};

/** One day of a habit's history, for the month grid. */
export type HabitDayDTO = {
  date: string;
  due: boolean;
  done: boolean;
};

/**
 * Derived habit progress. Never stored: it is computed from the completion
 * history of the generated tasks, so it is always a *view* of the data.
 */
export type HabitProgress = {
  habitId: string;
  /** The habit falls on today. */
  dueToday: boolean;
  /** Today's generated task is ticked off. */
  doneToday: boolean;
  /** Consecutive due days completed, counting back from today. */
  streak: number;
  /** Share of due days completed over the recent window, 0–100. */
  rate: number;
};

/** The month the habits grid is showing. */
export type HabitMonth = {
  /** First day of the month. */
  first: string;
  /** Heading, e.g. "October 2026". */
  label: string;
  /** Every day of the month, oldest first. */
  days: string[];
  /** A month earlier than the current one exists to move back to. */
  canGoPrevious: boolean;
  /** The grid is not already showing the current month. */
  canGoNext: boolean;
};

export type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | {
      ok: false;
      error: string;
      fieldErrors?: Record<string, string[]>;
      /**
       * Set when the failure was a rate limit, so the UI can say how long to
       * wait instead of guessing.
       */
      retryAfterSeconds?: number;
    };

/** Result of a mutating server action, used for optimistic rollback. */
export type MutationResult = ActionResult<undefined>;
