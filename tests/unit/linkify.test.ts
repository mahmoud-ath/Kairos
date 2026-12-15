import { describe, expect, it } from "vitest";

import { isValidLinkUrl, parseLinks, type LinkSegment } from "@/lib/linkify";

function linksIn(text: string) {
  return parseLinks(text).filter(
    (segment): segment is Extract<LinkSegment, { kind: "link" }> => segment.kind === "link",
  );
}

function joinSegments(segments: LinkSegment[]): string {
  return segments.map((segment) => segment.text).join("");
}

describe("link detection", () => {
  it("leaves text without links alone", () => {
    expect(parseLinks("Just a normal note")).toEqual([
      { kind: "text", text: "Just a normal note" },
    ]);
    expect(parseLinks("")).toEqual([]);
  });

  it("detects an https URL in the middle of a sentence", () => {
    const segments = parseLinks("Read https://example.com/docs for details");
    expect(segments).toEqual([
      { kind: "text", text: "Read " },
      {
        kind: "link",
        text: "https://example.com/docs",
        href: "https://example.com/docs",
      },
      { kind: "text", text: " for details" },
    ]);
  });

  it("detects http URLs and uppercase schemes", () => {
    expect(linksIn("http://localhost:3000/today")).toEqual([
      { kind: "link", text: "http://localhost:3000/today", href: "http://localhost:3000/today" },
    ]);
    expect(linksIn("HTTPS://Example.com/Path")).toEqual([
      { kind: "link", text: "HTTPS://Example.com/Path", href: "HTTPS://Example.com/Path" },
    ]);
  });

  it("detects www. addresses and upgrades them to https", () => {
    expect(linksIn("visit www.example.com today")).toEqual([
      { kind: "link", text: "www.example.com", href: "https://www.example.com" },
    ]);
  });

  it("detects several links in one description", () => {
    const links = linksIn("a https://one.example/x b www.two.example c http://three.example/y");
    expect(links.map((link) => link.href)).toEqual([
      "https://one.example/x",
      "https://www.two.example",
      "http://three.example/y",
    ]);
  });

  it("keeps trailing sentence punctuation outside the link", () => {
    const segments = parseLinks("See https://example.com/page.");
    expect(linksIn("See https://example.com/page.")).toEqual([
      { kind: "link", text: "https://example.com/page", href: "https://example.com/page" },
    ]);
    expect(segments[segments.length - 1]).toEqual({ kind: "text", text: "." });
  });

  it("drops an unmatched closing bracket but keeps balanced parentheses", () => {
    expect(linksIn("(see https://example.com/a)").map((link) => link.href)).toEqual([
      "https://example.com/a",
    ]);
    expect(linksIn("https://en.wikipedia.org/wiki/Foo_(bar)").map((link) => link.href)).toEqual([
      "https://en.wikipedia.org/wiki/Foo_(bar)",
    ]);
  });

  it("does not link things that are not URLs", () => {
    expect(linksIn("http://")).toHaveLength(0);
    expect(linksIn("https://example")).toHaveLength(0); // no dot in the host
    expect(linksIn("javascript:alert(1)")).toHaveLength(0);
    expect(linksIn("ftp://example.com")).toHaveLength(0);
    expect(linksIn("mail.example.com")).toHaveLength(0);
    expect(linksIn("xwww.example.com")).toHaveLength(0);
  });

  it("does not link a URL cut off by the note preview ellipsis", () => {
    expect(linksIn("https://example.com/very/long…")).toHaveLength(0);
  });

  it("preserves the original text exactly when segments are joined", () => {
    const samples = [
      "See https://example.com/page.",
      "First (https://example.com/a) and www.example.com, ok!",
      "line one\nhttps://example.com/x\ntwo",
      "https://en.wikipedia.org/wiki/Foo_(bar)?q=(1)#top",
      "not a link: http:// or javascript:alert(1)",
    ];
    for (const sample of samples) {
      expect(joinSegments(parseLinks(sample))).toBe(sample);
    }
  });
});

describe("link URL validation", () => {
  it("accepts http(s) URLs with a plausible host", () => {
    expect(isValidLinkUrl("https://example.com")).toBe(true);
    expect(isValidLinkUrl("http://localhost:3000/path?q=1#hash")).toBe(true);
    expect(isValidLinkUrl("http://192.168.1.10:8080")).toBe(true);
    expect(isValidLinkUrl("https://sub.example.co.uk/a")).toBe(true);
  });

  it("rejects other schemes and malformed hosts", () => {
    expect(isValidLinkUrl("javascript:alert(1)")).toBe(false);
    expect(isValidLinkUrl("ftp://example.com")).toBe(false);
    expect(isValidLinkUrl("https://")).toBe(false);
    expect(isValidLinkUrl("https://example")).toBe(false);
    expect(isValidLinkUrl("https://exa mple.com")).toBe(false);
    expect(isValidLinkUrl("https://[::1]/")).toBe(false);
  });
});
