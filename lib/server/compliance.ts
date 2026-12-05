import type { CurrentUser } from "@/lib/auth/session-core";
import { addMonths } from "@/lib/hr/dates";
import { complianceCalendar, evaluateObligations, exemptSalaryFindings, type OrgProfile } from "@/lib/hr/compliance";
import { harassmentTrainingStatus, TRAINING_COURSES, trainingExpiry } from "@/lib/hr/training";
import { demoOrganizationId, today, withFeatureDatabase } from "./common";
import { canViewCompensation, loadDirectory, type DirectoryPerson } from "./people";

export function orgProfile(people: DirectoryPerson[], asOf: string): OrgProfile {
  const employees = people.filter((person) => person.workerType === "employee");
  const employeesByState: Record<string, number> = {};
  let unknownStateEmployees = 0;
  for (const person of employees) {
    if (person.workState) employeesByState[person.workState] = (employeesByState[person.workState] ?? 0) + 1;
    else unknownStateEmployees++;
  }
  const fullTime = employees.filter((person) => person.scheduledWeeklyHours >= 30);
  const partTimeMonthlyHours = employees
    .filter((person) => person.scheduledWeeklyHours < 30)
    .reduce((sum, person) => sum + Math.min(120, (person.scheduledWeeklyHours * 52) / 12), 0);
  return { asOf, employees: employees.length, fullTimeEmployees: fullTime.length, partTimeMonthlyHours, employeesByState, unknownStateEmployees };
}

export async function getComplianceCenter(viewer: CurrentUser) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const asOf = today();
    const [people, completions, training] = await Promise.all([
      loadDirectory(pool, organizationId),
      pool.query<{ obligation_code: string; due_date: string; completed_at: Date; completed_by: string | null }>(
        "select obligation_code, due_date, completed_at, completed_by from compliance_task_completions where organization_id = $1",
        [organizationId],
      ),
      pool.query<{ id: string; worker_id: string; name: string; course_code: string; course_name: string; completed_on: string; expires_on: string | null }>(
        `select t.id, t.worker_id, coalesce(w.preferred_name, w.first_name) || ' ' || w.last_name as name,
                t.course_code, t.course_name, t.completed_on, t.expires_on
         from training_records t join workers w on w.id = t.worker_id
         where t.organization_id = $1 order by t.completed_on desc`,
        [organizationId],
      ),
    ]);
    const profile = orgProfile(people, asOf);
    const obligations = evaluateObligations(profile);
    const done = new Map(completions.rows.map((row) => [`${row.obligation_code}:${row.due_date}`, row]));
    const monthStart = asOf.slice(0, 8) + "01";
    const calendar = complianceCalendar(obligations, addMonths(monthStart, -12), 25)
      .map((item) => {
        const completion = done.get(`${item.code}:${item.dueDate}`);
        return { ...item, completedAt: completion?.completed_at.toISOString().slice(0, 10) ?? null, completedBy: completion?.completed_by ?? null, overdue: !completion && item.dueDate < asOf };
      })
      .filter((item) => item.dueDate >= monthStart || item.overdue || (item.completedAt !== null && item.completedAt >= monthStart));
    const employees = people.filter((person) => person.workerType === "employee");
    const supervisors = new Set(people.flatMap((person) => (person.managerId ? [person.managerId] : [])));
    const harassmentApplies = obligations.find((item) => item.code === "ca_harassment_training")?.applicability !== "not_applicable";
    const harassment = harassmentApplies
      ? employees
          .filter((person) => person.workState === "CA" || person.workState === null)
          .map((person) => harassmentTrainingStatus(
            { workerId: person.id, name: person.name, hireDate: person.hireDate, isSupervisor: supervisors.has(person.id) },
            training.rows.filter((row) => row.worker_id === person.id).map((row) => ({ courseCode: row.course_code, completedOn: row.completed_on })),
            asOf,
          ))
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      : [];
    const showCompensation = canViewCompensation(viewer);
    const exemptFindings = exemptSalaryFindings(
      employees.map((person) => ({ workerId: person.id, name: person.name, state: person.workState, flsaStatus: person.flsaStatus, annualSalary: person.annualSalary })),
      Number(asOf.slice(0, 4)),
    );
    return {
      asOf,
      profile,
      obligations,
      calendar,
      harassment,
      training: training.rows.slice(0, 50),
      exemptFindings: showCompensation ? exemptFindings : [],
      exemptFindingCount: exemptFindings.length,
      showCompensation,
      people: employees.map((person) => ({ id: person.id, name: person.name })),
    };
  });
}

export async function setComplianceItemDone(input: { code: string; dueDate: string; done: boolean; completedBy: string }) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    if (input.done) {
      await pool.query(
        `insert into compliance_task_completions (organization_id, obligation_code, due_date, completed_by)
         values ($1, $2, $3, $4) on conflict (organization_id, obligation_code, due_date) do nothing`,
        [organizationId, input.code, input.dueDate, input.completedBy],
      );
    } else {
      await pool.query(
        "delete from compliance_task_completions where organization_id = $1 and obligation_code = $2 and due_date = $3",
        [organizationId, input.code, input.dueDate],
      );
    }
  });
}

export async function recordTraining(input: { workerId: string; courseCode: string; courseName: string; completedOn: string; provider: string }) {
  const course = TRAINING_COURSES.find((item) => item.code === input.courseCode);
  if (!course) throw new Error("Choose a course.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.completedOn)) throw new Error("Enter the completion date.");
  if (input.completedOn > today()) throw new Error("The completion date is in the future.");
  const courseName = course.code === "other" ? input.courseName.trim() : course.name;
  if (!courseName) throw new Error("Name the course.");
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const result = await pool.query(
      `insert into training_records (organization_id, worker_id, course_code, course_name, completed_on, expires_on, provider)
       select $1, id, $3, $4, $5, $6, nullif($7, '') from workers where id = $2 and organization_id = $1`,
      [organizationId, input.workerId, course.code, courseName, input.completedOn, trainingExpiry(course.code, input.completedOn), input.provider.trim()],
    );
    if (!result.rowCount) throw new Error("Employee not found.");
  });
}
