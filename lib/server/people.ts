import type { Pool } from "pg";
import type { CurrentUser } from "@/lib/auth/session-core";
import { isAdmin } from "@/lib/auth/permissions";
import { managerChain } from "@/lib/org/hierarchy";
import { demoOrganizationId, today, withFeatureDatabase } from "./common";

export type DirectoryPerson = {
  id: string;
  employeeNumber: string | null;
  name: string;
  title: string;
  department: string | null;
  location: string | null;
  workState: string | null;
  managerId: string | null;
  managerName: string | null;
  workerType: "employee" | "contractor";
  workerSubtype: string | null;
  employmentStatus: string;
  flsaStatus: string;
  fte: number;
  scheduledWeeklyHours: number;
  hireDate: string;
  workEmail: string | null;
  annualSalary: number | null;
  onLeave: boolean;
};

type DirectoryRow = {
  id: string;
  employee_number: string | null;
  name: string;
  title: string;
  department: string | null;
  location: string | null;
  work_state: string | null;
  manager_id: string | null;
  manager_name: string | null;
  worker_type: "employee" | "contractor";
  worker_subtype: string | null;
  employment_status: string;
  flsa_status: string;
  fte: string;
  scheduled_weekly_hours: string;
  hire_date: string;
  work_email: string | null;
  annualized_cents: string | null;
  on_leave: boolean;
};

export async function loadDirectory(pool: Pool, organizationId: string): Promise<DirectoryPerson[]> {
  const result = await pool.query<DirectoryRow>(
    `select w.id, w.employee_number,
            coalesce(w.preferred_name, w.first_name) || ' ' || w.last_name as name,
            ja.title, d.name as department, l.name as location,
            coalesce(ja.work_state, l.state) as work_state,
            ja.manager_worker_id as manager_id,
            coalesce(m.preferred_name, m.first_name) || ' ' || m.last_name as manager_name,
            ja.worker_type, ja.worker_subtype, ja.employment_status, ja.flsa_status,
            ja.fte, ja.scheduled_weekly_hours, ep.hire_date,
            contact.value as work_email, comp.annualized_cents,
            exists (
              select 1 from leaves_of_absence loa
              where loa.worker_id = w.id and loa.status = 'approved'
                and loa.start_date <= current_date
                and coalesce(loa.actual_return_date, 'infinity'::date) > current_date
            ) as on_leave
     from workers w
     join lateral (
       select j.* from job_assignments j
       where j.worker_id = w.id and j.effective_from <= current_date
         and (j.effective_to is null or j.effective_to >= current_date)
       order by j.effective_from desc limit 1
     ) ja on true
     join employment_periods ep on ep.id = ja.employment_period_id
     left join departments d on d.id = ja.department_id
     left join locations l on l.id = ja.location_id
     left join workers m on m.id = ja.manager_worker_id
     left join lateral (
       select wc.value from worker_contacts wc
       where wc.worker_id = w.id and wc.kind = 'email' and wc.usage = 'work'
       order by wc.is_primary desc, wc.id limit 1
     ) contact on true
     left join lateral (
       select c.annualized_cents from compensation_history c
       where c.worker_id = w.id and c.effective_from <= current_date
       order by c.effective_from desc limit 1
     ) comp on true
     where w.organization_id = $1 and ep.termination_date is null
       and ja.employment_status not in ('terminated', 'deceased', 'retired')
     order by name`,
    [organizationId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    employeeNumber: row.employee_number,
    name: row.name,
    title: row.title,
    department: row.department,
    location: row.location,
    workState: row.work_state,
    managerId: row.manager_id,
    managerName: row.manager_name,
    workerType: row.worker_type,
    workerSubtype: row.worker_subtype,
    employmentStatus: row.employment_status,
    flsaStatus: row.flsa_status,
    fte: Number(row.fte),
    scheduledWeeklyHours: Number(row.scheduled_weekly_hours),
    hireDate: row.hire_date,
    workEmail: row.work_email,
    annualSalary: row.annualized_cents === null ? null : Number(row.annualized_cents) / 100,
    onLeave: row.on_leave,
  }));
}

export function canViewCompensation(viewer: CurrentUser): boolean {
  return viewer.canViewCompensation;
}

/** Admins see everyone; managers see themselves and their supervisory org; employees see themselves. */
export function canViewWorkerRecord(viewer: CurrentUser, workerId: string, people: { id: string; name: string; managerId: string | null }[]) {
  if (isAdmin(viewer)) return true;
  if (!viewer.workerId) return false;
  if (viewer.workerId === workerId) return true;
  return viewer.role === "manager" && managerChain(workerId, people).includes(viewer.workerId);
}

export function statusLabel(person: Pick<DirectoryPerson, "employmentStatus" | "onLeave">): string {
  if (person.onLeave || person.employmentStatus === "leave") return "On leave";
  if (person.employmentStatus === "onboarding" || person.employmentStatus === "prehire") return "Onboarding";
  return "Active";
}

export function typeLabel(person: Pick<DirectoryPerson, "workerType" | "workerSubtype">): string {
  if (person.workerType === "contractor") return "Contractor";
  return person.workerSubtype === "part_time" ? "Part-time" : person.workerSubtype === "temp" ? "Temporary" : person.workerSubtype === "intern" ? "Intern" : "Full-time";
}

