import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SettingsTabs, type SettingsTab } from "@/components/settings/settings-tabs";

/**
 * Settings is a set of tabs, not one long page: only the open section is
 * rendered, so nothing relies on scrolling to be found. These tests render the
 * component (server-side) to pin that contract and the tablist semantics.
 */

const tabs: SettingsTab[] = [
  { id: "profile", label: "Profile", content: createElement("p", null, "PROFILE-CONTENT") },
  {
    id: "appearance",
    label: "Appearance",
    content: createElement("p", null, "APPEARANCE-CONTENT"),
  },
  {
    id: "layout",
    label: "Layout & navigation",
    content: createElement("p", null, "LAYOUT-CONTENT"),
  },
  { id: "danger", label: "Danger zone", content: createElement("p", null, "DANGER-CONTENT") },
];

const render = (initial: string, list: readonly SettingsTab[] = tabs) =>
  renderToStaticMarkup(createElement(SettingsTabs, { tabs: list, initial }));

describe("SettingsTabs", () => {
  it("renders only the open section", () => {
    const html = render("layout");
    expect(html).toContain("LAYOUT-CONTENT");
    expect(html).not.toContain("PROFILE-CONTENT");
    expect(html).not.toContain("APPEARANCE-CONTENT");
    expect(html).not.toContain("DANGER-CONTENT");
  });

  it("renders every section that is chosen", () => {
    for (const tab of tabs) {
      const html = render(tab.id);
      expect(html).toContain(`${tab.id.toUpperCase()}-CONTENT`);
    }
  });

  it("falls back to the first section when the requested one is unknown", () => {
    const html = render("no-such-section");
    expect(html).toContain("PROFILE-CONTENT");
    expect(html).not.toContain("LAYOUT-CONTENT");
  });

  it("offers the tabs twice — rail on wide screens, pills on narrow ones", () => {
    const html = render("profile");
    // One tablist per layout, each listing every section once.
    expect(html.match(/role="tablist"/g)).toHaveLength(2);
    expect(html.match(/role="tab"/g)).toHaveLength(tabs.length * 2);
  });

  it("marks exactly the open tab as selected in both tablists", () => {
    const html = render("appearance");
    expect(html.match(/aria-selected="true"/g)).toHaveLength(2);
    expect(html.match(/aria-selected="false"/g)).toHaveLength((tabs.length - 1) * 2);
    // Two selected tabs, both the Appearance one.
    const selected = [...html.matchAll(/aria-selected="true"[^>]*>([^<]*)</g)].map(
      (match) => match[1],
    );
    expect(selected).toEqual(["Appearance", "Appearance"]);
  });

  it("wraps the open section in a single labelled tab panel", () => {
    const html = render("danger");
    expect(html.match(/role="tabpanel"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Danger zone"');
  });

  it("renders nothing when there are no sections", () => {
    expect(render("profile", [])).toBe("");
  });
});
