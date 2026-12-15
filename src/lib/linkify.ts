/**
 * Link detection for plain text (task/habit descriptions and note text).
 *
 * Pure and DOM-free: turns a string into text and link segments so the UI can
 * render anchors without injecting HTML. Only `http://`, `https://` and `www.`
 * URLs are detected, and only http(s) links are ever produced — a
 * `javascript:` string is just text. Trailing sentence punctuation and
 * unbalanced closing brackets stay outside the link, and a link cut off by the
 * note card's preview budget (ending in `…`) is deliberately not linked.
 */

export type LinkSegment =
  | { kind: "text"; text: string }
  | { kind: "link"; text: string; href: string };

const CANDIDATE_SOURCE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const TRAILING_PUNCTUATION = /[.,!?;:]+$/;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const HOSTNAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

/** True when the value is an http(s) URL with a plausible host. */
export function isValidLinkUrl(url: string): boolean {
  const match = /^(https?):\/\/([^/?#\s]+)([/?#]\S*)?$/i.exec(url);
  if (!match) return false;
  const hostPort = match[2];
  if (hostPort.startsWith("[")) return false; // IPv6 literals are not special-cased
  const host = hostPort.replace(/:\d+$/, "");
  if (host.toLowerCase() === "localhost") return true;
  if (IPV4.test(host)) return true;
  return HOSTNAME.test(host);
}

/** Strip sentence punctuation and unmatched closing brackets from a candidate. */
function trimTrailingPunctuation(candidate: string): { url: string; trailing: string } {
  let url = candidate;
  let trailing = "";
  let changed = true;

  while (changed && url.length > 0) {
    changed = false;

    const punctuation = TRAILING_PUNCTUATION.exec(url);
    if (punctuation) {
      trailing = punctuation[0] + trailing;
      url = url.slice(0, -punctuation[0].length);
      changed = true;
      continue;
    }

    const last = url[url.length - 1];
    if (last === ")" || last === "]" || last === "}") {
      const open = last === ")" ? "(" : last === "]" ? "[" : "{";
      const opens = url.split(open).length - 1;
      const closes = url.split(last).length - 1;
      if (closes > opens) {
        trailing = last + trailing;
        url = url.slice(0, -1);
        changed = true;
      }
    }
  }

  return { url, trailing };
}

/** Split text into plain-text and link segments. */
export function parseLinks(text: string): LinkSegment[] {
  if (!text) return [];

  const segments: LinkSegment[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const last = segments[segments.length - 1];
    if (last?.kind === "text") last.text += value;
    else segments.push({ kind: "text", text: value });
  };

  let cursor = 0;
  const pattern = new RegExp(CANDIDATE_SOURCE.source, CANDIDATE_SOURCE.flags);
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text))) {
    const raw = match[0];
    const start = match.index;

    // A URL clipped by the card preview budget ends with an ellipsis; linking a
    // broken address would be worse than leaving it as text.
    if (raw.includes("…")) continue;

    const { url, trailing } = trimTrailingPunctuation(raw);
    if (!url) continue;

    const href = /^www\./i.test(url) ? `https://${url}` : url;
    if (!isValidLinkUrl(href)) continue;

    if (start > cursor) pushText(text.slice(cursor, start));
    segments.push({ kind: "link", text: url, href });
    cursor = start + raw.length;
    if (trailing) pushText(trailing);
  }

  if (cursor < text.length) pushText(text.slice(cursor));
  return segments.length > 0 ? segments : [{ kind: "text", text }];
}
