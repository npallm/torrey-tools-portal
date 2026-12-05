import { addMonths } from "./dates";

export type LeaveEligibilityInput = {
  asOf: string;
  employerEmployees: number;
  /** First day of the current employment stint (or continuous service date). */
  serviceStart: string;
  /** Hours worked in the 12 months before leave starts; null when payroll hours are missing. */
  hoursLast12Months: number | null;
  /** Estimated hours used when payroll hours are missing (scheduled hours × 52). */
  scheduledAnnualHours: number;
  workState: string | null;
};

export type LeaveEligibility = {
  law: "FMLA" | "CFRA";
  status: "eligible" | "not_eligible" | "review";
  reasons: string[];
};

function evaluate(
  law: "FMLA" | "CFRA",
  input: LeaveEligibilityInput,
  employerThreshold: number,
  extra: string[] = [],
): LeaveEligibility {
  const reasons: string[] = [];
  let status: LeaveEligibility["status"] = "eligible";
  if (input.employerEmployees < employerThreshold) {
    return { law, status: "not_eligible", reasons: [`Employer has fewer than ${employerThreshold} employees.`] };
  }
  if (addMonths(input.serviceStart, 12) > input.asOf) {
    status = "not_eligible";
    reasons.push("Less than 12 months of service.");
  }
  const hours = input.hoursLast12Months ?? input.scheduledAnnualHours;
  if (hours < 1250 && input.hoursLast12Months !== null) {
    status = "not_eligible";
    reasons.push(`${Math.round(hours).toLocaleString()} hours in the last 12 months (needs 1,250).`);
  } else if (input.hoursLast12Months === null && status === "eligible") {
    status = "review";
    reasons.push("Hours estimated from schedule; confirm with payroll.");
  }
  if (status === "eligible") reasons.push("Meets service and hours tests.");
  if (status !== "not_eligible") reasons.push(...extra);
  return { law, status, reasons };
}

export function leaveEligibility(input: LeaveEligibilityInput): LeaveEligibility[] {
  const results = [
    evaluate("FMLA", input, 50, ["Confirm 50 employees within 75 miles of the worksite."]),
  ];
  if (input.workState === "CA") results.push(evaluate("CFRA", input, 5));
  if (input.workState === null) {
    const cfra = evaluate("CFRA", input, 5);
    if (cfra.status !== "not_eligible") results.push({ ...cfra, status: "review", reasons: ["Work state is missing; CFRA applies if they work in California.", ...cfra.reasons] });
  }
  return results;
}
