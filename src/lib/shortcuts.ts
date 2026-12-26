/**
 * Keyboard shortcuts.
 *
 * Pure and dependency-free, so the matching rules can be tested without a DOM —
 * the listener that feeds them lives in `ShortcutProvider`.
 *
 * Two shapes exist:
 *
 * - a **modifier combo**, written `["shift", "t"]` (Shift + T) or
 *   `["mod", "k"]` (⌘K on macOS, Ctrl+K elsewhere);
 * - a **sequence**, written `["g", "t"]` — one key, then another. The resolver
 *   still supports this, but the default table does not use it.
 *
 * `keyTokens` is the only thing that turns a keyboard event into tokens, because
 * `KeyboardEvent.key` alone cannot express the modifiers: Shift+T arrives as
 * `"T"` and normalises to `"t"`. Punctuation is the exception — `?` is already
 * what Shift+/ produces, so it is bound as a single token.
 */
export type ShortcutId =
  | "go-today"
  | "go-tasks"
  | "go-magic"
  | "go-goals"
  | "go-completed"
  | "go-habits"
  | "go-notes"
  | "go-statistics"
  | "go-settings"
  | "search"
  | "new-task"
  | "toggle-theme"
  | "help";

export type ShortcutGroup = "Go to" | "Actions";

export type Shortcut = {
  id: ShortcutId;
  /**
   * The tokens this shortcut needs, in order.
   *
   * `["t"]` is a plain key. `["shift", "t"]` is Shift + T — a leading modifier
   * token is matched against the modifier, not against a key press.
   */
  keys: readonly string[];
  label: string;
  group: ShortcutGroup;
};

export const SHORTCUTS: readonly Shortcut[] = [
  // Go to — Shift + letter. One modifier, one key, no waiting for a second
  // press, so navigation is immediate.
  { id: "go-today", keys: ["shift", "t"], label: "Today", group: "Go to" },
  { id: "go-tasks", keys: ["shift", "a"], label: "All Tasks", group: "Go to" },
  { id: "go-magic", keys: ["shift", "m"], label: "Magic Task", group: "Go to" },
  { id: "go-goals", keys: ["shift", "g"], label: "Goals", group: "Go to" },
  { id: "go-completed", keys: ["shift", "c"], label: "Completed", group: "Go to" },
  { id: "go-habits", keys: ["shift", "h"], label: "Habits", group: "Go to" },
  { id: "go-notes", keys: ["shift", "n"], label: "Notes", group: "Go to" },
  { id: "go-statistics", keys: ["shift", "s"], label: "Statistics", group: "Go to" },
  { id: "go-settings", keys: ["shift", "i"], label: "Settings", group: "Go to" },

  // Actions — one unmodified key. `t` and `Shift+T` are different bindings, so
  // toggling the theme does not navigate away.
  { id: "search", keys: ["mod", "k"], label: "Search on this page", group: "Actions" },
  { id: "new-task", keys: ["n"], label: "New task", group: "Actions" },
  { id: "toggle-theme", keys: ["t"], label: "Switch theme", group: "Actions" },
  // `?` is Shift+/ on most layouts, but `event.key` already reports `?` — see
  // `keyTokens`, which deliberately does not add a `shift` token to punctuation.
  { id: "help", keys: ["?"], label: "Keyboard shortcuts", group: "Actions" },
];

/** How long the first key of a sequence waits for its second. */
export const SEQUENCE_TIMEOUT_MS = 1200;

/** Groups in the order the help dialog shows them. */
export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = ["Go to", "Actions"];

/** Keys waiting for a follow-up, e.g. `["g"]` after pressing G. */
export type Pending = readonly string[];

/**
 * Modifier tokens `keyTokens` can produce, in the order they are written.
 *
 * `mod` is the platform's command key — ⌘ on macOS, Ctrl everywhere else — so a
 * single binding reads naturally on both without asking the table which OS it is
 * running on.
 */
export const MODIFIER_TOKENS = ["mod", "shift"] as const;

export function isModifierToken(token: string): boolean {
  return (MODIFIER_TOKENS as readonly string[]).includes(token);
}

/** `KeyboardEvent.key` → the token used in the table above. */
export function normalizeKey(key: string): string {
  return key === " " ? "space" : key.toLowerCase();
}

/**
 * The token(s) one key press contributes.
 *
 * A modifier is named only when it produced a **letter**, because that is the
 * only case `KeyboardEvent.key` hides: `Shift+T` reports `"T"`, which normalises
 * to the same `"t"` as the unshifted key. ⌘/Ctrl outranks Shift (⌘K is the search
 * binding whether or not Shift is down). For punctuation the shifted character
 * already *is* the key (`?`), and for named keys (`Escape`) the modifier is
 * irrelevant — naming it there would make `Shift+/` impossible to bind.
 */
export function keyTokens(event: {
  key: string;
  shiftKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
}): string[] {
  const key = normalizeKey(event.key);
  if ((event.metaKey || event.ctrlKey) && /^[a-z]$/.test(key)) return ["mod", key];
  if (event.shiftKey && /^[a-z]$/.test(key)) return ["shift", key];
  return [key];
}

function matches(keys: readonly string[], pressed: readonly string[]): boolean {
  return keys.length === pressed.length && keys.every((key, index) => key === pressed[index]);
}

function startsWith(keys: readonly string[], pressed: readonly string[]): boolean {
  return pressed.every((key, index) => keys[index] === key);
}

/**
 * Resolve one key press.
 *
 * Returns the shortcut to run (if the press completed one) and whatever should
 * be remembered for the next press. An unrecognized key — or a sequence that
 * cannot continue — clears the pending keys, so a mistyped prefix does not
 * swallow the next command.
 */
export function resolveShortcut(
  pending: Pending,
  key: string | readonly string[],
): { shortcut: Shortcut | null; pending: Pending } {
  const pressed = [...pending, ...(typeof key === "string" ? [key] : key)];

  const exact = SHORTCUTS.find((shortcut) => matches(shortcut.keys, pressed));
  if (exact) return { shortcut: exact, pending: [] };

  const couldContinue = SHORTCUTS.some(
    (shortcut) => shortcut.keys.length > pressed.length && startsWith(shortcut.keys, pressed),
  );
  if (couldContinue) return { shortcut: null, pending: pressed };

  return { shortcut: null, pending: [] };
}

/**
 * Readable form for the help dialog.
 *
 * A ⌘/Ctrl combo reads `⌘K` (the way every app writes it), a Shift combo reads
 * `Shift + T`, and a sequence reads `g then t`. The two are never mixed in the
 * table, but the helper handles both rather than assuming.
 */
export function keysLabel(keys: readonly string[]): string {
  if (keys.length > 0 && keys[0] === "mod") {
    return `⌘${keys
      .slice(1)
      .map((token) => (isModifierToken(token) ? "" : token.toUpperCase()))
      .join("")}`;
  }
  if (keys.length > 0 && isModifierToken(keys[0])) {
    return keys
      .map((token) => (isModifierToken(token) ? "Shift" : token.toUpperCase()))
      .join(" + ");
  }
  return keys.join(" then ");
}

/** The table, grouped for the help dialog. */
export function groupedShortcuts(): { group: ShortcutGroup; items: Shortcut[] }[] {
  return SHORTCUT_GROUPS.map((group) => ({
    group,
    items: SHORTCUTS.filter((shortcut) => shortcut.group === group),
  }));
}
