/**
 * Zod schemas for every Server Action input.
 *
 * Server Actions are public HTTP endpoints, so nothing that arrives from the
 * client is trusted: ids, text lengths, dates, enums and relationship fields are
 * all validated here before they reach the database layer.
 */

import { z } from "zod";

import {
  EMAIL_MAX_LENGTH,
  NEXT_PATH_MAX_LENGTH,
  normalizeEmail,
  passwordProblem,
} from "@/lib/auth-rules";
import { isAvatarId } from "@/lib/avatars";
import { isCategoryIconName } from "@/lib/category-icons";
import {
  NAME_MAX_LENGTH,
  NICKNAME_MAX_LENGTH,
  NOTE_CONTENT_MAX_LENGTH,
  NOTE_LABEL_LIMIT,
  NOTE_LABEL_MAX_LENGTH,
  NOTE_TITLE_MAX_LENGTH,
  NOTES_MAX_LENGTH,
  TITLE_MAX_LENGTH,
} from "@/lib/constants";
import {
  GOAL_DESCRIPTION_MAX_LENGTH,
  GOAL_WEIGHT_MAX,
  GOAL_WEIGHT_MIN,
} from "@/lib/goals";
import { isEmptyNoteContent, sanitizeNoteHtml } from "@/lib/note-format";
import { addNoteLabels, isNoteColor, normalizeNoteLabel } from "@/lib/notes";
import { DATE_ONLY_PATTERN, isValidDateOnly, isValidTimeZone } from "@/lib/dates";
import {
  isKnownPushService,
  isValidPushEndpoint,
  isValidReminderHour,
  isValidSubscriptionKey,
} from "@/lib/push";
import type { TaskStatus } from "@/types/kairos";

export const taskStatusSchema = z.enum(["TODO", "DONE"]);
export const themeSchema = z.enum(["light", "dark", "system"]);
// Mirrors the `FontScale` union; the percentages live in FONT_SCALES.
export const fontScaleSchema = z.enum(["compact", "default", "large", "larger"]);
// Mirrors the `NavMode` union: the full sidebar, or the icon-only rail.
export const navModeSchema = z.enum(["expanded", "rail"]);

export const idSchema = z
  .string()
  .trim()
  .min(1, "Missing id.")
  .max(64, "Invalid id.");

export const dateOnlySchema = z
  .string()
  .trim()
  .regex(DATE_ONLY_PATTERN, "Dates must use the YYYY-MM-DD format.")
  .refine(isValidDateOnly, "That is not a valid calendar date.");

/** `null` / `""` / `undefined` all mean "not set". */
export const optionalDateOnlySchema = z
  .union([dateOnlySchema, z.literal(""), z.null(), z.undefined()])
  .transform((value) => (value ? value : null));

export const optionalIdSchema = z
  .union([idSchema, z.literal(""), z.null(), z.undefined()])
  .transform((value) => (value ? value : null));

export const titleSchema = z
  .string()
  .trim()
  .min(1, "A task needs a title.")
  .max(TITLE_MAX_LENGTH, `Titles are limited to ${TITLE_MAX_LENGTH} characters.`);

export const notesSchema = z
  .union([
    z.string().max(NOTES_MAX_LENGTH, `Notes are limited to ${NOTES_MAX_LENGTH} characters.`),
    z.null(),
    z.undefined(),
  ])
  .transform((value) => {
    if (value === null || value === undefined) return null;
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  });

export const nameSchema = z
  .string()
  .trim()
  .min(1, "A name is required.")
  .max(NAME_MAX_LENGTH, `Names are limited to ${NAME_MAX_LENGTH} characters.`);

export const colorSchema = z
  .string()
  .trim()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Colors must be hex values like #f97316.");

export const positionSchema = z.number().int().min(0).max(100000);

/** `""` and `null` both mean "no nickname" — the UI then derives one. */
export const nicknameSchema = z
  .union([
    z
      .string()
      .trim()
      .max(
        NICKNAME_MAX_LENGTH,
        `Nicknames are limited to ${NICKNAME_MAX_LENGTH} characters.`,
      ),
    z.null(),
  ])
  .transform((value) => (value && value.length > 0 ? value : null));

/** Only ids from the avatar catalogue are accepted. */
export const avatarIdSchema = z.string().refine(isAvatarId, "Unknown avatar.");

/* -------------------------------------------------------------------------- */
/* Auth                                                                       */
/* -------------------------------------------------------------------------- */

export const authEmailSchema = z
  .string()
  .trim()
  .min(1, "Enter your email address.")
  .max(EMAIL_MAX_LENGTH, "That email address is too long.")
  .email("Enter a valid email address.")
  .transform(normalizeEmail);

