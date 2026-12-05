import { demoOrganizationId, withFeatureDatabase } from "./common";
import { loadDirectory } from "./people";

export const CASE_TYPES = [
  { value: "complaint", label: "Complaint" },
  { value: "investigation", label: "Investigation" },
  { value: "discipline", label: "Corrective action" },
  { value: "pip", label: "Performance improvement plan" },
  { value: "accommodation", label: "Accommodation (ADA/FEHA)" },
  { value: "other", label: "Other" },
] as const;
export const CASE_STATUSES = ["open", "investigating", "action_pending", "closed"] as const;
export const CASE_PRIORITIES = ["low", "medium", "high"] as const;

export function caseTypeLabel(value: string) {
  return CASE_TYPES.find((item) => item.value === value)?.label ?? value;
}

export async function getCases(filters: { status?: string }) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const [cases, people] = await Promise.all([
      pool.query<{ id: string; case_number: string; case_type: string; subject_name: string | null; summary: string; status: string; priority: string; opened_on: string; closed_on: string | null; assigned_to: string | null; note_count: string }>(
        `select c.id, c.case_number, c.case_type,
                coalesce(w.preferred_name, w.first_name) || ' ' || w.last_name as subject_name,
                c.summary, c.status, c.priority, c.opened_on, c.closed_on, c.assigned_to,
                (select count(*) from er_case_notes n where n.case_id = c.id) as note_count
         from er_cases c left join workers w on w.id = c.subject_worker_id
         where c.organization_id = $1 and ($2::text is null or ($2 = 'active' and c.status <> 'closed') or c.status = $2)
         order by (c.status = 'closed'), case c.priority when 'high' then 0 when 'medium' then 1 else 2 end, c.opened_on desc`,
        [organizationId, filters.status && filters.status !== "all" ? filters.status : null],
      ),
      loadDirectory(pool, organizationId),
    ]);
    return {
      cases: cases.rows.map((row) => ({ ...row, noteCount: Number(row.note_count) })),
      people: people.map((person) => ({ id: person.id, name: person.name, department: person.department })),
    };
  });
}

export async function getCaseDetail(caseId: string) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const result = await pool.query<{ id: string; case_number: string; case_type: string; subject_worker_id: string | null; subject_name: string | null; reported_by: string | null; summary: string; status: string; priority: string; opened_on: string; closed_on: string | null; outcome: string | null; assigned_to: string | null; created_by: string | null }>(
      `select c.*, coalesce(w.preferred_name, w.first_name) || ' ' || w.last_name as subject_name
       from er_cases c left join workers w on w.id = c.subject_worker_id
       where c.id = $1 and c.organization_id = $2`,
      [caseId, organizationId],
    );
    if (!result.rows[0]) return null;
    const notes = await pool.query<{ id: string; author: string; body: string; created_at: Date }>(
      "select id, author, body, created_at from er_case_notes where case_id = $1 order by created_at",
      [caseId],
    );
    return { ...result.rows[0], notes: notes.rows };
  });
}

export async function openCase(input: { caseType: string; subjectWorkerId: string | null; reportedBy: string; summary: string; priority: string; assignedTo: string; createdBy: string }) {
  if (!CASE_TYPES.some((item) => item.value === input.caseType)) throw new Error("Choose a case type.");
  if (!CASE_PRIORITIES.includes(input.priority as (typeof CASE_PRIORITIES)[number])) throw new Error("Choose a priority.");
  const summary = input.summary.trim();
  if (!summary) throw new Error("Summarize the concern.");
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(hashtext('er_cases:' || $1))", [organizationId]);
      const year = new Date().getUTCFullYear();
      const count = await client.query<{ count: string }>(
        "select count(*) from er_cases where organization_id = $1 and case_number like $2",
        [organizationId, `ER-${year}-%`],
      );
      const caseNumber = `ER-${year}-${String(Number(count.rows[0].count) + 1).padStart(3, "0")}`;
      if (input.subjectWorkerId) {
        const worker = await client.query("select 1 from workers where id = $1 and organization_id = $2", [input.subjectWorkerId, organizationId]);
        if (!worker.rowCount) throw new Error("Employee not found.");
      }
      const result = await client.query<{ id: string }>(
        `insert into er_cases (organization_id, case_number, case_type, subject_worker_id, reported_by, summary, priority, assigned_to, created_by)
         values ($1, $2, $3, $4, nullif($5, ''), $6, $7, nullif($8, ''), $9) returning id`,
        [organizationId, caseNumber, input.caseType, input.subjectWorkerId, input.reportedBy.trim(), summary, input.priority, input.assignedTo.trim(), input.createdBy],
      );
      await client.query("commit");
      return result.rows[0].id;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  });
}

export async function addCaseNote(caseId: string, author: string, body: string) {
  const text = body.trim();
  if (!text) throw new Error("Write a note.");
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const result = await pool.query(
      `insert into er_case_notes (case_id, author, body)
       select id, $3, $4 from er_cases where id = $1 and organization_id = $2`,
      [caseId, organizationId, author, text],
    );
    if (!result.rowCount) throw new Error("Case not found.");
  });
}

export async function updateCaseStatus(input: { caseId: string; status: string; outcome: string; author: string }) {
  if (!CASE_STATUSES.includes(input.status as (typeof CASE_STATUSES)[number])) throw new Error("Choose a status.");
  const outcome = input.outcome.trim();
  if (input.status === "closed" && !outcome) throw new Error("Record the outcome before closing the case.");
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const result = await pool.query(
      `update er_cases set status = $1, outcome = coalesce(nullif($2, ''), outcome),
              closed_on = case when $1 = 'closed' then coalesce(closed_on, current_date) else null end
       where id = $3 and organization_id = $4`,
      [input.status, outcome, input.caseId, organizationId],
    );
    if (!result.rowCount) throw new Error("Case not found.");
    await pool.query("insert into er_case_notes (case_id, author, body) values ($1, $2, $3)", [
      input.caseId,
      input.author,
      `Status changed to ${input.status.replace("_", " ")}${outcome ? `: ${outcome}` : ""}`,
    ]);
  });
}
