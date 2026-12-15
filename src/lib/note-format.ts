/**
 * Rich-text for notes.
 *
 * Notes store a **small, safe subset of HTML** in `Note.content`: headings
 * (`h1`, `h2`), bold (`b`/`strong`), italic (`i`/`em`), underline (`u`), line
 * breaks (`br`) and block wrappers (`div`/`p`). Nothing else is kept — no
 * attributes, no styles, no links, no scripts.
 *
 * Everything here is pure and DOM-free so it can run on the server (the Zod
 * boundary sanitises on every write, the backup importer sanitises on import)
 * and in unit tests. The client never injects HTML directly: `parseNoteHtml`
 * turns the sanitised string into a tiny tree, which React renders as elements
 * and text nodes — so an injected string can never become executable markup.
 */

export type NoteInlineTag = "b" | "i" | "u";
export type NoteBlockTag = "h1" | "h2" | "div" | "p";
export type NoteTag = NoteInlineTag | NoteBlockTag | "br";

export type NoteTextNode = { kind: "text"; text: string };
export type NoteElementNode = {
  kind: "element";
  tag: NoteTag;
  children: NoteNode[];
};
export type NoteNode = NoteTextNode | NoteElementNode;

/** Accepted tags and the canonical tag each is stored as. */
const ALLOWED_TAGS: ReadonlyMap<string, NoteTag> = new Map([
  ["h1", "h1"],
  ["h2", "h2"],
  ["b", "b"],
  ["strong", "b"],
  ["i", "i"],
  ["em", "i"],
  ["u", "u"],
  ["br", "br"],
  ["div", "div"],
  ["p", "p"],
]);

/** Tags whose whole content is discarded (not just the tag). */
const DROP_CONTENT_TAGS = new Set(["script", "style", "template", "noscript"]);

