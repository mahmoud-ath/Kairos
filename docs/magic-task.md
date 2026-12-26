# Magic Task — how the random draw works

Status: **shipped 2026-12-03**. This page explains `/magic` end to end: what goes
into the hat, how one task is pulled out, and which of the two sides (server or
browser) does each draw.

The whole feature is three files:

| File | Role |
| --- | --- |
| [`src/lib/magic.ts`](../src/lib/magic.ts) | the rules — build the pool, draw from it. Pure, no React, no database |
| [`src/app/(app)/magic/page.tsx`](../src/app/(app)/magic/page.tsx) | Server Component — loads the tasks, makes the **first** draw |
| [`src/components/magic/magic-view.tsx`](../src/components/magic/magic-view.tsx) | Client Component — the filters, the card, and every later draw |
| [`tests/unit/magic.test.ts`](../tests/unit/magic.test.ts) | 16 tests over the pool rules and the draw |

Nothing about the draw is stored. There is no `magic` table, no "last drawn"
column, and no migration — a draw is a computation over the task list the page
already has.

---

## 1. Filling the hat

`magicCandidates(tasks, filters)` turns the task tree into a flat list of things
that could be drawn.

It receives the same list the workspace pages use (`listTasks`): **top-level
tasks with their subtasks nested inside**, habit instances already excluded. A
subtask is not a row in that list — it lives in its parent's `subtasks` array —
so the function flattens the tree itself:

```text
P: Draft the Q4 roadmap        → candidate "roadmap"  (parent)
   S: Outline the themes      → candidate "outline"  (subtask)
   S: Review with the team    ← skipped, already DONE
P: Buy groceries              → candidate "groceries"
P: Send the invoice           ← skipped, already DONE
P: Floss (habit instance)     ← skipped, it is not an ordinary task
```

### What can be drawn

| Rule | Why |
| --- | --- |
| `status === "TODO"` only | a finished task is not something to focus on |
| top-level tasks **and** their open subtasks | the filter "task type" exists precisely to choose between the two |
| habit instances excluded (`task.habitId`) | a habit is configured on the Habits page and is quarantined to Today (see `lib/views.ts`); it is not a queue item |
| subtasks of a **completed** parent excluded | completing a parent completes its subtasks, so an open one under a done parent is stale data or mid-refresh. The task list would never show it |
| category filter matches the **parent's** category | subtasks inherit their parent's category — they have no category of their own |

Each candidate carries what the card needs: title, notes, category, kind
(`parent` / `subtask`), the parent's id and title (for a subtask), the planned
and due dates, and the `2/4` subtask progress (for a parent).

The category filter reuses `matchesCategory` from `lib/filters.ts`, so `null`
means "every category" and `UNCATEGORIZED_ID` means "the tasks with no category"
— exactly like the filter in All Tasks. There is no second definition of "which
category is this".

---

## 2. Pulling one out

The draw is a handful of lines, and it is the same function everywhere
(`pickMagicCandidate` in `lib/magic.ts`, comments trimmed):

```ts
const { random = Math.random, excludeId = null } = options;
const withoutCurrent =
  excludeId === null ? candidates : candidates.filter((candidate) => candidate.id !== excludeId);
const pool = withoutCurrent.length > 0 ? withoutCurrent : candidates;
if (pool.length === 0) return null;

const index = weightedPickIndex(pool.map((candidate) => candidate.weight), random);
return pool[Math.max(0, index)];
```

Read it as: *remove the task already on screen (if asked to), pick an index by
weight, return that candidate.*

### Goal weights

