import type { CurrentUser } from "@/lib/auth/session-core";
import { isAdmin } from "@/lib/auth/permissions";
import { demoOrganizationId, withFeatureDatabase } from "./common";

export const HELP_CATEGORIES = [
  { value: "policy", label: "Policy or handbook" },
  { value: "compliance", label: "Compliance" },
  { value: "employee_relations", label: "Employee relations" },
  { value: "compensation", label: "Compensation" },
  { value: "payroll", label: "Payroll question" },
  { value: "leave", label: "Leave of absence" },
  { value: "hiring", label: "Hiring or onboarding" },
  { value: "other", label: "Other" },
] as const;

export function helpCategoryLabel(value: string) {
  return HELP_CATEGORIES.find((item) => item.value === value)?.label ?? value;
}

/** Consultants and client admins see every request; managers and employees see their own. */
function seesAll(viewer: CurrentUser) {
  return isAdmin(viewer);
}

export async function getHelpRequests(viewer: CurrentUser) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const result = await pool.query<{ id: string; subject: string; category: string; priority: string; status: string; requested_by: string; requester: string; created_at: Date; updated_at: Date; message_count: string }>(
      `select r.id, r.subject, r.category, r.priority, r.status, r.requested_by, coalesce(u.display_name, u.email) as requester,
              r.created_at, r.updated_at, (select count(*) from help_request_messages m where m.request_id = r.id) as message_count
       from help_requests r join portal_users u on u.id = r.requested_by
       where r.organization_id = $1 and ($2 or r.requested_by = $3)
       order by (r.status = 'resolved'), (r.priority = 'urgent') desc, r.updated_at desc`,
      [organizationId, seesAll(viewer), viewer.id],
    );
    return result.rows.map((row) => ({ ...row, messageCount: Number(row.message_count) }));
  });
}

export async function getHelpRequest(requestId: string, viewer: CurrentUser) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const result = await pool.query<{ id: string; subject: string; category: string; priority: string; status: string; requested_by: string; requester: string; created_at: Date; resolved_at: Date | null }>(
      `select r.id, r.subject, r.category, r.priority, r.status, r.requested_by,
              coalesce(u.display_name, u.email) as requester, r.created_at, r.resolved_at
       from help_requests r join portal_users u on u.id = r.requested_by
       where r.id = $1 and r.organization_id = $2`,
      [requestId, organizationId],
    );
    const request = result.rows[0];
    if (!request || (!seesAll(viewer) && request.requested_by !== viewer.id)) return null;
    const messages = await pool.query<{ id: string; author_name: string; from_consultant: boolean; body: string; created_at: Date }>(
      "select id, author_name, from_consultant, body, created_at from help_request_messages where request_id = $1 order by created_at",
      [requestId],
    );
    return { ...request, messages: messages.rows };
  });
}

async function notify(pool: import("pg").Pool, organizationId: string, toEmails: string[], subject: string, body: string, requestId: string) {
  for (const email of toEmails) {
    await pool.query(
      `insert into outbox_messages (organization_id, to_email, subject, body, link_path, related_table, related_id)
       values ($1, $2, $3, $4, $5, 'help_requests', $6)`,
      [organizationId, email, subject, body, `/help-desk/${requestId}`, requestId],
    );
  }
}

export async function createHelpRequest(input: { viewer: CurrentUser; subject: string; category: string; priority: string; body: string }) {
  const subject = input.subject.trim();
  const body = input.body.trim();
  if (!subject || !body) throw new Error("Add a subject and describe your question.");
  if (!HELP_CATEGORIES.some((item) => item.value === input.category)) throw new Error("Choose a category.");
  const priority = input.priority === "urgent" ? "urgent" : "normal";
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const result = await pool.query<{ id: string }>(
      `insert into help_requests (organization_id, subject, category, priority, requested_by)
       values ($1, $2, $3, $4, $5) returning id`,
      [organizationId, subject, input.category, priority, input.viewer.id],
    );
    const id = result.rows[0].id;
    await pool.query(
      `insert into help_request_messages (request_id, author_user_id, author_name, from_consultant, body)
       values ($1, $2, $3, $4, $5)`,
      [id, input.viewer.id, input.viewer.displayName ?? input.viewer.email, input.viewer.role === "consultant", body],
    );
    const consultants = await pool.query<{ email: string }>(
      "select email from portal_users where organization_id = $1 and role = 'consultant' and is_active and id <> $2",
      [organizationId, input.viewer.id],
    );
    await notify(pool, organizationId, consultants.rows.map((row) => row.email),
      `${priority === "urgent" ? "[Urgent] " : ""}New HR help request: ${subject}`,
      `${input.viewer.displayName ?? input.viewer.email} asked: ${body.slice(0, 500)}`, id);
    return id;
  });
}

export async function replyToHelpRequest(input: { viewer: CurrentUser; requestId: string; body: string; resolve: boolean }) {
  const body = input.body.trim();
  if (!body && !input.resolve) throw new Error("Write a reply.");
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const request = await pool.query<{ requested_by: string; subject: string; requester_email: string }>(
      `select r.requested_by, r.subject, u.email as requester_email
       from help_requests r join portal_users u on u.id = r.requested_by
       where r.id = $1 and r.organization_id = $2`,
      [input.requestId, organizationId],
    );
    const row = request.rows[0];
    if (!row || (!seesAll(input.viewer) && row.requested_by !== input.viewer.id)) throw new Error("Request not found.");
    const fromConsultant = input.viewer.role === "consultant";
    if (body) {
      await pool.query(
        `insert into help_request_messages (request_id, author_user_id, author_name, from_consultant, body)
         values ($1, $2, $3, $4, $5)`,
        [input.requestId, input.viewer.id, input.viewer.displayName ?? input.viewer.email, fromConsultant, body],
      );
    }
    const status = input.resolve ? "resolved" : fromConsultant ? "waiting_on_client" : "open";
    await pool.query(
      `update help_requests set status = $1, updated_at = now(),
              resolved_at = case when $1 = 'resolved' then now() else null end
       where id = $2`,
      [status, input.requestId],
    );
    if (body) {
      const recipients = fromConsultant
        ? [row.requester_email]
        : (await pool.query<{ email: string }>(
            "select email from portal_users where organization_id = $1 and role = 'consultant' and is_active",
            [organizationId],
          )).rows.map((item) => item.email);
      await notify(pool, organizationId, recipients.filter((email) => email !== input.viewer.email),
        `Reply on HR help request: ${row.subject}`, `${input.viewer.displayName ?? input.viewer.email}: ${body.slice(0, 500)}`, input.requestId);
    }
  });
}
