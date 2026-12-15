import { describe, expect, it } from "vitest";

import {
  addNoteLabels,
  collectNoteLabels,
  DEFAULT_NOTE_COLOR,
  filterNotes,
  filterNotesByLabel,
  hasNoteLabel,
  isNoteColor,
  normalizeNoteLabel,
  noteColorCard,
  noteColorSpec,
  noteColorSwatch,
  noteHeading,
  NOTE_COLOR_IDS,
  NOTE_COLORS,
  parseNoteLabelInput,
  removeNoteLabel,
  sortNotes,
} from "@/lib/notes";
import type { NoteLike } from "@/lib/notes";
import { NOTE_LABEL_LIMIT } from "@/lib/constants";

function note(overrides: Partial<NoteLike> & { id: string }): NoteLike {
  return {
    title: null,
    content: "",
    pinned: false,
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("note colors", () => {
  it("has unique colour ids and a default palette entry", () => {
    expect(new Set(NOTE_COLOR_IDS).size).toBe(NOTE_COLOR_IDS.length);
    expect(NOTE_COLOR_IDS).toContain(DEFAULT_NOTE_COLOR);
    expect(noteColorSpec("default").id).toBe("default");
  });

  it("accepts only palette ids", () => {
    expect(isNoteColor("yellow")).toBe(true);
    expect(isNoteColor("chartreuse")).toBe(false);
    expect(isNoteColor(null)).toBe(false);
  });

  it("falls back to the default card for an unknown stored colour", () => {
    expect(noteColorSpec("chartreuse").id).toBe("default");
    expect(noteColorCard("chartreuse")).toBe(NOTE_COLORS[0].card);
    expect(noteColorSwatch(undefined)).toBe(NOTE_COLORS[0].swatch);
  });
});

describe("sorting notes", () => {
  it("puts pinned notes first, most recently updated first", () => {
    const older = note({ id: "older", updatedAt: "2026-12-01T09:00:00.000Z" });
    const newer = note({ id: "newer", updatedAt: "2026-12-02T09:00:00.000Z" });
    const pinnedOld = note({
      id: "pinned-old",
      pinned: true,
      updatedAt: "2026-11-01T09:00:00.000Z",
    });
    const pinnedNew = note({
      id: "pinned-new",
      pinned: true,
      updatedAt: "2026-11-02T09:00:00.000Z",
    });

    expect(sortNotes([older, pinnedOld, newer, pinnedNew]).map((item) => item.id)).toEqual([
      "pinned-new",
      "pinned-old",
      "newer",
      "older",
    ]);
  });

  it("does not mutate the input", () => {
    const items = [note({ id: "a" }), note({ id: "b", pinned: true })];
    const sorted = sortNotes(items);
    expect(sorted).not.toBe(items);
    expect(items.map((item) => item.id)).toEqual(["a", "b"]);
    expect(sorted.map((item) => item.id)).toEqual(["b", "a"]);
  });
});

describe("filtering notes", () => {
  const notes = [
    note({ id: "one", title: "Groceries", content: "Milk and bread" }),
    note({ id: "two", title: null, content: "Call the plumber about the sink" }),
  ];

  it("matches titles and text case-insensitively", () => {
    expect(filterNotes(notes, "MILK").map((item) => item.id)).toEqual(["one"]);
    expect(filterNotes(notes, "plumber").map((item) => item.id)).toEqual(["two"]);
    expect(filterNotes(notes, "i").map((item) => item.id)).toEqual(["one", "two"]);
  });

  it("returns every note for an empty query", () => {
    expect(filterNotes(notes, "   ").map((item) => item.id)).toEqual(["one", "two"]);
  });

  it("returns nothing when no note matches", () => {
    expect(filterNotes(notes, "dentist")).toEqual([]);
  });
});

describe("note headings", () => {
  it("uses the title when there is one", () => {
    expect(noteHeading({ title: "Ideas", content: "Anything" })).toBe("Ideas");
  });

  it("falls back to the first line of the text, truncated", () => {
    expect(noteHeading({ title: null, content: "First line\nSecond line" })).toBe(
      "First line",
    );
    const long = "a".repeat(100);
    const heading = noteHeading({ title: null, content: long });
    expect(heading).toHaveLength(60);
    expect(heading.endsWith("…")).toBe(true);
  });

  it("names an empty note", () => {
    expect(noteHeading({ title: null, content: "   " })).toBe("Untitled note");
  });

  it("uses the visible text of a formatted note", () => {
    expect(noteHeading({ title: null, content: "<h1>Shopping list</h1><div>Milk</div>" })).toBe(
      "Shopping list",
    );
  });
});

describe("manual ordering", () => {
  it("orders by position inside the pinned/unpinned groups", () => {
    const a = note({ id: "a", position: 2 });
    const b = note({ id: "b", position: 0 });
    const c = note({ id: "c", position: 1 });
    const pinnedLate = note({ id: "pinned-late", pinned: true, position: 9 });
    const pinnedEarly = note({ id: "pinned-early", pinned: true, position: 3 });

    expect(sortNotes([a, pinnedLate, b, c, pinnedEarly]).map((item) => item.id)).toEqual([
      "pinned-early",
      "pinned-late",
      "b",
      "c",
      "a",
    ]);
  });
});

describe("formatted note search", () => {
  it("matches visible text, not markup", () => {
    const formatted = note({
      id: "formatted",
      title: null,
      content: "<h1>Groceries</h1><div>Milk and <b>bread</b></div>",
    });
    expect(filterNotes([formatted], "groceries").map((item) => item.id)).toEqual(["formatted"]);
    expect(filterNotes([formatted], "bread").map((item) => item.id)).toEqual(["formatted"]);
    expect(filterNotes([formatted], "h1")).toEqual([]);
  });
});

describe("note labels", () => {
  it("normalises and splits typed labels", () => {
    expect(normalizeNoteLabel("  Work   stuff  ")).toBe("Work stuff");
    expect(parseNoteLabelInput("work, ideas ,, home")).toEqual(["work", "ideas", "home"]);
  });

  it("deduplicates case-insensitively and keeps the first spelling", () => {
    expect(addNoteLabels(["Work"], ["work", "Ideas", "IDEAS"])).toEqual(["Work", "Ideas"]);
  });

  it("caps the number of labels on a note", () => {
    const many = Array.from({ length: NOTE_LABEL_LIMIT + 5 }, (_, index) => `label-${index}`);
    expect(addNoteLabels([], many)).toHaveLength(NOTE_LABEL_LIMIT);
  });

  it("removes a label case-insensitively", () => {
    expect(removeNoteLabel(["Work", "Ideas"], "work")).toEqual(["Ideas"]);
  });

  it("filters notes by label", () => {
    const work = note({ id: "work", labels: ["Work", "Urgent"] });
    const home = note({ id: "home", labels: ["Home"] });
    const plain = note({ id: "plain" });

    expect(hasNoteLabel(work, "urgent")).toBe(true);
    expect(hasNoteLabel(plain, "Work")).toBe(false);
    expect(filterNotesByLabel([work, home, plain], "work").map((item) => item.id)).toEqual([
      "work",
    ]);
    expect(filterNotesByLabel([work, home, plain], null)).toHaveLength(3);
  });

  it("collects distinct labels with counts", () => {
    const notes = [
      note({ id: "a", labels: ["Work", "Ideas"] }),
      note({ id: "b", labels: ["work"] }),
      note({ id: "c", labels: ["Home"] }),
    ];
    expect(collectNoteLabels(notes)).toEqual([
      { label: "Home", count: 1 },
      { label: "Ideas", count: 1 },
      { label: "Work", count: 2 },
    ]);
  });
});
