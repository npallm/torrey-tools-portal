import type { CurrentUser } from "@/lib/auth/session-core";
import { isAdmin } from "@/lib/auth/permissions";
import { countBusinessDays } from "@/lib/hr/dates";
import { leaveEligibility } from "@/lib/hr/leave";
import { managerChain } from "@/lib/org/hierarchy";
import { demoOrganizationId, today, withFeatureDatabase } from "./common";
import { canViewWorkerRecord, loadDirectory } from "./people";

export const PTO_TYPES = ["vacation", "sick", "personal", "holiday"] as const;
export const LEAVE_TYPES = ["fmla", "medical", "parental", "military", "personal", "workers_comp", "other"] as const;
export type PtoType = (typeof PTO_TYPES)[number];
export type LeaveType = (typeof LEAVE_TYPES)[number];

export async function getTimeOffDashboard(viewer: CurrentUser) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const people = await loadDirectory(pool, organizationId);
    const [requests, leaves, hours] = await Promise.all([
      pool.query<{ id: string; worker_id: string; name: string; pto_type: string; start_date: string; end_date: string; days: string; status: string; note: string | null; decided_at: Date | null }>(
        `select r.id, r.worker_id, coalesce(w.preferred_name, w.first_name) || ' ' || w.last_name as name,
                r.pto_type, r.start_date, r.end_date, r.days, r.status, r.note, r.decided_at
         from pto_requests r join workers w on w.id = r.worker_id
         where r.organization_id = $1 order by r.start_date desc`,
        [organizationId],
      ),
      pool.query<{ id: string; worker_id: string; name: string; leave_type: string; is_protected: boolean; start_date: string; expected_return_date: string | null; actual_return_date: string | null; status: string; notes: string | null }>(
        `select l.id, l.worker_id, coalesce(w.preferred_name, w.first_name) || ' ' || w.last_name as name,
                l.leave_type, l.is_protected, l.start_date, l.expected_return_date, l.actual_return_date, l.status, l.notes
         from leaves_of_absence l join workers w on w.id = l.worker_id
         where l.organization_id = $1 order by l.start_date desc`,
        [organizationId],
      ),
      isAdmin(viewer)
        ? pool.query<{ worker_id: string; hours: string | null }>(
            `select ps.worker_id, sum(ps.total_hours) as hours from pay_statements ps join pay_runs pr on pr.id = ps.pay_run_id
             where ps.organization_id = $1 and pr.pay_date > current_date - interval '12 months' group by ps.worker_id`,
            [organizationId],
          )
        : Promise.resolve({ rows: [] as { worker_id: string; hours: string | null }[] }),
    ]);
    const visible = (workerId: string) => canViewWorkerRecord(viewer, workerId, people);
    const canDecide = (workerId: string) =>
      isAdmin(viewer) || (!!viewer.workerId && workerId !== viewer.workerId && managerChain(workerId, people).includes(viewer.workerId));
    const mapped = requests.rows.filter((row) => visible(row.worker_id)).map((row) => ({
      ...row,
      days: Number(row.days),
      canDecide: row.status === "pending" && canDecide(row.worker_id),
      canCancel: row.status === "pending" && row.worker_id === viewer.workerId,
    }));
    const asOf = today();
    const employerEmployees = people.filter((person) => person.workerType === "employee").length;
    const hoursByWorker = new Map(hours.rows.map((row) => [row.worker_id, row.hours === null ? null : Number(row.hours)]));
    const eligibility = isAdmin(viewer)
      ? people.filter((person) => person.workerType === "employee").map((person) => ({
          workerId: person.id,
          name: person.name,
          results: leaveEligibility({
            asOf,
            employerEmployees,
            serviceStart: person.hireDate,
            hoursLast12Months: hoursByWorker.get(person.id) ?? null,
            scheduledAnnualHours: person.scheduledWeeklyHours * 52,
            workState: person.workState,
          }),
        }))
      : [];
    return {
      asOf,
      pending: mapped.filter((row) => row.status === "pending"),
      decided: mapped.filter((row) => row.status !== "pending").slice(0, 50),
      leaves: isAdmin(viewer) ? leaves.rows : leaves.rows.filter((row) => visible(row.worker_id)),
      people: people.filter((person) => visible(person.id)).map((person) => ({ id: person.id, name: person.name })),
      eligibility,
      viewerWorkerId: viewer.workerId,
    };
  });
}

