import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db";
import type { CurrentUser } from "@/lib/auth/session-core";
import { getChecklistDashboard, setChecklistTaskDone, startChecklist } from "@/lib/server/checklists";
import { getComplianceCenter, recordTraining } from "@/lib/server/compliance";
import { acknowledgeDocument, getDocument, getDocumentLibrary } from "@/lib/server/documents";
import { addCaseNote, getCaseDetail, openCase, updateCaseStatus } from "@/lib/server/erCases";
import { createHelpRequest, getHelpRequest, getHelpRequests, replyToHelpRequest } from "@/lib/server/helpDesk";
import { getDashboard } from "@/lib/server/dashboard";
import { getDirectory, getEmployeeProfile } from "@/lib/server/people";
import { decidePtoRequest, getTimeOffDashboard, submitPtoRequest } from "@/lib/server/timeOff";

const databaseDescribe = process.env.DATABASE_URL ? describe : describe.skip;
const created: { table: string; id: string }[] = [];

async function userWhere(where: string): Promise<CurrentUser> {
  const result = await getPool().query<{ id: string; organization_id: string; role: CurrentUser["role"]; worker_id: string | null; email: string; display_name: string | null; can_view_compensation: boolean; can_view_demographics: boolean }>(
    `select u.* from portal_users u join organizations o on o.id = u.organization_id where o.slug = 'demo' and ${where} order by u.email limit 1`,
  );
  const row = result.rows[0];
  return { id: row.id, organizationId: row.organization_id, role: row.role, workerId: row.worker_id, email: row.email, displayName: row.display_name, canViewCompensation: row.can_view_compensation, canViewDemographics: row.can_view_demographics };
}