const BLOCK_TAGS = new Set<NoteTag>(["h1", "h2", "div", "p"]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

const ENTITY_PATTERN = /&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi;

/** Turn HTML entities into the characters they stand for. Unknown ones stay. */
export function decodeNoteEntities(text: string): string {
  return text.replace(ENTITY_PATTERN, (whole, hex, dec, name) => {
    if (hex) {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    if (dec) {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    const named = NAMED_ENTITIES[String(name).toLowerCase()];
    return named ?? whole;
  });
}

/** Escape plain text so it can live inside the note HTML subset. */
function escapeText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Plain text (from the editor or legacy content) → safe HTML text. */
function sanitizeText(raw: string): string {
  return escapeText(decodeNoteEntities(raw));
}

/**
 * Reduce arbitrary pasted/edited HTML to the note tag subset.
 *
 * - allow-listed tags are emitted without attributes (and normalised: `strong`
 *   → `b`, `em` → `i`), `br` is always self-contained;
 * - any other tag is unwrapped (its text survives as text);
 * - `<script>`/`<style>`/`<template>`/`<noscript>` lose their content too;
 * - comments and doctypes are dropped;
 * - text is decoded then re-escaped so a stray `<` can never become a tag.
 */
export function sanitizeNoteHtml(raw: string): string {
  if (!raw) return "";
  let out = "";
  let index = 0;

  while (index < raw.length) {
    const nextTag = raw.indexOf("<", index);

    if (nextTag === -1) {
      out += sanitizeText(raw.slice(index));
      break;
    }
    if (nextTag > index) {
      out += sanitizeText(raw.slice(index, nextTag));
    }

    // An HTML comment can contain `>` characters, so find its real end first.
    if (raw.startsWith("<!--", nextTag)) {
      const commentEnd = raw.indexOf("-->", nextTag + 4);
      index = commentEnd === -1 ? raw.length : commentEnd + 3;
      continue;
    }

    const tagEnd = raw.indexOf(">", nextTag + 1);
    if (tagEnd === -1) {
      // A `<` that never closes is just text.
      out += sanitizeText(raw.slice(nextTag));
      break;
    }

    const inner = raw.slice(nextTag + 1, tagEnd).trim();
    index = tagEnd + 1;

    // Doctypes and processing instructions.
    if (inner.startsWith("!") || inner.startsWith("?")) {
      continue;
    }

    // Closing tag.
    if (inner.startsWith("/")) {
      const name = inner.slice(1).trim().toLowerCase();
      const canonical = ALLOWED_TAGS.get(name);
      if (canonical && canonical !== "br") out += `</${canonical}>`;
      continue;
    }

    const match = /^([a-zA-Z][a-zA-Z0-9]*)([\s\S]*)$/.exec(inner);
    if (!match) {
      out += sanitizeText(raw.slice(nextTag, tagEnd + 1));
      continue;
    }

    const name = match[1].toLowerCase();

    if (DROP_CONTENT_TAGS.has(name)) {
      const rest = raw.slice(index);
      const closeMatch = new RegExp(`</\\s*${name}\\s*>`, "i").exec(rest);
      index = closeMatch ? index + closeMatch.index + closeMatch[0].length : raw.length;
      continue;
    }

    const canonical = ALLOWED_TAGS.get(name);
    // Unknown tag: drop the tag itself, keep its text content.
    if (!canonical) continue;

    const selfClosing = canonical === "br" || /\/\s*$/.test(match[2] ?? "");
    out += selfClosing ? "<br>" : `<${canonical}>`;
  }

  return out;
}

/**
 * Parse sanitised note HTML into a tree of plain nodes.
 *
 * Tolerates malformed markup (stray closing tags, unclosed tags) so a
 * hand-edited backup can never crash a render. Newlines inside text become
 * line breaks, which keeps legacy plain-text notes readable.
 */
export function parseNoteHtml(html: string): NoteNode[] {
  type Frame = { tag: NoteTag | null; children: NoteNode[] };
  const stack: Frame[] = [{ tag: null, children: [] }];
  const tokenPattern = /<(\/?)(h1|h2|b|strong|i|em|u|br|div|p)[^>]*>|([^<]+)/gi;
  let match: RegExpExecArray | null;

  const pushText = (text: string) => {
    if (!text) return;
    const current = stack[stack.length - 1];
    const lines = text.split("\n");
    lines.forEach((line, lineIndex) => {
      if (lineIndex > 0) {
        current.children.push({ kind: "element", tag: "br", children: [] });
      }
      if (line) current.children.push({ kind: "text", text: line });
    });
  };

  while ((match = tokenPattern.exec(html))) {
    const [, closing, rawTag, text] = match;
    if (text !== undefined) {
      pushText(decodeNoteEntities(text));
      continue;
    }
    const canonical = ALLOWED_TAGS.get(rawTag.toLowerCase());
    if (!canonical) continue;
    if (canonical === "br") {
      stack[stack.length - 1].children.push({ kind: "element", tag: "br", children: [] });
      continue;
    }
    if (closing) {
      const openIndex = stack.map((frame) => frame.tag).lastIndexOf(canonical);
      if (openIndex > 0) stack.length = openIndex;
      continue;
    }
    const node: NoteElementNode = { kind: "element", tag: canonical, children: [] };
    stack[stack.length - 1].children.push(node);
    stack.push({ tag: canonical, children: node.children });
  }

  return stack[0].children;
}

/**
 * The HTML the contentEditable editor starts from.
 *
 * The editor needs line breaks represented as `<br>` (it would collapse raw
 * newlines), so plain-text notes from before rich text keep their line breaks
 * when opened for editing.
 */
export function noteEditorHtml(content: string | null | undefined): string {
  return sanitizeNoteHtml(content ?? "").replace(/\r?\n/g, "<br>");
}

/** Visible text of a note, with formatting stripped — used for search and labels. */
export function notePlainText(content: string | null | undefined): string {
  if (!content) return "";
  const nodes = parseNoteHtml(sanitizeNoteHtml(content));
  const parts: string[] = [];

  const walk = (list: NoteNode[]) => {
    for (const node of list) {
      if (node.kind === "text") {
        parts.push(node.text);
      } else if (node.tag === "br") {
        parts.push("\n");
      } else {
        walk(node.children);
        if (BLOCK_TAGS.has(node.tag)) parts.push("\n");
      }
    }
  };

  walk(nodes);
  return parts.join("").replace(/\n{3,}/g, "\n\n").trim();
}

/** True when the note has no visible text (markup alone is not content). */
export function isEmptyNoteContent(content: string | null | undefined): boolean {
  return notePlainText(content).length === 0;
}

/* -------------------------------------------------------------------------- */
/* Card preview (masonry height budget)                                        */
/* -------------------------------------------------------------------------- */

/**
 * The most text a note card shows before it is truncated with an ellipsis.
 *
 * A card's height scales with its content up to these limits — whichever is
 * reached first — so a memo with ten paragraphs cannot stretch one column of
 * the masonry board. Opening the note still shows everything.
 */
export const NOTE_CARD_PREVIEW_CHARS = 500;
export const NOTE_CARD_PREVIEW_LINES = 12;

export type NotePreviewOptions = {
  maxChars?: number;
  maxLines?: number;
};

export type NotePreviewResult = {
  nodes: NoteNode[];
  truncated: boolean;
};

function isBlockNode(tag: NoteTag): boolean {
  return tag === "h1" || tag === "h2" || tag === "div" || tag === "p";
}

function appendEllipsis(list: NoteNode[]): void {
  if (list.length === 0) {
    list.push({ kind: "text", text: "…" });
    return;
  }
  const last = list[list.length - 1];
  if (last.kind === "text") {
    last.text = `${last.text.replace(/\s+$/, "")}…`;
    return;
  }
  if (last.tag === "br") {
    list.push({ kind: "text", text: "…" });
    return;
  }
  appendEllipsis(last.children);
}

/**
 * Cut a note's parsed content down to a card-sized preview.
 *
 * Formatting is preserved for the part that is kept (an H1 stays an H1), the
 * walk stops as soon as the character or line budget runs out, and an ellipsis
 * marks that there is more to read. Pure and layout-free: the board uses this
 * so a card only ever grows up to the budget, while the edit dialog renders the
 * whole note.
 */
export function previewNoteContent(
  content: string | null | undefined,
  options: NotePreviewOptions = {},
): NotePreviewResult {
  if (!content) return { nodes: [], truncated: false };

  const maxChars = Math.max(1, options.maxChars ?? NOTE_CARD_PREVIEW_CHARS);
  const maxLines = Math.max(1, options.maxLines ?? NOTE_CARD_PREVIEW_LINES);
  const nodes = parseNoteHtml(sanitizeNoteHtml(content));

  let charsUsed = 0;
  let breaksUsed = 0;
  let hasContent = false;
  let linePending = false;
  let truncated = false;

  // A note may occupy at most `maxLines` lines, i.e. `maxLines - 1` breaks.
  const canBreak = () => breaksUsed < maxLines - 1;

  const flushPendingBreak = (): boolean => {
    if (!linePending) return true;
    linePending = false;
    if (!hasContent) return true; // no break before the first line
    if (!canBreak()) {
      truncated = true;
      return false;
    }
    breaksUsed += 1;
    return true;
  };

  const truncateList = (list: NoteNode[]): NoteNode[] => {
    const result: NoteNode[] = [];
    for (const node of list) {
      if (truncated) break;

      if (node.kind === "text") {
        if (!flushPendingBreak()) break;
        const remaining = maxChars - charsUsed;
        if (remaining <= 0) {
          truncated = true;
          break;
        }
        if (node.text.length > remaining) {
          result.push({ kind: "text", text: node.text.slice(0, remaining) });
          charsUsed += remaining;
          truncated = true;
          break;
        }
        charsUsed += node.text.length;
        result.push({ kind: "text", text: node.text });
        if (node.text.length > 0) hasContent = true;
        continue;
      }

      if (node.tag === "br") {
        if (!flushPendingBreak()) break;
        if (hasContent) {
          if (!canBreak()) {
            truncated = true;
            break;
          }
          breaksUsed += 1;
        }
        result.push({ kind: "element", tag: "br", children: [] });
        hasContent = true;
        linePending = false;
        continue;
      }

      const block = isBlockNode(node.tag);
      if (block) {
        if (hasContent) {
          // A block starts on a new line; a pending break collapses with it
          // into a single line break.
          linePending = true;
          if (!flushPendingBreak()) break;
        } else {
          linePending = false;
        }
      }

      const children = truncateList(node.children);
      result.push({ kind: "element", tag: node.tag, children });
      if (block) {
        hasContent = true;
        linePending = true; // whatever follows a block begins a new line
      }
    }
    return result;
  };

  const preview = truncateList(nodes);
  if (truncated) appendEllipsis(preview);
  return { nodes: preview, truncated };
}