export async function submitPtoRequest(input: { viewer: CurrentUser; workerId: string; ptoType: string; startDate: string; endDate: string; note: string }) {
  if (!PTO_TYPES.includes(input.ptoType as PtoType)) throw new Error("Choose a time-off type.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) throw new Error("Enter start and end dates.");
  if (input.endDate < input.startDate) throw new Error("The end date is before the start date.");
  const days = countBusinessDays(input.startDate, input.endDate);
  if (days === 0) throw new Error("The request covers no workdays.");
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    if (!isAdmin(input.viewer) && input.workerId !== input.viewer.workerId) throw new Error("You can only request time off for yourself.");
    const result = await pool.query<{ id: string }>(
      `insert into pto_requests (organization_id, worker_id, pto_type, start_date, end_date, days, note)
       select $1, id, $3, $4, $5, $6, nullif($7, '') from workers where id = $2 and organization_id = $1
       returning id`,
      [organizationId, input.workerId, input.ptoType, input.startDate, input.endDate, days, input.note.trim()],
    );
    if (!result.rowCount) throw new Error("Employee not found.");
    return result.rows[0].id;
  });
}

export async function decidePtoRequest(input: { viewer: CurrentUser; requestId: string; decision: "approved" | "denied" | "cancelled" }) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const request = await pool.query<{ worker_id: string; status: string }>(
      "select worker_id, status from pto_requests where id = $1 and organization_id = $2",
      [input.requestId, organizationId],
    );
    const row = request.rows[0];
    if (!row) throw new Error("Request not found.");
    if (row.status !== "pending") throw new Error("This request was already decided.");
    if (input.decision === "cancelled") {
      if (row.worker_id !== input.viewer.workerId) throw new Error("Only the requester can cancel.");
    } else {
      const people = await loadDirectory(pool, organizationId);
      const allowed = isAdmin(input.viewer)
        || (!!input.viewer.workerId && row.worker_id !== input.viewer.workerId && managerChain(row.worker_id, people).includes(input.viewer.workerId));
      if (!allowed) throw new Error("Only the employee's manager or an HR admin can decide this request.");
    }
    await pool.query(
      `update pto_requests set status = $1, decided_by = $2, decided_at = now()
       where id = $3 and organization_id = $4 and status = 'pending'`,
      [input.decision, input.viewer.id, input.requestId, organizationId],
    );
  });
}

export async function recordLeave(input: { workerId: string; leaveType: string; isProtected: boolean; startDate: string; expectedReturnDate: string | null; notes: string }) {
  if (!LEAVE_TYPES.includes(input.leaveType as LeaveType)) throw new Error("Choose a leave type.");
  if (!input.startDate) throw new Error("Enter a start date.");
  if (input.expectedReturnDate && input.expectedReturnDate < input.startDate) throw new Error("The return date is before the start date.");
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const result = await pool.query(
      `insert into leaves_of_absence (organization_id, worker_id, leave_type, is_protected, start_date, expected_return_date, notes)
       select $1, id, $3, $4, $5, $6, nullif($7, '') from workers where id = $2 and organization_id = $1`,
      [organizationId, input.workerId, input.leaveType, input.isProtected, input.startDate, input.expectedReturnDate, input.notes.trim()],
    );
    if (!result.rowCount) throw new Error("Employee not found.");
  });
}

export async function recordLeaveReturn(leaveId: string, returnDate: string) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    await pool.query(
      `update leaves_of_absence set actual_return_date = $1, status = 'closed'
       where id = $2 and organization_id = $3 and start_date <= $1`,
      [returnDate, leaveId, organizationId],
    );
  });
}