export async function getDirectory(viewer: CurrentUser) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const people = await loadDirectory(pool, organizationId);
    const showCompensation = canViewCompensation(viewer);
    return {
      people: people.map((person) => ({
        ...person,
        annualSalary: showCompensation ? person.annualSalary : null,
        viewable: canViewWorkerRecord(viewer, person.id, people),
      })),
      showCompensation,
    };
  });
}

export async function getEmployeeProfile(workerId: string, viewer: CurrentUser) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const people = await loadDirectory(pool, organizationId);
    const person = people.find((item) => item.id === workerId);
    if (!person || !canViewWorkerRecord(viewer, workerId, people)) return null;
    const showCompensation = canViewCompensation(viewer);
    const [history, comp, pto, leaves, checklists, acknowledgements, training, emergency, hours] = await Promise.all([
      pool.query<{ title: string; department: string | null; manager_name: string | null; change_reason: string; effective_from: string; effective_to: string | null }>(
        `select ja.title, d.name as department,
                coalesce(m.preferred_name, m.first_name) || ' ' || m.last_name as manager_name,
                ja.change_reason, ja.effective_from, ja.effective_to
         from job_assignments ja
         left join departments d on d.id = ja.department_id
         left join workers m on m.id = ja.manager_worker_id
         where ja.worker_id = $1 and ja.organization_id = $2
         order by ja.effective_from desc`,
        [workerId, organizationId],
      ),
      showCompensation
        ? pool.query<{ annualized_cents: string; effective_from: string; change_reason: string | null }>(
            `select annualized_cents, effective_from, change_reason from compensation_history
             where worker_id = $1 and organization_id = $2 order by effective_from desc`,
            [workerId, organizationId],
          )
        : Promise.resolve({ rows: [] as { annualized_cents: string; effective_from: string; change_reason: string | null }[] }),
      pool.query<{ id: string; pto_type: string; start_date: string; end_date: string; days: string; status: string }>(
        `select id, pto_type, start_date, end_date, days, status from pto_requests
         where worker_id = $1 and organization_id = $2 order by start_date desc limit 20`,
        [workerId, organizationId],
      ),
      pool.query<{ id: string; leave_type: string; start_date: string; expected_return_date: string | null; actual_return_date: string | null; status: string; is_protected: boolean }>(
        `select id, leave_type, start_date, expected_return_date, actual_return_date, status, is_protected
         from leaves_of_absence where worker_id = $1 and organization_id = $2 order by start_date desc`,
        [workerId, organizationId],
      ),
      pool.query<{ id: string; kind: string; name: string; anchor_date: string; total: string; done: string }>(
        `select c.id, c.kind, c.name, c.anchor_date, count(t.id) as total, count(t.completed_at) as done
         from worker_checklists c left join checklist_tasks t on t.checklist_id = c.id
         where c.worker_id = $1 and c.organization_id = $2
         group by c.id order by c.anchor_date desc`,
        [workerId, organizationId],
      ),
      pool.query<{ title: string; acknowledged_at: Date | null }>(
        `select d.title, a.acknowledged_at
         from hr_documents d
         left join document_acknowledgements a on a.document_id = d.id and a.worker_id = $1
         where d.organization_id = $2 and d.requires_acknowledgement and d.archived_at is null and ($3 or d.category <> 'Template')
           and (d.worker_id is null or d.worker_id = $1)
         order by d.title`,
        [workerId, organizationId, isAdmin(viewer)],
      ),
      pool.query<{ course_name: string; completed_on: string; expires_on: string | null }>(
        `select course_name, completed_on, expires_on from training_records
         where worker_id = $1 and organization_id = $2 order by completed_on desc`,
        [workerId, organizationId],
      ),
      pool.query<{ name: string; relationship: string | null; phone: string | null }>(
        "select name, relationship, phone from emergency_contacts where worker_id = $1 and organization_id = $2",
        [workerId, organizationId],
      ),
      pool.query<{ hours: string | null }>(
        `select sum(ps.total_hours) as hours from pay_statements ps join pay_runs pr on pr.id = ps.pay_run_id
         where ps.worker_id = $1 and ps.organization_id = $2 and pr.pay_date > current_date - interval '12 months'`,
        [workerId, organizationId],
      ),
    ]);
    const employerEmployees = people.filter((item) => item.workerType === "employee").length;
    return {
      asOf: today(),
      person: { ...person, annualSalary: showCompensation ? person.annualSalary : null },
      directReports: people.filter((item) => item.managerId === workerId).map((item) => ({ id: item.id, name: item.name, title: item.title })),
      jobHistory: history.rows,
      compensation: comp.rows.map((row) => ({ annualSalary: Number(row.annualized_cents) / 100, effectiveFrom: row.effective_from, reason: row.change_reason })),
      pto: pto.rows.map((row) => ({ ...row, days: Number(row.days) })),
      leaves: leaves.rows,
      checklists: checklists.rows.map((row) => ({ ...row, total: Number(row.total), done: Number(row.done) })),
      acknowledgements: acknowledgements.rows,
      training: training.rows,
      emergencyContacts: emergency.rows,
      hoursLast12Months: hours.rows[0]?.hours === null || hours.rows[0]?.hours === undefined ? null : Number(hours.rows[0].hours),
      employerEmployees,
      showCompensation,
      isAdminViewer: isAdmin(viewer),
      managerViewable: !!person.managerId && canViewWorkerRecord(viewer, person.managerId, people),
    };
  });
}