/** A password the user is choosing: the same rules the form and bcrypt enforce. */
export const newPasswordSchema = z.string().superRefine((value, ctx) => {
  const problem = passwordProblem(value);
  if (problem) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
  }
});

/** Existing passwords are only bounded to stop absurd payloads — never policed. */
export const signInInputSchema = z.object({
  email: authEmailSchema,
  password: z
    .string()
    .min(1, "Enter your password.")
    .max(1024, "That password is too long."),
  next: z.string().max(NEXT_PATH_MAX_LENGTH).optional(),
});

export const signUpInputSchema = z.object({
  email: authEmailSchema,
  password: newPasswordSchema,
  next: z.string().max(NEXT_PATH_MAX_LENGTH).optional(),
});

export const oauthInputSchema = z.object({
  next: z.string().max(NEXT_PATH_MAX_LENGTH).optional(),
});

export const changePasswordInputSchema = z.object({
  password: newPasswordSchema,
});

/** Only names from the category icon catalogue are accepted. */
export const categoryIconSchema = z.string().refine(isCategoryIconName, "Unknown icon.");

/* -------------------------------------------------------------------------- */
/* Tasks                                                                      */
/* -------------------------------------------------------------------------- */

export const createTaskInputSchema = z.object({
  /**
   * Optional client-supplied id.
   *
   * The UI renders an optimistic task before the server answers; letting the
   * client pick the id means acting on that row (ticking a subtask straight
   * after typing it) targets the real record instead of a placeholder.
   */
  id: idSchema.optional(),
  title: titleSchema,
  notes: notesSchema.optional(),
  categoryId: optionalIdSchema.optional(),
  goalId: optionalIdSchema.optional(),
  parentId: optionalIdSchema.optional(),
  scheduledDate: optionalDateOnlySchema.optional(),
  dueDate: optionalDateOnlySchema.optional(),
});

export type CreateTaskInput = z.input<typeof createTaskInputSchema>;
export type CreateTaskValues = z.output<typeof createTaskInputSchema>;

export const updateTaskInputSchema = z
  .object({
    id: idSchema,
    title: titleSchema.optional(),
    notes: notesSchema.optional(),
    categoryId: optionalIdSchema.optional(),
    goalId: optionalIdSchema.optional(),
    parentId: optionalIdSchema.optional(),
    scheduledDate: optionalDateOnlySchema.optional(),
    dueDate: optionalDateOnlySchema.optional(),
    status: taskStatusSchema.optional(),
    pinned: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 1, "Nothing to update.");

export type UpdateTaskInput = z.input<typeof updateTaskInputSchema>;
export type UpdateTaskValues = z.output<typeof updateTaskInputSchema>;

export const taskIdSchema = z.object({ id: idSchema });

export const setTaskStatusSchema = z.object({
  id: idSchema,
  status: taskStatusSchema,
});

export const restoreTaskSchema = z.object({
  id: idSchema,
  title: titleSchema,
  notes: notesSchema.optional(),
  status: taskStatusSchema.optional(),
  categoryId: optionalIdSchema.optional(),
  goalId: optionalIdSchema.optional(),
  scheduledDate: optionalDateOnlySchema.optional(),
  dueDate: optionalDateOnlySchema.optional(),
  position: z.number().int().optional(),
  pinned: z.boolean().optional(),
  subtasks: z
    .array(
      z.object({
        id: idSchema,
        title: titleSchema,
        status: taskStatusSchema,
        position: z.number().int().min(0).max(100000),
      }),
    )
    .max(200)
    .optional(),
});

/** Move a task inside its sibling group, optionally changing its planned day. */
export const reorderTaskSchema = z.object({
  id: idSchema,
  parentId: optionalIdSchema,
  /** Target planned-date group (`null` = unscheduled). */
  scheduledDate: optionalDateOnlySchema.optional(),
  /** Index inside the destination group. */
  targetIndex: z.number().int().min(0).max(10000),
});

/** Move a task to another category, under (or out of) a parent, or onto a day. */
export const moveTaskSchema = z.object({
  id: idSchema,
  parentId: optionalIdSchema.optional(),
  categoryId: optionalIdSchema.optional(),
  scheduledDate: optionalDateOnlySchema.optional(),
});

export const moveTaskToCategorySchema = z.object({
  id: idSchema,
  categoryId: optionalIdSchema,
});

export const clearCompletedSchema = z.object({
  scope: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("all") }),
    z.object({ kind: z.literal("category"), categoryId: idSchema }),
  ]),
});

/* -------------------------------------------------------------------------- */
/* Categories                                                                 */
/* -------------------------------------------------------------------------- */

export const createCategorySchema = z.object({
  name: nameSchema,
  color: colorSchema.optional(),
  icon: categoryIconSchema.optional(),
});

export const updateCategorySchema = z.object({
  id: idSchema,
  name: nameSchema.optional(),
  color: colorSchema.optional(),
  icon: categoryIconSchema.optional(),
  position: positionSchema.optional(),
});

