"use client";

import { Fragment } from "react";

import { parseLinks } from "@/lib/linkify";

const LINK_CLASS =
  "font-medium text-primary underline underline-offset-2 transition-opacity hover:opacity-80";

/**
 * Plain text with any URLs automatically turned into clickable links.
 *
 * Used wherever a description is shown read-only: task rows, the Magic Task
 * card, habit cards and note cards. `stopPropagation` keeps a link click from
 * also opening the clickable row/card it sits on.
 */
export function LinkifiedText({
  text,
  className,
  stopPropagation = false,
}: {
  text: string;
  className?: string;
  stopPropagation?: boolean;
}) {
  const segments = parseLinks(text);

  return (
    <span className={className}>
      {segments.map((segment, index) =>
        segment.kind === "text" ? (
          <Fragment key={index}>{segment.text}</Fragment>
        ) : (
          <a
            key={index}
            href={segment.href}
            target="_blank"
            rel="noopener noreferrer"
            className={LINK_CLASS}
            onClick={stopPropagation ? (event) => event.stopPropagation() : undefined}
            onKeyDown={stopPropagation ? (event) => event.stopPropagation() : undefined}
          >
            {segment.text}
          </a>
        ),
      )}
    </span>
  );
}