databaseDescribe("HR basics against Postgres", () => {
  let consultant: CurrentUser;
  let hrAdmin: CurrentUser;
  let employee: CurrentUser;
  let manager: CurrentUser;
  let outsider: CurrentUser;

  beforeAll(async () => {
    consultant = await userWhere("u.role = 'consultant'");
    hrAdmin = await userWhere("u.role = 'client_admin' and u.can_view_compensation");
    manager = await userWhere("u.role = 'manager' and exists (select 1 from job_assignments j join portal_users e on e.worker_id = j.worker_id and e.role = 'employee' where j.manager_worker_id = u.worker_id and j.effective_to is null)");
    employee = await userWhere(`u.role = 'employee' and u.worker_id in (select worker_id from job_assignments where manager_worker_id = '${manager.workerId}' and effective_to is null)`);
    outsider = await userWhere(`u.role = 'employee' and u.id <> '${employee.id}' and u.worker_id not in (select worker_id from job_assignments where manager_worker_id = '${manager.workerId}' and effective_to is null)`);
  });

  afterAll(async () => {
    for (const { table, id } of created.reverse()) await getPool().query(`delete from ${table} where id = $1`, [id]);
  });

  it("loads the real directory and hides salary without permission", async () => {
    const admin = await getDirectory(hrAdmin);
    expect(admin.people.length).toBeGreaterThan(40);
    expect(admin.people.some((p) => p.annualSalary !== null)).toBe(true);
    expect((await getDirectory(consultant)).people.every((p) => p.annualSalary === null)).toBe(consultant.canViewCompensation === false);
    const staff = await getDirectory(employee);
    expect(staff.people.every((p) => p.annualSalary === null)).toBe(true);
    expect(staff.people.filter((p) => p.viewable).map((p) => p.id)).toEqual([employee.workerId]);
  });

  it("restricts employee profiles to self, managers and admins", async () => {
    expect(await getEmployeeProfile(employee.workerId!, employee)).not.toBeNull();
    expect(await getEmployeeProfile(employee.workerId!, manager)).not.toBeNull();
    expect(await getEmployeeProfile(employee.workerId!, outsider)).toBeNull();
    const profile = await getEmployeeProfile(employee.workerId!, consultant);
    expect(profile?.jobHistory.length).toBeGreaterThan(0);
  });

  it("routes PTO requests to the manager for approval", async () => {
    const id = await submitPtoRequest({ viewer: employee, workerId: employee.workerId!, ptoType: "vacation", startDate: "2030-03-04", endDate: "2030-03-08", note: "test" });
    created.push({ table: "pto_requests", id });
    await expect(submitPtoRequest({ viewer: employee, workerId: outsider.workerId!, ptoType: "vacation", startDate: "2030-03-04", endDate: "2030-03-05", note: "" })).rejects.toThrow(/yourself/);
    await expect(decidePtoRequest({ viewer: outsider, requestId: id, decision: "approved" })).rejects.toThrow(/manager/);
    await expect(decidePtoRequest({ viewer: employee, requestId: id, decision: "approved" })).rejects.toThrow(/manager/);
    const managerView = await getTimeOffDashboard(manager);
    expect(managerView.pending.find((r) => r.id === id)).toMatchObject({ days: 5, canDecide: true });
    await decidePtoRequest({ viewer: manager, requestId: id, decision: "approved" });
    await expect(decidePtoRequest({ viewer: manager, requestId: id, decision: "denied" })).rejects.toThrow(/already/);
  });

  it("tracks document acknowledgements", async () => {
    const library = await getDocumentLibrary(consultant);
    const handbook = library.documents.find((d) => d.title === "Employee handbook")!;
    await getPool().query("delete from document_acknowledgements where document_id = $1 and worker_id = $2", [handbook.id, outsider.workerId]);
    expect((await getDocumentLibrary(outsider)).pendingForMe.some((d) => d.id === handbook.id)).toBe(true);
    await acknowledgeDocument(handbook.id, outsider);
    await acknowledgeDocument(handbook.id, outsider);
    expect((await getDocumentLibrary(outsider)).pendingForMe.some((d) => d.id === handbook.id)).toBe(false);
    const detail = await getDocument(handbook.id, consultant);
    expect(detail?.outstanding.some((p) => p.id === outsider.workerId)).toBe(false);
    const template = library.documents.find((d) => d.category === "Template")!;
    expect(await getDocument(template.id, employee)).toBeNull();
  });

  it("creates checklists from templates and enforces task owners", async () => {
    const board = await getChecklistDashboard(consultant, "offboarding");
    const template = board.templates[0];
    const { id } = await startChecklist({ workerId: employee.workerId!, templateId: template.id, anchorDate: "2030-05-10", separationType: "voluntary_without_notice", createdBy: "test" });
    created.push({ table: "worker_checklists", id });
    const after = await getChecklistDashboard(consultant, "offboarding");
    const checklist = after.checklists.find((c) => c.id === id)!;
    expect(checklist.tasks).toHaveLength(template.itemCount);
    expect(checklist.finalPay?.dueDate).toBe("2030-05-13");
    const managerTask = checklist.tasks.find((t) => t.owner_role === "manager")!;
    const hrTask = checklist.tasks.find((t) => t.owner_role === "hr")!;
    await expect(setChecklistTaskDone({ taskId: hrTask.id, done: true, viewer: manager })).rejects.toThrow(/assigned/);
    await setChecklistTaskDone({ taskId: managerTask.id, done: true, viewer: manager });
    const managerBoard = await getChecklistDashboard(manager, "offboarding");
    expect(managerBoard.checklists.find((c) => c.id === id)?.done).toBe(1);
    expect((await getChecklistDashboard(outsider, "offboarding")).checklists.some((c) => c.id === id)).toBe(false);
  });

  it("evaluates compliance from headcount and records training", async () => {
    const before = await getComplianceCenter(consultant);
    expect(before.obligations.find((o) => o.code === "cobra")?.applicability).toBe("applies");
    expect(before.calendar.length).toBeGreaterThan(0);
    const target = before.harassment.find((h) => h.status === "overdue")!;
    await recordTraining({ workerId: target.workerId, courseCode: target.requiredCourse, courseName: "", completedOn: before.asOf, provider: "test" });
    const row = await getPool().query<{ id: string }>("select id from training_records where worker_id = $1 and provider = 'test'", [target.workerId]);
    created.push({ table: "training_records", id: row.rows[0].id });
    const after = await getComplianceCenter(consultant);
    expect(after.harassment.find((h) => h.workerId === target.workerId)?.status).toBe("current");
    await expect(recordTraining({ workerId: target.workerId, courseCode: "other", courseName: "", completedOn: before.asOf, provider: "" })).rejects.toThrow(/Name/);
  });

  it("keeps an ER case timeline and requires an outcome to close", async () => {
    const id = await openCase({ caseType: "complaint", subjectWorkerId: employee.workerId, reportedBy: "Test", summary: "Test complaint", priority: "high", assignedTo: "", createdBy: "test" });
    created.push({ table: "er_cases", id });
    await addCaseNote(id, "Tester", "Interviewed witness");
    await expect(updateCaseStatus({ caseId: id, status: "closed", outcome: "", author: "Tester" })).rejects.toThrow(/outcome/);
    await updateCaseStatus({ caseId: id, status: "closed", outcome: "Unsubstantiated", author: "Tester" });
    const detail = await getCaseDetail(id);
    expect(detail?.case_number).toMatch(/^ER-\d{4}-\d{3}$/);
    expect(detail?.status).toBe("closed");
    expect(detail?.notes).toHaveLength(2);
  });

  it("threads help-desk questions and notifies the other side", async () => {
    const id = await createHelpRequest({ viewer: manager, subject: "Test question", category: "policy", priority: "normal", body: "Can we do this?" });
    created.push({ table: "help_requests", id });
    expect((await getHelpRequests(consultant)).some((r) => r.id === id)).toBe(true);
    expect(await getHelpRequest(id, outsider)).toBeNull();
    await expect(replyToHelpRequest({ viewer: outsider, requestId: id, body: "hi", resolve: false })).rejects.toThrow(/not found/);
    await replyToHelpRequest({ viewer: consultant, requestId: id, body: "Yes.", resolve: false });
    const thread = await getHelpRequest(id, manager);
    expect(thread?.status).toBe("waiting_on_client");
    expect(thread?.messages.map((m) => m.from_consultant)).toEqual([false, true]);
    const outbox = await getPool().query("select to_email from outbox_messages where related_id = $1", [id]);
    expect(outbox.rows.map((r) => r.to_email)).toContain(manager.email);
    await getPool().query("delete from outbox_messages where related_id = $1", [id]);
  });

  it("builds a prioritized consultant dashboard and hides admin data from employees", async () => {
    const admin = await getDashboard(consultant);
    expect(admin.metrics.headcount).toBeGreaterThan(0);
    const rank = { overdue: 0, due: 1, action: 2 };
    const ranks = admin.focus.map((item) => rank[item.severity]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(admin.timeline.every((item, i, all) => i === 0 || all[i - 1].date <= item.date)).toBe(true);
    expect(admin.timeline.every((item) => item.date >= admin.asOf)).toBe(true);

    const mine = await getDashboard(employee);
    expect(mine.admin).toBe(false);
    expect(mine.metrics.activeCases).toBe(0);
    expect(mine.openSurveys).toEqual([]);
    expect(mine.focus.some((item) => item.area === "Compliance" || item.area === "Employee relations")).toBe(false);
  });
});
