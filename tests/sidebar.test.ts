import { describe, expect, it } from "vitest";
import { activeHref, navGroups } from "@/components/Sidebar";

describe("sidebar navigation", () => {
  it("has exactly the four HR categories with no duplicate links", () => {
    expect(navGroups.map((g) => g.title)).toEqual(["Talent Acquisition", "Talent Management", "Total Rewards", "People Operations"]);
    const hrefs = navGroups.flatMap((g) => g.items.map((i) => i.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toEqual(expect.arrayContaining(["/analytics", "/surveys", "/help-desk", "/pto", "/onboarding", "/compliance"]));
  });

  it("highlights the most specific matching link", () => {
    const hrefs = ["/", "/reviews", "/reviews/mine", "/surveys"];
    expect(activeHref("/", hrefs)).toBe("/");
    expect(activeHref("/reviews/mine", hrefs)).toBe("/reviews/mine");
    expect(activeHref("/reviews/abc", hrefs)).toBe("/reviews");
    expect(activeHref("/surveys/new", hrefs)).toBe("/surveys");
    expect(activeHref("/unknown", hrefs)).toBeNull();
  });
});
