import { addMonths, nextBusinessDay, nthWeekdayOfMonth } from "./dates";

/**
 * Headcount-triggered employer obligations and the annual filing calendar.
 * Thresholds are the statutory employee counts; they are screening rules, not legal advice —
 * the consultant confirms coverage (e.g. 20-workweek tests, single-employer integration).
 */
export type OrgProfile = {
  asOf: string;
  /** W-2 employees in all states (contractors excluded). */
  employees: number;
  /** Employees scheduled 30+ hours a week (ACA full-time). */
  fullTimeEmployees: number;
  /** Monthly hours of employees scheduled under 30 hours a week. */
  partTimeMonthlyHours: number;
  employeesByState: Record<string, number>;
  unknownStateEmployees: number;
};

export type Applicability = "applies" | "not_applicable" | "review";

export type Obligation = {
  code: string;
  jurisdiction: "Federal" | "California";
  law: string;
  threshold: string;
  applicability: Applicability;
  requirement: string;
  source: string;
};

export function acaFullTimeEquivalents(profile: OrgProfile): number {
  return profile.fullTimeEmployees + Math.floor(profile.partTimeMonthlyHours / 120);
}

function rule(
  met: boolean,
  nearThreshold = false,
): Applicability {
  if (met) return "applies";
  return nearThreshold ? "review" : "not_applicable";
}

