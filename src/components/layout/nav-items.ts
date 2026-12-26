"use client";

import {
  CalendarDays,
  CircleCheckBig,
  ListTodo,
  Repeat,
  Sparkles,
  SquarePen,
  Target,
} from "lucide-react";

import type { ViewCounts } from "@/lib/views";

export type NavItem = {
  href: string;
  label: string;
  icon: typeof ListTodo;
  /**
   * Which counter to show at the end of the row. Omitted where a number would be
   * noise rather than information — Magic Task draws from the same pool as All
   * Tasks, so its badge would only repeat that count.
   */
  countKey?: Exclude<keyof ViewCounts, "byCategory">;
};

/**
 * Sidebar navigation.
 *
 * There is no Inbox and no separate Upcoming view: every day — past, today and
 * future — is listed in All Tasks, and anything without a date shows up there as
 * "Unscheduled".
 *
 * Habits sits apart from the task views on purpose: it defines the repeating
 * work, while the tasks it generates belong to Today alone.
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/today", label: "Today", icon: CalendarDays, countKey: "today" },
  { href: "/tasks", label: "All Tasks", icon: ListTodo, countKey: "all" },
  // Not a list of work but a way to stop choosing: it draws one open task from
  // the same pool All Tasks counts, so it carries no badge of its own.
  { href: "/magic", label: "Magic Task", icon: Sparkles },
  // What the work is for: the goals themselves. Its weight is set on Magic Task.
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/completed", label: "Completed", icon: CircleCheckBig, countKey: "completed" },
  { href: "/habits", label: "Habits", icon: Repeat, countKey: "habits" },
  // Free-form notes: no counter, because a note is not work to finish.
  { href: "/notes", label: "Notes", icon: SquarePen },
];
