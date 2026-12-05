import { describe, expect, it } from "vitest";
import { sortFocus, type FocusItem } from "@/lib/server/dashboard";

const item = (key: string, severity: FocusItem["severity"], due: string | null): FocusItem => ({ key, area: "Test", title: key, detail: "", href: "/", due, severity });

describe("sortFocus", () => {
  it("puts overdue first, then due soon, then to-dos, earliest date first", () => {
    const sorted = sortFocus([
      item("todo-undated", "action", null),
      item("due-later", "due", "2026-12-10"),
      item("overdue-recent", "overdue", "2026-12-01"),
      item("todo-dated", "action", "2026-12-20"),
      item("overdue-old", "overdue", "2026-11-01"),
      item("due-sooner", "due", "2026-12-07"),
    ]);
    expect(sorted.map((i) => i.key)).toEqual(["overdue-old", "overdue-recent", "due-sooner", "due-later", "todo-dated", "todo-undated"]);
  });
});