Every candidate carries a `weight` — the **goal's** weight when the task belongs
to a goal (`Task.goalId`; a subtask inherits its parent's), or the baseline of
`1` when it has none. `weightedPickIndex` (in `lib/goals.ts`) gives each
candidate an interval proportional to its weight, so a task in a goal of weight
3 is three times as likely to be drawn as one of weight 1. Weight 1 (or no goal)
behaves exactly like the uniform draw above — and since the minimum is 1, a goal
can only ever make its work *more* likely, never invisible. **Weights are edited
right on `/magic`** — the goal weights panel under the card (`updateGoalWeightAction`,
local state so the next draw uses the new value at once); goals themselves are
created and named on `/goals`. The weights reach the draw through the same goal
list the shell already loads (`goalWeightMap()`).

- **`random()` is a parameter, not a global.** It defaults to `Math.random`, and
  the tests pass `() => 0`, `() => 1` or a stepped function to pin the result. This
  is the only reason the draw is testable at all — a function that reads
  `Math.random` directly can only be asserted on statistically.
- **`weightedPickIndex(weights, random)`** maps `[0, 1)` onto the weighted
  intervals: with every weight at 1 it is the plain uniform `Math.floor(random()
  * n)` draw (each candidate gets `1/n`); with weights it is
  `weight / totalWeight`. No sorting, no shuffling a copy, no
  `sort(() => Math.random() - 0.5)` (that one is *not* uniform, and is a classic
  bug). An injected `random()` of `1` still clamps to the last candidate.
- **`excludeId`** is "pick another": the task you are looking at is removed first,
  so the button visibly does something. If that leaves nothing (it was the only
  candidate), the pool falls back to the full list and you see the same task again
  — a card that stays put is better than an empty one you cannot explain.
- **Empty pool → `null`.** The view turns that into "Nothing left in this pool".

> Note the difference: `Math.random` is fine here because nothing is at stake —
> this is a nudge, not a lottery, a token or an id. If a reproducible draw were
> ever needed (a seeded "shuffle of the day"), `random` is already injectable and
> nothing else has to change.

### A worked example

Pool of 4, `excludeId` not needed:

| `random()` | `floor(random() × 4)` | drawn |
| --- | --- | --- |
| `0.00` | `0` | candidate 1 |
| `0.24` | `0` | candidate 1 |
| `0.25` | `1` | candidate 2 |
| `0.99` | `3` | candidate 4 |

Each candidate owns a quarter of the interval `[0, 1)` — that *is* the uniformity.

---

## 3. Who draws, and when

Two draws happen on the server-rendered page; every other draw is an interaction
in the browser.

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server Component (page.tsx)
  participant C as Client Component (magic-view)

  B->>S: GET /magic
  S->>S: listTasks() → magicCandidates() → pickMagicCandidate()
  S-->>B: HTML with the card + initialPickId
  Note over B,C: page is painted with a task already on it
  B->>C: "Pick another" / change a filter / "Mark complete"
  C->>C: rebuild pool, pickMagicCandidate({ excludeId })
  C->>B: card swaps (animate-fade-up, keyed by task id)
```

| Moment | Where | Call | `excludeId` |
| --- | --- | --- | --- |
| First paint | server, `page.tsx` | `pickMagicCandidate(magicCandidates(tasks, DEFAULT_MAGIC_FILTERS))` | no — a fresh page load is an independent draw, so a reload may show the same task again |
| Change category / type | browser | rebuild the pool with the new filters, then draw | yes |
| Change a goal's weight (panel on `/magic`) | browser | local weight state updates the pool, then the server saves it | — |
| "Pick another" | browser | draw from the current pool | yes |
| After "Mark complete" | browser | draw from the pool minus the finished task (and its subtasks, if it was a parent) | yes |

### Why the first draw is on the server

The obvious version is `useState(() => pickMagicCandidate(...))` in the client
component. It renders twice — once during server rendering, once on the client —
and `Math.random()` gives a **different** answer each time. React then has to
throw the server HTML away, and you get either a visible flicker or a hydration
mismatch in the console.

So the server makes the one draw that ends up in the HTML, and passes the result
in as a prop:

```tsx
const initialPick = pickMagicCandidate(magicCandidates(tasks, DEFAULT_MAGIC_FILTERS));
return <MagicView tasks={tasks} initialPickId={initialPick?.id ?? null} />;
```

The client then only stores the **id** (`useState(initialPickId)`), never the
object. That matters: after `router.refresh()` the task list arrives again, and
looking the id up in the freshly computed pool means the card shows the current
title, category and date instead of a snapshot from the previous render.

The route is dynamic (the `(app)` layout is `force-dynamic`), so the draw is not
frozen into a cached page.

---

## 4. Where the pool can disagree with the list

Two places where the card can be stricter than the rest of the app, both on
purpose:

- **The "N open tasks" label counts candidates, not tasks.** A task with three
  open subtasks contributes **four** candidates. So the number can be higher than
  the sidebar's *All Tasks* counter, which counts top-level tasks only.
- **Each *candidate* is weighted, not each task.** In the `any` type mode a task
  with four subtasks contributes five weighted candidates while a childless task
  contributes one. That is a defensible reading of "pick something to work on" —
  subtasks are work too — but if you want one entry per task, choose the *Parent
  tasks* filter, which removes the imbalance entirely. Goal weights multiply on
  top of this: a goal of weight 3 makes every candidate in it three times as
  likely.

One more, temporary: a task finished from the card is held in a local
`finishedIds` array until `router.refresh()` lands. Without it, the row is still
`TODO` in the last render the client received, and the next draw could offer the
task you just completed.

---

## 5. Verifying it

**Unit tests** (`bun run test`, `tests/unit/magic.test.ts`) pin the rules, not the
luck:

- the pool contains exactly what it should (open parents, open subtasks) and
  nothing else (no habit instances, no completed rows, no subtasks of a completed
  parent, no completed subtasks)
- a subtask carries its parent's title and category
- the category filter matches a real id **and** the uncategorized bucket
- the type filter narrows to parents or to subtasks, and combines with the category
- the draw lands on the first candidate at `0`, the last at `1`, covers every
  index across the interval, skips `excludeId`, and repeats the lone candidate
  instead of returning nothing

**In a browser**, the interesting properties are not "is it random" (one draw
proves nothing) but:

1. six clicks of *Pick another* produce more than one distinct title;
2. a filter change never leaves the previous task's category on the card;
3. a category with no open work shows "Nothing left in this pool" rather than a
   stale card;
4. *Mark complete* produces the celebration toast, the task leaves the pool, and
   the row is `DONE` in the database.

---

## 6. If you extend it

- **A new exclusion** (say, skip tasks due next month) belongs in
  `magicCandidates`, next to the others, with one line in the unit test that
  asserts it. Never in the view — the pool is the single place that decides what
  is drawable.
- **A new filter** is a field on `MagicFilters` plus a clause in
  `magicCandidates`; the select in `magic-view.tsx` only has to call the same
  "rebuild the pool, then draw" path the existing two use.
- **A new kind of candidate** (a habit day, a note) needs a `MagicKind`, a branch
  in the flattening loop, and a label on the card. Keep the card generic by
  putting anything kind-specific into the candidate itself (that is why a subtask
  carries `parentTitle` instead of the view going looking for it).
- **Never** move the first draw into `useState(() => …)` — see §3.
