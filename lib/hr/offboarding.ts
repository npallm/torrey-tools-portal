import { addDays } from "./dates";

export type SeparationType = "voluntary_with_notice" | "voluntary_without_notice" | "involuntary";

export const SEPARATION_TYPES: { value: SeparationType; label: string }[] = [
  { value: "voluntary_with_notice", label: "Resignation with 72+ hours' notice" },
  { value: "voluntary_without_notice", label: "Resignation without notice" },
  { value: "involuntary", label: "Involuntary termination or layoff" },
];

export type FinalPayRule = { dueDate: string | null; rule: string; source: string | null };

/** Final paycheck deadline. California is encoded; other states fall back to a review prompt. */
export function finalPayDeadline(state: string | null, type: SeparationType, lastDay: string): FinalPayRule {
  if (state === "CA") {
    if (type === "involuntary") {
      return {
        dueDate: lastDay,
        rule: "All wages, including accrued vacation/PTO, are due immediately at termination.",
        source: "Cal. Lab. Code 201, 227.3",
      };
    }
    if (type === "voluntary_with_notice") {
      return {
        dueDate: lastDay,
        rule: "All wages, including accrued vacation/PTO, are due on the last day of work.",
        source: "Cal. Lab. Code 202, 227.3",
      };
    }
    return {
      dueDate: addDays(lastDay, 3),
      rule: "All wages, including accrued vacation/PTO, are due within 72 hours of the resignation.",
      source: "Cal. Lab. Code 202, 227.3",
    };
  }
  return {
    dueDate: null,
    rule: "Federal law only requires payment by the next regular payday; many states set shorter deadlines — confirm the work-state rule.",
    source: null,
  };
}