export function evaluateObligations(profile: OrgProfile): Obligation[] {
  const n = profile.employees;
  const ca = profile.employeesByState.CA ?? 0;
  const hasCa = ca > 0;
  const unknown = profile.unknownStateEmployees > 0;
  const caRule = (threshold: number) =>
    hasCa ? rule(n >= threshold, n >= threshold * 0.9) : unknown && n >= threshold ? "review" : "not_applicable";
  const aleFte = acaFullTimeEquivalents(profile);
  const obligations: Obligation[] = [
    {
      code: "i9",
      jurisdiction: "Federal",
      law: "Form I-9 employment eligibility verification",
      threshold: "All employers",
      applicability: rule(n >= 1),
      requirement: "Section 1 by day one, Section 2 within 3 business days of start; retain 3 years after hire or 1 year after separation, whichever is later.",
      source: "8 CFR 274a.2",
    },
    {
      code: "new_hire_reporting",
      jurisdiction: "Federal",
      law: "New-hire reporting",
      threshold: "All employers",
      applicability: rule(n >= 1),
      requirement: "Report each new hire to the state directory within 20 days (California: DE 34 to EDD).",
      source: "42 U.S.C. 653a",
    },
    {
      code: "osha_300",
      jurisdiction: "Federal",
      law: "OSHA injury and illness recordkeeping (Forms 300, 300A, 301)",
      threshold: "11+ employees, unless in a partially exempt industry",
      applicability: rule(n >= 11, n >= 9),
      requirement: "Keep the 300 log; post the 300A summary Feb 1 – Apr 30. Establishments of 20–249 in designated industries, and 250+, also submit electronically by Mar 2.",
      source: "29 CFR 1904",
    },
    {
      code: "title_vii",
      jurisdiction: "Federal",
      law: "Title VII, ADA and GINA",
      threshold: "15+ employees",
      applicability: rule(n >= 15, n >= 13),
      requirement: "Anti-discrimination and reasonable-accommodation obligations; EEOC charge-response process.",
      source: "42 U.S.C. 2000e(b); 42 U.S.C. 12111(5)",
    },
    {
      code: "adea",
      jurisdiction: "Federal",
      law: "Age Discrimination in Employment Act",
      threshold: "20+ employees",
      applicability: rule(n >= 20, n >= 18),
      requirement: "Age-discrimination protections for workers 40+; OWBPA waiver rules for separation agreements (21/45-day review, 7-day revocation).",
      source: "29 U.S.C. 630(b)",
    },
    {
      code: "cobra",
      jurisdiction: "Federal",
      law: "COBRA continuation coverage",
      threshold: "20+ employees on more than 50% of business days last year",
      applicability: rule(n >= 20, n >= 18),
      requirement: "Election notice within 44 days of a qualifying event when the employer administers the plan. Smaller California employers: Cal-COBRA through the insurer.",
      source: "29 U.S.C. 1161",
    },
    {
      code: "fmla",
      jurisdiction: "Federal",
      law: "Family and Medical Leave Act",
      threshold: "50+ employees for 20+ workweeks",
      applicability: rule(n >= 50, n >= 45),
      requirement: "Up to 12 weeks job-protected leave for eligible employees (12 months, 1,250 hours, 50 employees within 75 miles); post the WHD notice and issue eligibility notices within 5 business days.",
      source: "29 CFR 825.104, 825.110, 825.300",
    },
    {
      code: "aca_ale",
      jurisdiction: "Federal",
      law: "ACA employer shared responsibility (applicable large employer)",
      threshold: "50+ full-time employees plus FTEs",
      applicability: rule(aleFte >= 50, aleFte >= 45),
      requirement: `Offer affordable minimum-value coverage to full-time employees; file Forms 1094-C/1095-C. Current count: ${aleFte} full-time + FTE.`,
      source: "26 U.S.C. 4980H; 26 CFR 54.4980H-2",
    },
    {
      code: "eeo1",
      jurisdiction: "Federal",
      law: "EEO-1 Component 1 report",
      threshold: "100+ employees (50+ for qualifying federal contractors)",
      applicability: rule(n >= 100, n >= 50),
      requirement: "Annual workforce demographic report to the EEOC; collect voluntary self-identification at hire.",
      source: "29 CFR 1602.7",
    },
    {
      code: "warn",
      jurisdiction: "Federal",
      law: "WARN Act",
      threshold: "100+ full-time employees",
      applicability: rule(profile.fullTimeEmployees >= 100, profile.fullTimeEmployees >= 90),
      requirement: "60 days' notice before a plant closing or mass layoff.",
      source: "29 U.S.C. 2101",
    },
    {
      code: "ca_sick_leave",
      jurisdiction: "California",
      law: "Healthy Workplaces, Healthy Families Act (paid sick leave)",
      threshold: "All employers with California employees",
      applicability: hasCa ? "applies" : unknown ? "review" : "not_applicable",
      requirement: "At least 40 hours / 5 days of paid sick leave per year; show the balance on the itemized wage statement.",
      source: "Cal. Lab. Code 245–249",
    },
    {
      code: "ca_harassment_training",
      jurisdiction: "California",
      law: "Sexual harassment prevention training (SB 1343)",
      threshold: "5+ employees",
      applicability: caRule(5),
      requirement: "2 hours for supervisors and 1 hour for non-supervisors within 6 months of hire or promotion, then every 2 years. Track completions below.",
      source: "Cal. Gov. Code 12950.1",
    },
    {
      code: "cfra",
      jurisdiction: "California",
      law: "California Family Rights Act and Pregnancy Disability Leave",
      threshold: "5+ employees",
      applicability: caRule(5),
      requirement: "Up to 12 weeks CFRA leave (12 months, 1,250 hours) and up to 4 months PDL; no 75-mile worksite test.",
      source: "Cal. Gov. Code 12945, 12945.2",
    },
    {
      code: "ca_pay_scale",
      jurisdiction: "California",
      law: "Pay scale disclosure in job postings",
      threshold: "15+ employees",
      applicability: caRule(15),
      requirement: "Include the pay scale in every job posting and keep job title and wage-rate history for each employee.",
      source: "Cal. Lab. Code 432.3",
    },
    {
      code: "ca_pay_data",
      jurisdiction: "California",
      law: "California pay data report",
      threshold: "100+ employees (or 100+ labor-contractor workers)",
      applicability: caRule(100),
      requirement: "Annual pay data report to the Civil Rights Department, due the second Wednesday of May.",
      source: "Cal. Gov. Code 12999",
    },
    {
      code: "cal_warn",
      jurisdiction: "California",
      law: "Cal-WARN",
      threshold: "75+ employees at a covered establishment",
      applicability: hasCa ? rule(ca >= 75, ca >= 65) : "not_applicable",
      requirement: "60 days' notice before a mass layoff, relocation or termination affecting 50+ employees.",
      source: "Cal. Lab. Code 1400–1408",
    },
  ];
  return obligations;
}

export type CalendarItem = {
  code: string;
  title: string;
  dueDate: string;
  detail: string;
  /** True when the agency sets the date each year and the portal shows a typical date. */
  estimated: boolean;
};

type CalendarRule = {
  code: string;
  title: string;
  detail: string;
  requires: string[];
  estimated?: boolean;
  date: (year: number) => string;
};

