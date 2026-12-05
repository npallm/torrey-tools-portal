import type { CurrentUser } from "@/lib/auth/session-core";
import { isAdmin } from "@/lib/auth/permissions";
import { addDays } from "@/lib/hr/dates";
import { finalPayDeadline, type SeparationType } from "@/lib/hr/offboarding";
import { managerChain } from "@/lib/org/hierarchy";
import { demoOrganizationId, today, withFeatureDatabase } from "./common";
import { loadDirectory } from "./people";

/** Latest job assignment, including for workers who have already left the active roster. */
const LAST_ASSIGNMENT = `
  select coalesce(j.work_state, l.state) as work_state, j.manager_worker_id
  from job_assignments j left join locations l on l.id = j.location_id
  where j.worker_id = c.worker_id order by j.effective_from desc limit 1`;

function managesWorker(viewerWorkerId: string | null, lastManagerId: string | null, people: { id: string; managerId: string | null; name: string }[]) {
  if (!viewerWorkerId || !lastManagerId) return false;
  return lastManagerId === viewerWorkerId || managerChain(lastManagerId, people).includes(viewerWorkerId);
}

export type ChecklistKind = "onboarding" | "offboarding";

export async function getChecklistDashboard(viewer: CurrentUser, kind: ChecklistKind) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const people = await loadDirectory(pool, organizationId);
    const [checklists, tasks, templates] = await Promise.all([
      pool.query<{ id: string; worker_id: string; name: string; worker_name: string; anchor_date: string; separation_type: SeparationType | null; work_state: string | null; last_manager_id: string | null }>(
        `select c.id, c.worker_id, c.name, coalesce(w.preferred_name, w.first_name) || ' ' || w.last_name as worker_name,
                c.anchor_date, c.separation_type, last.work_state, last.manager_worker_id as last_manager_id
         from worker_checklists c join workers w on w.id = c.worker_id
         left join lateral (${LAST_ASSIGNMENT}) last on true
         where c.organization_id = $1 and c.kind = $2 order by c.anchor_date desc`,
        [organizationId, kind],
      ),
      pool.query<{ id: string; checklist_id: string; label: string; owner_role: string; due_date: string | null; completed_at: Date | null; completed_by: string | null }>(
        `select t.id, t.checklist_id, t.label, t.owner_role, t.due_date, t.completed_at, t.completed_by
         from checklist_tasks t join worker_checklists c on c.id = t.checklist_id
         where c.organization_id = $1 and c.kind = $2 order by t.position`,
        [organizationId, kind],
      ),
      pool.query<{ id: string; name: string; item_count: string }>(
        `select t.id, t.name, (select count(*) from checklist_template_items i where i.template_id = t.id) as item_count
         from checklist_templates t where t.organization_id = $1 and t.kind = $2 and t.active order by t.name`,
        [organizationId, kind],
      ),
    ]);
    const admin = isAdmin(viewer);
    const asOf = today();
    const rows = checklists.rows.filter((row) => admin || row.worker_id === viewer.workerId || managesWorker(viewer.workerId, row.last_manager_id, people)).map((row) => {
      const manages = managesWorker(viewer.workerId, row.last_manager_id, people);
      const items = tasks.rows.filter((task) => task.checklist_id === row.id).map((task) => ({
        ...task,
        overdue: !task.completed_at && !!task.due_date && task.due_date < asOf,
        canComplete: admin || (task.owner_role === "employee" && row.worker_id === viewer.workerId)
          || (task.owner_role === "manager" && manages),
      }));
      return {
        ...row,
        tasks: items,
        done: items.filter((task) => task.completed_at).length,
        finalPay: kind === "offboarding" && row.separation_type
          ? finalPayDeadline(row.work_state, row.separation_type, row.anchor_date)
          : null,
      };
    });
    return {
      asOf,
      checklists: rows,
      templates: templates.rows.map((row) => ({ ...row, itemCount: Number(row.item_count) })),
      people: people.map((person) => ({ id: person.id, name: person.name, hireDate: person.hireDate })),
      admin,
    };
  });
}

export async function startChecklist(input: { workerId: string; templateId: string; anchorDate: string; separationType: SeparationType | null; createdBy: string }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.anchorDate)) throw new Error("Enter a date.");
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const client = await pool.connect();
    try {
      await client.query("begin");
      const template = await client.query<{ id: string; kind: ChecklistKind; name: string }>(
        "select id, kind, name from checklist_templates where id = $1 and organization_id = $2 and active",
        [input.templateId, organizationId],
      );
      const row = template.rows[0];
      if (!row) throw new Error("Choose a checklist template.");
      if (row.kind === "offboarding" && !input.separationType) throw new Error("Choose a separation type.");
      const checklist = await client.query<{ id: string }>(
        `insert into worker_checklists (organization_id, worker_id, template_id, kind, name, anchor_date, separation_type, created_by)
         select $1, w.id, $3, $4, $5, $6, $7, $8 from workers w where w.id = $2 and w.organization_id = $1
         returning id`,
        [organizationId, input.workerId, row.id, row.kind, row.name, input.anchorDate, row.kind === "offboarding" ? input.separationType : null, input.createdBy],
      );
      if (!checklist.rowCount) throw new Error("Employee not found.");
      const items = await client.query<{ label: string; owner_role: string; due_offset_days: number; position: number }>(
        "select label, owner_role, due_offset_days, position from checklist_template_items where template_id = $1 order by position",
        [row.id],
      );
      for (const item of items.rows) {
        await client.query(
          `insert into checklist_tasks (organization_id, checklist_id, label, owner_role, due_date, position)
           values ($1, $2, $3, $4, $5, $6)`,
          [organizationId, checklist.rows[0].id, item.label, item.owner_role, addDays(input.anchorDate, item.due_offset_days), item.position],
        );
      }
      await client.query("commit");
      return { id: checklist.rows[0].id, kind: row.kind };
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  });
}

export async function setChecklistTaskDone(input: { taskId: string; done: boolean; viewer: CurrentUser }) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const task = await pool.query<{ owner_role: string; worker_id: string; last_manager_id: string | null }>(
      `select t.owner_role, c.worker_id, last.manager_worker_id as last_manager_id
       from checklist_tasks t join worker_checklists c on c.id = t.checklist_id
       left join lateral (${LAST_ASSIGNMENT}) last on true
       where t.id = $1 and t.organization_id = $2`,
      [input.taskId, organizationId],
    );
    const row = task.rows[0];
    if (!row) throw new Error("Task not found.");
    let allowed = isAdmin(input.viewer) || (row.owner_role === "employee" && row.worker_id === input.viewer.workerId);
    if (!allowed && row.owner_role === "manager" && input.viewer.workerId) {
      const people = await loadDirectory(pool, organizationId);
      allowed = managesWorker(input.viewer.workerId, row.last_manager_id, people);
    }
    if (!allowed) throw new Error("This task is assigned to someone else.");
    await pool.query(
      `update checklist_tasks set completed_at = case when $1 then now() else null end,
              completed_by = case when $1 then $2 else null end
       where id = $3 and organization_id = $4`,
      [input.done, input.viewer.displayName ?? input.viewer.email, input.taskId, organizationId],
    );
  });
}
