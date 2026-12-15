import { describe, expect, it } from "vitest";

import {
  decodeNoteEntities,
  isEmptyNoteContent,
  NOTE_CARD_PREVIEW_CHARS,
  NOTE_CARD_PREVIEW_LINES,
  noteEditorHtml,
  notePlainText,
  parseNoteHtml,
  previewNoteContent,
  sanitizeNoteHtml,
} from "@/lib/note-format";

describe("sanitizing note HTML", () => {
  it("keeps the allowed rich-text tags and drops attributes", () => {
    const dirty =
      '<h1 style="color:red" onclick="alert(1)">Title</h1>' +
      '<p class="x">para</p>' +
      "<strong>bold</strong><em>italic</em><u>under</u><br/>" +
      "<div>line</div>";
    expect(sanitizeNoteHtml(dirty)).toBe(
      "<h1>Title</h1><p>para</p><b>bold</b><i>italic</i><u>under</u><br><div>line</div>",
    );
  });

  it("drops script and style content entirely", () => {
    expect(sanitizeNoteHtml("hello <script>alert(1)</script><style>b{}</style> world")).toBe(
      "hello  world",
    );
  });

  it("unwraps unknown tags and keeps their text", () => {
    expect(sanitizeNoteHtml('<a href="https://x">link</a> <img src=x onerror=alert(1)>')).toBe(
      "link ",
    );
  });

  it("escapes stray angle brackets and keeps known entities", () => {
    expect(sanitizeNoteHtml("2 < 3 & 4 > 1")).toBe("2 &lt; 3 &amp; 4 &gt; 1");
    expect(sanitizeNoteHtml("Tom &amp; Jerry &lt;3")).toBe("Tom &amp; Jerry &lt;3");
  });

  it("drops comments and doctypes", () => {
    expect(sanitizeNoteHtml("<!DOCTYPE html><!-- hi --><b>ok</b>")).toBe("<b>ok</b>");
  });
});

describe("decoding entities", () => {
  it("handles named and numeric entities", () => {
    expect(decodeNoteEntities("&amp;&lt;&gt;&quot;&#39;&nbsp;")).toBe("&<>\"'\u00a0");
    expect(decodeNoteEntities("&#65;&#x42;")).toBe("AB");
    expect(decodeNoteEntities("&unknown;")).toBe("&unknown;");
  });
});

describe("parsing note HTML into nodes", () => {
  it("turns tags into a nested tree and newlines into breaks", () => {
    const nodes = parseNoteHtml("<h1>Title</h1>one\ntwo<b> bold</b>");
    expect(nodes).toEqual([
      {
        kind: "element",
        tag: "h1",
        children: [{ kind: "text", text: "Title" }],
      },
      { kind: "text", text: "one" },
      { kind: "element", tag: "br", children: [] },
      { kind: "text", text: "two" },
      {
        kind: "element",
        tag: "b",
        children: [{ kind: "text", text: " bold" }],
      },
    ]);
  });

  it("tolerates stray closing tags without throwing", () => {
    expect(parseNoteHtml("</b>text</h1>")).toEqual([{ kind: "text", text: "text" }]);
  });
});

describe("plain text and emptiness", () => {
  it("strips formatting and separates blocks with newlines", () => {
    const html = "<h1>Title</h1><div>First <b>bold</b></div><div>Second</div>";
    expect(notePlainText(html)).toBe("Title\nFirst bold\nSecond");
  });

  it("reads legacy plain text and its line breaks", () => {
    expect(notePlainText("line one\nline two")).toBe("line one\nline two");
  });

  it("treats markup without visible text as empty", () => {
    expect(isEmptyNoteContent("")).toBe(true);
    expect(isEmptyNoteContent("<br><div><br></div>")).toBe(true);
    expect(isEmptyNoteContent("<b>   </b>")).toBe(true);
    expect(isEmptyNoteContent("<h1>Hi</h1>")).toBe(false);
  });

  it("prepares legacy content so the editor keeps its line breaks", () => {
    expect(noteEditorHtml("one\ntwo")).toBe("one<br>two");
    expect(noteEditorHtml("")).toBe("");
    expect(noteEditorHtml(null)).toBe("");
  });
});

describe("card preview budget", () => {
  it("leaves a short note untouched", () => {
    const preview = previewNoteContent("<h1>Title</h1><div>Short body</div>");
    expect(preview.truncated).toBe(false);
    expect(notePlainText("<h1>Title</h1><div>Short body</div>")).toBe("Title\nShort body");
    expect(preview.nodes).toEqual(parseNoteHtml("<h1>Title</h1><div>Short body</div>"));
  });

  it("truncates long text at the character limit and appends an ellipsis", () => {
    const long = "a".repeat(NOTE_CARD_PREVIEW_CHARS + 200);
    const preview = previewNoteContent(long);
    expect(preview.truncated).toBe(true);
    const visible = preview.nodes
      .map((node) => (node.kind === "text" ? node.text : ""))
      .join("");
    expect(visible).toHaveLength(NOTE_CARD_PREVIEW_CHARS + 1);
    expect(visible.endsWith("…")).toBe(true);
  });

  it("respects the line limit for a note full of breaks", () => {
    const lines = Array.from({ length: 30 }, (_, index) => `Line ${index + 1}`).join("\n");
    const preview = previewNoteContent(lines);
    expect(preview.truncated).toBe(true);
    const rendered = preview.nodes
      .map((node) =>
        node.kind === "text" ? node.text : node.tag === "br" ? "\n" : "",
      )
      .join("");
    expect(rendered.split("\n").length).toBeLessThanOrEqual(NOTE_CARD_PREVIEW_LINES);
    expect(rendered.endsWith("…")).toBe(true);
  });

  it("counts block elements as lines and preserves formatting of what it keeps", () => {
    const preview = previewNoteContent("<h1>Title</h1><div>Body</div>", { maxLines: 1 });
    expect(preview.truncated).toBe(true);
    expect(preview.nodes).toHaveLength(1);
    expect(preview.nodes[0]).toEqual({
      kind: "element",
      tag: "h1",
      children: [{ kind: "text", text: "Title…" }],
    });
  });

  it("truncates inside inline formatting without losing the tag", () => {
    const preview = previewNoteContent("<b>abcdefghij</b>", { maxChars: 4 });
    expect(preview.truncated).toBe(true);
    expect(preview.nodes).toEqual([
      {
        kind: "element",
        tag: "b",
        children: [{ kind: "text", text: "abcd…" }],
      },
    ]);
  });

  it("returns an empty preview for an empty note", () => {
    expect(previewNoteContent("")).toEqual({ nodes: [], truncated: false });
    expect(previewNoteContent(null)).toEqual({ nodes: [], truncated: false });
  });
});
