"use client";

import {
  Baseline,
  Bold,
  Eraser,
  Heading1,
  Heading2,
  Italic,
  Underline,
} from "lucide-react";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { LinkifiedText } from "@/components/linkified-text";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  notePlainText,
  parseNoteHtml,
  previewNoteContent,
  sanitizeNoteHtml,
  type NoteNode,
} from "@/lib/note-format";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Read-only rendering                                                         */
/* -------------------------------------------------------------------------- */

function renderNode(node: NoteNode, key: number): ReactNode {
  if (node.kind === "text") {
    return <LinkifiedText key={key} text={node.text} stopPropagation />;
  }

  const children = node.children.map((child, index) => renderNode(child, index));

  switch (node.tag) {
    case "h1":
      return (
        <h1 key={key} className="mt-1 text-base font-semibold first:mt-0">
          {children}
        </h1>
      );
    case "h2":
      return (
        <h2 key={key} className="mt-1 text-sm font-semibold first:mt-0">
          {children}
        </h2>
      );
    case "b":
      return (
        <strong key={key} className="font-semibold">
          {children}
        </strong>
      );
    case "i":
      return <em key={key}>{children}</em>;
    case "u":
      return (
        <u key={key} className="underline underline-offset-2">
          {children}
        </u>
      );
    case "br":
      return <br key={key} />;
    case "div":
    case "p":
      return (
        <div key={key} className="min-h-[1em]">
          {children}
        </div>
      );
    default:
      return <Fragment key={key}>{children}</Fragment>;
  }
}

/**
 * Render a note's stored rich text.
 *
 * The content is sanitised and parsed into plain nodes first, so nothing is
 * ever injected as raw HTML — only the allow-listed tags become elements and
 * everything else is rendered as text.
 */
