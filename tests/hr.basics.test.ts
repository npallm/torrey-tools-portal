import { describe, expect, it } from "vitest";
import { complianceCalendar, evaluateObligations, exemptSalaryFindings, exemptSalaryMinimum, type OrgProfile } from "@/lib/hr/compliance";
import { addMonths, countBusinessDays, nextBusinessDay } from "@/lib/hr/dates";
import { leaveEligibility } from "@/lib/hr/leave";
import { finalPayDeadline } from "@/lib/hr/offboarding";
import { harassmentTrainingStatus, trainingExpiry } from "@/lib/hr/training";

const profile = (employees: number, ca = employees, extra: Partial<OrgProfile> = {}): OrgProfile => ({
  asOf: "2026-06-01",
  employees,
  fullTimeEmployees: employees,
  partTimeMonthlyHours: 0,
  employeesByState: ca ? { CA: ca } : {},
  unknownStateEmployees: employees - ca,
  ...extra,
});
const status = (obligations: ReturnType<typeof evaluateObligations>, code: string) => obligations.find((o) => o.code === code)?.applicability;

describe("dates", () => {
  it("moves weekend deadlines to Monday and counts weekdays", () => {
    expect(nextBusinessDay("2026-02-28")).toBe("2026-03-02");
    expect(nextBusinessDay("2026-03-01")).toBe("2026-03-02");
    expect(countBusinessDays("2026-06-05", "2026-06-08")).toBe(2);
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
  });
});

describe("compliance obligations", () => {
  it("switches on federal thresholds by headcount", () => {
    const small = evaluateObligations(profile(12));
    expect(status(small, "i9")).toBe("applies");
    expect(status(small, "title_vii")).toBe("not_applicable");
    expect(status(small, "ca_harassment_training")).toBe("applies");
    const mid = evaluateObligations(profile(47));
    expect(status(mid, "cobra")).toBe("applies");
    expect(status(mid, "fmla")).toBe("review");
    const large = evaluateObligations(profile(120));
    expect(status(large, "fmla")).toBe("applies");
    expect(status(large, "eeo1")).toBe("applies");
    expect(status(large, "warn")).toBe("applies");
  });

  it("counts part-time hours toward ACA ALE status", () => {
    const result = evaluateObligations(profile(46, 46, { fullTimeEmployees: 40, partTimeMonthlyHours: 6 * 120 * 2 }));
    expect(status(result, "aca_ale")).toBe("applies");
  });

  it("skips California rules for an out-of-state workforce", () => {
    const result = evaluateObligations(profile(30, 0, { employeesByState: { TX: 30 }, unknownStateEmployees: 0 }));
    expect(status(result, "ca_harassment_training")).toBe("not_applicable");
    expect(status(result, "cfra")).toBe("not_applicable");
  });

  it("builds a calendar of dated items only for applicable obligations", () => {
    const items = complianceCalendar(evaluateObligations(profile(120)), "2026-01-01", 12);
    expect(items.length).toBeGreaterThan(5);
    expect(items.every((item) => item.dueDate >= "2026-01-01" && item.dueDate <= "2027-01-01")).toBe(true);
    expect(items.map((item) => item.dueDate)).toEqual([...items.map((item) => item.dueDate)].sort());
    const tiny = complianceCalendar(evaluateObligations(profile(3, 0, { employeesByState: { TX: 3 }, unknownStateEmployees: 0 })), "2026-01-01", 12);
    expect(tiny.some((item) => item.code === "eeo1")).toBe(false);
  });

  it("flags exempt employees below the state salary minimum", () => {
    expect(exemptSalaryMinimum("CA", 2026).amount).toBe(70_304);
    expect(exemptSalaryMinimum("TX", 2026).amount).toBe(35_568);
    const findings = exemptSalaryFindings([
      { workerId: "a", name: "A", state: "CA", flsaStatus: "exempt", annualSalary: 65_000 },
      { workerId: "b", name: "B", state: "CA", flsaStatus: "non_exempt", annualSalary: 40_000 },
      { workerId: "c", name: "C", state: "TX", flsaStatus: "exempt", annualSalary: 50_000 },
    ], 2026);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ workerId: "a", shortfall: 5_304 });
  });
});

describe("leave eligibility", () => {
  const base = { asOf: "2026-06-01", employerEmployees: 60, serviceStart: "2024-01-01", hoursLast12Months: 1800, scheduledAnnualHours: 2080, workState: "CA" };
  it("screens FMLA and CFRA", () => {
    expect(leaveEligibility(base).map((r) => [r.law, r.status])).toEqual([["FMLA", "eligible"], ["CFRA", "eligible"]]);
    expect(leaveEligibility({ ...base, serviceStart: "2025-09-01" })[0].status).toBe("not_eligible");
    expect(leaveEligibility({ ...base, hoursLast12Months: 900 })[0].status).toBe("not_eligible");
    expect(leaveEligibility({ ...base, hoursLast12Months: null })[0].status).toBe("review");
    expect(leaveEligibility({ ...base, hoursLast12Months: null, scheduledAnnualHours: 1040 })[0].status).toBe("review");
  });
  it("applies CFRA to small California employers only", () => {
    const small = leaveEligibility({ ...base, employerEmployees: 8 });
    expect(small.find((r) => r.law === "FMLA")?.status).toBe("not_eligible");
    expect(small.find((r) => r.law === "CFRA")?.status).toBe("eligible");
    expect(leaveEligibility({ ...base, workState: "TX" }).some((r) => r.law === "CFRA")).toBe(false);
    expect(leaveEligibility({ ...base, employerEmployees: 8, workState: null }).find((r) => r.law === "CFRA")?.status).toBe("review");
  });
});

describe("final pay", () => {
  it("uses California deadlines by separation type", () => {
    expect(finalPayDeadline("CA", "involuntary", "2026-06-05").dueDate).toBe("2026-06-05");
    expect(finalPayDeadline("CA", "voluntary_with_notice", "2026-06-05").dueDate).toBe("2026-06-05");
    expect(finalPayDeadline("CA", "voluntary_without_notice", "2026-06-05").dueDate).toBe("2026-06-08");
    expect(finalPayDeadline("NV", "involuntary", "2026-06-05").dueDate).toBeNull();
  });
});

describe("harassment training", () => {
  const worker = { workerId: "w", name: "W", hireDate: "2026-01-10", isSupervisor: false };
  it("is due six months after hire, then every two years", () => {
    expect(harassmentTrainingStatus(worker, [], "2026-03-01")).toMatchObject({ dueDate: "2026-07-10", status: "current" });
    expect(harassmentTrainingStatus(worker, [], "2026-08-01").status).toBe("overdue");
    expect(harassmentTrainingStatus(worker, [{ courseCode: "ca_harassment_employee", completedOn: "2026-02-01" }], "2026-08-01")).toMatchObject({ dueDate: "2028-02-01", status: "current" });
  });
  it("requires the supervisor course for supervisors", () => {
    const result = harassmentTrainingStatus({ ...worker, isSupervisor: true }, [{ courseCode: "ca_harassment_employee", completedOn: "2026-02-01" }], "2026-08-01");
    expect(result.status).toBe("overdue");
    expect(trainingExpiry("ca_harassment_supervisor", "2026-02-01")).toBe("2028-02-01");
    expect(trainingExpiry("safety_iipp", "2026-02-01")).toBeNull();
  });
});