const CALENDAR_RULES: CalendarRule[] = [
  {
    code: "annual_postings",
    title: "Refresh required federal and state workplace postings",
    detail: "New-year poster updates (minimum wage, paid sick leave, etc.) and handbook review.",
    requires: ["i9"],
    date: (year) => `${year}-01-01`,
  },
  {
    code: "ca_exempt_salary",
    title: "Confirm exempt salaries meet the new California minimum",
    detail: "The California exempt salary floor (2× state minimum wage) resets every January 1.",
    requires: ["ca_sick_leave"],
    date: (year) => `${year}-01-01`,
  },
  {
    code: "w2_1099",
    title: "Forms W-2 and 1099-NEC due to workers and the IRS/SSA",
    detail: "Usually filed by the payroll provider — confirm it happened.",
    requires: ["i9"],
    date: (year) => nextBusinessDay(`${year}-01-31`),
  },
  {
    code: "osha_300a_post",
    title: "Post OSHA Form 300A summary (through April 30)",
    detail: "Certified by a company executive; post where notices are customarily posted.",
    requires: ["osha_300"],
    date: (year) => `${year}-02-01`,
  },
  {
    code: "osha_ita",
    title: "OSHA electronic injury data submission (if required)",
    detail: "Required for establishments of 20–249 in designated industries, and 250+.",
    requires: ["osha_300"],
    date: (year) => nextBusinessDay(`${year}-03-02`),
  },
  {
    code: "aca_1095c_furnish",
    title: "Furnish Form 1095-C to full-time employees",
    detail: "Or post the alternative-furnishing notice and furnish on request.",
    requires: ["aca_ale"],
    date: (year) => nextBusinessDay(`${year}-03-02`),
  },
  {
    code: "aca_1094c_file",
    title: "E-file Forms 1094-C/1095-C with the IRS",
    detail: "Electronic filing deadline.",
    requires: ["aca_ale"],
    date: (year) => nextBusinessDay(`${year}-03-31`),
  },
  {
    code: "ca_pay_data",
    title: "California pay data report due to the Civil Rights Department",
    detail: "Second Wednesday of May.",
    requires: ["ca_pay_data"],
    date: (year) => nthWeekdayOfMonth(year, 5, 3, 2),
  },
  {
    code: "eeo1",
    title: "EEO-1 Component 1 report",
    detail: "The EEOC announces the collection window each spring; confirm the exact deadline.",
    requires: ["eeo1"],
    estimated: true,
    date: (year) => `${year}-06-01`,
  },
  {
    code: "open_enrollment_notices",
    title: "Plan year-end notices and compensation planning",
    detail: "Confirm annual notices with the broker and set merit/market budgets for January.",
    requires: ["cobra"],
    date: (year) => `${year}-10-15`,
  },
];

export function complianceCalendar(
  obligations: Obligation[],
  from: string,
  months = 12,
): CalendarItem[] {
  const applicable = new Set(
    obligations.filter((item) => item.applicability !== "not_applicable").map((item) => item.code),
  );
  const until = addMonths(from, months);
  const startYear = Number(from.slice(0, 4));
  const items: CalendarItem[] = [];
  for (let year = startYear; year <= Number(until.slice(0, 4)); year++) {
    for (const calendarRule of CALENDAR_RULES) {
      if (!calendarRule.requires.some((code) => applicable.has(code))) continue;
      const dueDate = calendarRule.date(year);
      if (dueDate < from || dueDate > until) continue;
      items.push({
        code: calendarRule.code,
        title: calendarRule.title,
        dueDate,
        detail: calendarRule.detail,
        estimated: calendarRule.estimated ?? false,
      });
    }
  }
  return items.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
}

/**
 * Minimum annual salary for the white-collar exemptions. Federal: $684/week after the 2024 DOL
 * rule was vacated (Texas v. DOL, Nov. 2024). California: 2× state minimum wage × 2,080 hours.
 */
export const EXEMPT_SALARY_MINIMUMS: { federal: number; states: Record<string, Record<number, number>> } = {
  federal: 35_568,
  states: {
    CA: { 2024: 66_560, 2025: 68_640, 2026: 70_304 },
  },
};

export function exemptSalaryMinimum(state: string | null, year: number): { amount: number; basis: string } {
  const table = state ? EXEMPT_SALARY_MINIMUMS.states[state] : undefined;
  if (table) {
    const years = Object.keys(table).map(Number).sort((a, b) => a - b);
    const knownYear = [...years].reverse().find((value) => value <= year) ?? years[0];
    const amount = Math.max(table[knownYear], EXEMPT_SALARY_MINIMUMS.federal);
    return { amount, basis: `${state} ${knownYear} (2× state minimum wage)` };
  }
  return { amount: EXEMPT_SALARY_MINIMUMS.federal, basis: "Federal ($684/week)" };
}

export type ExemptSalaryFinding = {
  workerId: string;
  name: string;
  state: string | null;
  annualSalary: number;
  minimum: number;
  basis: string;
  shortfall: number;
};

export function exemptSalaryFindings(
  workers: { workerId: string; name: string; state: string | null; flsaStatus: string; annualSalary: number | null }[],
  year: number,
): ExemptSalaryFinding[] {
  return workers
    .filter((worker) => worker.flsaStatus === "exempt" && worker.annualSalary !== null)
    .flatMap((worker) => {
      const { amount, basis } = exemptSalaryMinimum(worker.state, year);
      const salary = worker.annualSalary!;
      return salary < amount
        ? [{ workerId: worker.workerId, name: worker.name, state: worker.state, annualSalary: salary, minimum: amount, basis, shortfall: amount - salary }]
        : [];
    })
    .sort((a, b) => b.shortfall - a.shortfall);
}