export function NoteContent({
  content,
  className,
  maxChars,
  maxLines,
}: {
  content: string;
  className?: string;
  /** Card preview budget: content beyond this many characters is cut off. */
  maxChars?: number;
  /** Card preview budget: content beyond this many lines/blocks is cut off. */
  maxLines?: number;
}) {
  const nodes = useMemo(() => {
    if (maxChars !== undefined || maxLines !== undefined) {
      return previewNoteContent(content, { maxChars, maxLines }).nodes;
    }
    return parseNoteHtml(sanitizeNoteHtml(content));
  }, [content, maxChars, maxLines]);
  return (
    <div className={cn("break-words", className)}>
      {nodes.map((node, index) => renderNode(node, index))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Editor                                                                      */
/* -------------------------------------------------------------------------- */

type FormatKind = "h1" | "h2" | "bold" | "italic" | "underline" | "clear";

function placeCaretAtEnd(element: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/**
 * The rich-text field used by the composer and the note dialog.
 *
 * It is a contentEditable surface over the small note HTML subset. The
 * formatting menu ("A") applies headings, bold, italic, underline or clears
 * formatting on the selected text (or the current line when nothing is
 * selected). Pasted/dropped content is inserted as plain text, and the server
 * sanitises everything again on save — the client is convenience, not trust.
 *
 * The editor owns its DOM while typing; the parent remounts it with `key` when
 * it wants to load different content (that is why `initialHtml` is read once).
 */
export function RichTextEditor({
  initialHtml,
  onChange,
  ariaLabel,
  placeholder,
  autoFocus = false,
  minHeightClass = "min-h-24",
  footerStart,
  footerEnd,
  className,
}: {
  initialHtml: string;
  onChange: (html: string) => void;
  ariaLabel: string;
  placeholder: string;
  autoFocus?: boolean;
  minHeightClass?: string;
  /** Rendered next to the formatting button (colour picker, etc.). */
  footerStart?: ReactNode;
  /** Rendered at the far right of the toolbar row (pin, save buttons…). */
  footerEnd?: ReactNode;
  className?: string;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const initialRef = useRef(initialHtml);
  const savedRangeRef = useRef<Range | null>(null);
  const [empty, setEmpty] = useState(() => notePlainText(initialHtml).length === 0);
  const [hasSelection, setHasSelection] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const sync = useCallback(() => {
    const element = editorRef.current;
    if (!element) return;
    setEmpty(notePlainText(element.innerHTML).length === 0);
    onChange(element.innerHTML);
  }, [onChange]);

  // Load content once on mount. The parent uses `key` to remount with new text.
  useEffect(() => {
    const element = editorRef.current;
    if (!element) return;
    element.innerHTML = initialRef.current;
    setEmpty(notePlainText(initialRef.current).length === 0);
    if (autoFocus) {
      element.focus();
      placeCaretAtEnd(element);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Remember the last selection that lived inside the editor. Opening the
  // formatting menu steals focus, so the range has to be restored before a
  // command can run.
  useEffect(() => {
    function onSelectionChange() {
      const element = editorRef.current;
      const selection = window.getSelection();
      if (!element || !selection || selection.rangeCount === 0) {
        setHasSelection(false);
        return;
      }
      const range = selection.getRangeAt(0);
      if (!element.contains(range.commonAncestorContainer)) {
        setHasSelection(false);
        return;
      }
      savedRangeRef.current = range.cloneRange();
      setHasSelection(!selection.isCollapsed);
    }

    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, []);

  const restoreSelection = useCallback(() => {
    const element = editorRef.current;
    if (!element) return;
    element.focus();
    const saved = savedRangeRef.current;
    const selection = window.getSelection();
    if (!saved || !selection) return;
    if (!element.contains(saved.commonAncestorContainer)) return;
    selection.removeAllRanges();
    selection.addRange(saved);
  }, []);

  function currentBlockTag(): string {
    const selection = window.getSelection();
    const node =
      selection && selection.rangeCount > 0
        ? selection.getRangeAt(0).startContainer
        : null;
    const element = node
      ? node.nodeType === Node.ELEMENT_NODE
        ? (node as Element)
        : node.parentElement
      : null;
    return element?.closest("h1, h2")?.tagName.toLowerCase() ?? "";
  }

  function applyFormat(kind: FormatKind) {
    restoreSelection();
    const element = editorRef.current;
    if (!element) return;

    // Keep emitted markup as plain tags (`<b>`, `<h1>`, …) rather than inline
    // styles, so it stays inside the note HTML subset.
    document.execCommand("styleWithCSS", false, "false");

    if (kind === "bold") {
      document.execCommand("bold");
    } else if (kind === "italic") {
      document.execCommand("italic");
    } else if (kind === "underline") {
      document.execCommand("underline");
    } else if (kind === "h1" || kind === "h2") {
      // Pressing the active heading again turns the block back into a paragraph.
      const active = currentBlockTag() === kind;
      document.execCommand("formatBlock", false, active ? "div" : kind);
    } else {
      document.execCommand("removeFormat");
      document.execCommand("formatBlock", false, "div");
    }

    const selection = window.getSelection();
    if (
      selection &&
      selection.rangeCount > 0 &&
      element.contains(selection.getRangeAt(0).commonAncestorContainer)
    ) {
      savedRangeRef.current = selection.getRangeAt(0).cloneRange();
    }
    sync();
  }

  function insertPlainText(text: string) {
    const lines = text.split(/\r?\n/);
    lines.forEach((line, index) => {
      if (index > 0) document.execCommand("insertParagraph");
      if (line) document.execCommand("insertText", false, line);
    });
    sync();
  }

  function handlePaste(event: React.ClipboardEvent<HTMLDivElement>) {
    // Paste as plain text: pasted HTML would carry styles the note cannot hold.
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    if (text) insertPlainText(text);
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const text = event.dataTransfer.getData("text/plain");
    if (text) {
      restoreSelection();
      insertPlainText(text);
    }
  }

  return (
    <div className={cn("flex flex-col", className)}>
      <div className="relative">
        {empty ? (
          <p
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 text-sm text-muted-foreground"
          >
            {placeholder}
          </p>
        ) : null}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          onInput={sync}
          onPaste={handlePaste}
          onDrop={handleDrop}
          className={cn(
            "whitespace-pre-wrap break-words text-sm outline-none",
            "[&_b]:font-semibold [&_strong]:font-semibold",
            "[&_i]:italic [&_em]:italic [&_u]:underline [&_u]:underline-offset-2",
            "[&_h1]:m-0 [&_h1]:text-base [&_h1]:font-semibold",
            "[&_h2]:m-0 [&_h2]:text-sm [&_h2]:font-semibold",
            "[&_p]:m-0 [&_div]:min-h-[1em]",
            minHeightClass,
          )}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Format text"
                aria-pressed={menuOpen || hasSelection}
                title="Format text — headings, bold, italic, underline"
                className={cn("h-7 w-7 p-0", hasSelection && "bg-accent text-foreground")}
              >
                <Baseline className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="w-52"
              onCloseAutoFocus={(event) => {
                // Keep the caret in the note instead of bouncing to the button.
                event.preventDefault();
                restoreSelection();
              }}
            >
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                Format text
              </DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => applyFormat("h1")}>
                <Heading1 className="mr-2 h-4 w-4" />
                Heading 1
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => applyFormat("h2")}>
                <Heading2 className="mr-2 h-4 w-4" />
                Heading 2
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => applyFormat("bold")}>
                <Bold className="mr-2 h-4 w-4" />
                Bold
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => applyFormat("italic")}>
                <Italic className="mr-2 h-4 w-4" />
                Italic
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => applyFormat("underline")}>
                <Underline className="mr-2 h-4 w-4" />
                Underline
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => applyFormat("clear")}>
                <Eraser className="mr-2 h-4 w-4" />
                Clear formatting
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {footerStart}
        </div>
        {footerEnd ? <div className="flex items-center gap-1.5">{footerEnd}</div> : null}
      </div>
    </div>
  );
}