/* -------------------------------------------------------------------------- */
/* Goals                                                                      */
/* -------------------------------------------------------------------------- */

/** The weight a goal gives its tasks in the Magic Task draw. */
export const goalWeightSchema = z
  .number({ invalid_type_error: "Pick a weight." })
  .int("Pick a whole number.")
  .min(GOAL_WEIGHT_MIN, `Pick a weight between ${GOAL_WEIGHT_MIN} and ${GOAL_WEIGHT_MAX}.`)
  .max(GOAL_WEIGHT_MAX, `Pick a weight between ${GOAL_WEIGHT_MIN} and ${GOAL_WEIGHT_MAX}.`);

/** `""` / `null` / `undefined` all mean "no why note". */
export const goalDescriptionSchema = z
  .union([
    z
      .string()
      .trim()
      .max(
        GOAL_DESCRIPTION_MAX_LENGTH,
        `Goal notes are limited to ${GOAL_DESCRIPTION_MAX_LENGTH} characters.`,
      ),
    z.null(),
    z.undefined(),
  ])
  .transform((value) => (value && value.length > 0 ? value : null));

export const createGoalSchema = z.object({
  name: nameSchema,
  color: colorSchema.optional(),
  description: goalDescriptionSchema.optional(),
  weight: goalWeightSchema.optional(),
});

export const updateGoalSchema = z
  .object({
    id: idSchema,
    name: nameSchema.optional(),
    color: colorSchema.optional(),
    description: goalDescriptionSchema.optional(),
    archived: z.boolean().optional(),
    weight: goalWeightSchema.optional(),
    position: positionSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 1, "Nothing to update.");

/* -------------------------------------------------------------------------- */
/* Settings                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Which hour the daily reminder is sent at, in the account's own timezone.
 *
 * The hour is matched by one shared broadcast job, so this is the only thing that
 * makes "remind me at 8 PM" possible without a job per account.
 */
export const reminderHourSchema = z
  .number({ invalid_type_error: "Pick an hour." })
  .int("Pick a whole hour.")
  .min(0, "Pick an hour between 0 and 23.")
  .max(23, "Pick an hour between 0 and 23.")
  .refine(isValidReminderHour, "Pick an hour between 0 and 23.");

export const updateSettingsSchema = z.object({
  theme: themeSchema.optional(),
  timezone: z
    .string()
    .trim()
    .min(1)
    .refine(isValidTimeZone, "Unknown timezone.")
    .optional(),
  weekStartsOn: z.number().int().min(0).max(6).optional(),
  fontScale: fontScaleSchema.optional(),
  navMode: navModeSchema.optional(),
  reminderHour: reminderHourSchema.optional(),
  // The header's task export/import tools. A plain on/off preference.
  dataToolsEnabled: z.boolean().optional(),
});

/** Nickname and avatar. Locked-avatar rules are enforced in the service/action. */
export const updateProfileSchema = z
  .object({
    nickname: nicknameSchema.optional(),
    avatarId: avatarIdSchema.optional(),
  })
  .refine(
    (value) => value.nickname !== undefined || value.avatarId !== undefined,
    "Nothing to update.",
  );

/* -------------------------------------------------------------------------- */
/* Habits                                                                     */
/* -------------------------------------------------------------------------- */

export const habitTitleSchema = z
  .string()
  .trim()
  .min(1, "A habit needs a title.")
  .max(TITLE_MAX_LENGTH, `Titles are limited to ${TITLE_MAX_LENGTH} characters.`);

/** Weekday numbers the habit is due on; normalised so storage is stable. */
export const habitDaysSchema = z
  .array(z.number().int().min(0).max(6), { invalid_type_error: "Pick at least one day." })
  .min(1, "A habit needs at least one day.")
  .max(7)
  .transform((days) => [...new Set(days)].sort((a, b) => a - b));

export const createHabitSchema = z.object({
  title: habitTitleSchema,
  notes: notesSchema.optional(),
  categoryId: optionalIdSchema.optional(),
  goalId: optionalIdSchema.optional(),
  days: habitDaysSchema.optional(),
});

export type CreateHabitValues = z.output<typeof createHabitSchema>;

export const updateHabitSchema = z
  .object({
    id: idSchema,
    title: habitTitleSchema.optional(),
    notes: notesSchema.optional(),
    categoryId: optionalIdSchema.optional(),
    goalId: optionalIdSchema.optional(),
    days: habitDaysSchema.optional(),
    paused: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 1, "Nothing to update.");

export type UpdateHabitValues = z.output<typeof updateHabitSchema>;

export const habitIdSchema = z.object({ id: idSchema });

/**
 * Ticking a habit's day off (or off again) from the month grid.
 *
 * Only a day that has already happened, and that the habit is actually due on,
 * is accepted — the service checks the same rule with the account's timezone.
 */
export const setHabitDaySchema = z.object({
  habitId: idSchema,
  date: dateOnlySchema,
  done: z.boolean(),
});

/* -------------------------------------------------------------------------- */
/* Notes                                                                      */
/* -------------------------------------------------------------------------- */

export const noteColorSchema = z.string().refine(isNoteColor, "Unknown note color.");

/** `""` and `null` both mean "no title". */
export const noteTitleSchema = z
  .union([
    z
      .string()
      .trim()
      .max(
        NOTE_TITLE_MAX_LENGTH,
        `Note titles are limited to ${NOTE_TITLE_MAX_LENGTH} characters.`,
      ),
    z.null(),
  ])
  .transform((value) => (value && value.length > 0 ? value : null));

export const noteContentSchema = z
  .string()
  .max(
    NOTE_CONTENT_MAX_LENGTH,
    `Notes are limited to ${NOTE_CONTENT_MAX_LENGTH} characters.`,
  )
  .transform((value) => sanitizeNoteHtml(value).trim());

/** Labels are free-form, trimmed, case-insensitively deduplicated and capped. */
export const noteLabelsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, "Labels cannot be empty.")
      .max(
        NOTE_LABEL_MAX_LENGTH,
        `Labels are limited to ${NOTE_LABEL_MAX_LENGTH} characters.`,
      ),
  )
  .max(NOTE_LABEL_LIMIT, `A note can have at most ${NOTE_LABEL_LIMIT} labels.`)
  .transform((labels) => addNoteLabels([], labels.map(normalizeNoteLabel)));

export const createNoteSchema = z
  .object({
    title: noteTitleSchema.optional(),
    content: noteContentSchema.optional(),
    color: noteColorSchema.optional(),
    pinned: z.boolean().optional(),
    labels: noteLabelsSchema.optional(),
  })
  .refine(
    (value) =>
      (value.title?.length ?? 0) > 0 || (value.content ? !isEmptyNoteContent(value.content) : false),
    "A note needs a title or some text.",
  );

export type CreateNoteValues = z.output<typeof createNoteSchema>;

export const updateNoteSchema = z
  .object({
    id: idSchema,
    title: noteTitleSchema.optional(),
    content: noteContentSchema.optional(),
    color: noteColorSchema.optional(),
    pinned: z.boolean().optional(),
    labels: noteLabelsSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 1, "Nothing to update.");

export type UpdateNoteValues = z.output<typeof updateNoteSchema>;

export const noteIdSchema = z.object({ id: idSchema });

/** Drag-and-drop order of the notes board, plus an optional pin flip. */
export const reorderNotesSchema = z.object({
  orderedIds: z.array(idSchema).min(1).max(5000),
  pinned: z
    .object({ id: idSchema, pinned: z.boolean() })
    .optional(),
});

export type ReorderNotesValues = z.output<typeof reorderNotesSchema>;

/* -------------------------------------------------------------------------- */
/* Web Push                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * A device registering itself for the daily reminder.
 *
 * These values come from the browser's own push manager, which makes them
 * plausible rather than trusted: they are shaped like a real endpoint and real
 * keys, and the service re-checks them at the boundary. The owner is never taken
 * from the request — it comes from the session.
 */
export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .refine(isValidPushEndpoint, "That is not a valid notification endpoint.")
    // Shape only says "an https URL". Delivery is a server-side POST, so the host
    // must be a real push provider or the endpoint becomes an SSRF primitive.
    .refine(isKnownPushService, "That device's push service is not supported."),
  p256dh: z
    .string()
    .trim()
    .refine(
      (value) => isValidSubscriptionKey(value, "p256dh"),
      "That device key is not valid.",
    ),
  auth: z
    .string()
    .trim()
    .refine((value) => isValidSubscriptionKey(value, "auth"), "That device secret is not valid."),
});

export type PushSubscriptionValues = z.output<typeof pushSubscriptionSchema>;

/** Identifying one device of the account — to disable it, or to test it. */
export const pushEndpointSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .refine(isValidPushEndpoint, "That is not a valid notification endpoint."),
});

export type PushEndpointValues = z.output<typeof pushEndpointSchema>;

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

export type FieldErrors = Record<string, string[]>;

/** Flatten a Zod error into the `{ field: [messages] }` shape used by the UI. */
export function flattenZodError(error: z.ZodError): FieldErrors {
  const fields: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    fields[key] = [...(fields[key] ?? []), issue.message];
  }
  return fields;
}

export function firstErrorMessage(error: z.ZodError, fallback = "Invalid input."): string {
  return error.issues[0]?.message ?? fallback;
}

export const statusValues = taskStatusSchema.options as TaskStatus[];
