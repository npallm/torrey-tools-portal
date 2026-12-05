import type { CurrentUser } from "@/lib/auth/session-core";
import { isAdmin } from "@/lib/auth/permissions";
import { addDays } from "@/lib/hr/dates";
import { getChecklistDashboard } from "./checklists";
import { today } from "./common";
import { getComplianceCenter } from "./compliance";
import { getDocumentLibrary } from "./documents";
import { getCases } from "./erCases";
import { getHelpRequests } from "./helpDesk";
import { getDirectory } from "./people";
import { getSurveys } from "./surveys";
import { getTimeOffDashboard } from "./timeOff";

export type FocusSeverity = "overdue" | "due" | "action";
export type FocusItem = { key: string; area: string; title: string; detail: string; href: string; due: string | null; severity: FocusSeverity };
export type TimelineItem = { key: string; date: string; area: string; title: string; href: string };

const severityRank: Record<FocusSeverity, number> = { overdue: 0, due: 1, action: 2 };

export function sortFocus(items: FocusItem[]): FocusItem[] {
  return [...items].sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.title.localeCompare(b.title));
}

export async function getDashboard(viewer: CurrentUser) {
  const admin = isAdmin(viewer);
  const [directory, timeOff, documents, onboarding, offboarding, help, compliance, cases, surveys] = await Promise.all([
    getDirectory(viewer),
    getTimeOffDashboard(viewer),
    getDocumentLibrary(viewer),
    getChecklistDashboard(viewer, "onboarding"),
    getChecklistDashboard(viewer, "offboarding"),
    getHelpRequests(viewer),
    admin ? getComplianceCenter(viewer) : Promise.resolve(null),
    admin ? getCases({ status: "active" }) : Promise.resolve(null),
    admin ? getSurveys() : Promise.resolve([]),
  ]);
  const asOf = today();
  const soon = addDays(asOf, 7);
  const horizon = addDays(asOf, 30);
  const boards = [{ kind: "onboarding" as const, board: onboarding }, { kind: "offboarding" as const, board: offboarding }];
  const myTasks = boards
    .flatMap(({ kind, board }) => board.checklists.flatMap((c) => c.tasks.filter((t) => !t.completed_at && t.canComplete).map((t) => ({ ...t, workerName: c.worker_name, kind }))))
    .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  const openHelp = help.filter((r) => r.status !== "resolved");
  const pendingApprovals = timeOff.pending.filter((r) => r.canDecide);

  const focus: FocusItem[] = [];
  const overdueFilings = (compliance?.calendar ?? []).filter((item) => !item.completedAt && item.overdue);
  if (overdueFilings.length > 2) {
    focus.push({ key: "c-overdue", area: "Compliance", title: `${overdueFilings.length} compliance filings overdue`, detail: `Oldest: ${overdueFilings[0].title}`, href: "/compliance", due: overdueFilings[0].dueDate, severity: "overdue" });
  } else {
    for (const item of overdueFilings) focus.push({ key: `c-${item.code}-${item.dueDate}`, area: "Compliance", title: item.title, detail: "Filing or notice past due", href: "/compliance", due: item.dueDate, severity: "overdue" });
  }
  for (const item of compliance?.calendar ?? []) {
    if (item.completedAt || item.overdue) continue;
    if (item.dueDate <= horizon) focus.push({ key: `c-${item.code}-${item.dueDate}`, area: "Compliance", title: item.title, detail: "Filing or notice due", href: "/compliance", due: item.dueDate, severity: item.dueDate <= soon ? "due" : "action" });
  }
  const overdueTraining = compliance?.harassment.filter((h) => h.status === "overdue").length ?? 0;
  if (overdueTraining) focus.push({ key: "training", area: "Compliance", title: `${overdueTraining} harassment trainings overdue`, detail: "Schedule CA harassment-prevention training", href: "/compliance", due: null, severity: "overdue" });
  if (compliance?.exemptFindingCount) focus.push({ key: "exempt", area: "Compliance", title: `${compliance.exemptFindingCount} exempt salaries below threshold`, detail: "Review FLSA classification or pay", href: "/compliance", due: null, severity: "action" });
  for (const t of myTasks) {
    if (!t.due_date || t.due_date > soon) continue;
    focus.push({ key: `t-${t.id}`, area: t.kind === "onboarding" ? "Onboarding" : "Offboarding", title: t.label, detail: t.workerName, href: `/${t.kind}`, due: t.due_date, severity: t.overdue ? "overdue" : "due" });
  }
  for (const r of pendingApprovals) focus.push({ key: `p-${r.id}`, area: "Time off", title: `Approve ${r.name}'s ${r.pto_type} request`, detail: `${r.start_date} → ${r.end_date} · ${r.days}d`, href: "/pto", due: r.start_date, severity: r.start_date < asOf ? "overdue" : r.start_date <= soon ? "due" : "action" });
  for (const r of openHelp) {
    const consultantTurn = viewer.role === "consultant" && r.status === "open";
    const requesterTurn = r.requested_by === viewer.id && r.status === "waiting_on_client";
    if (!consultantTurn && !requesterTurn) continue;
    focus.push({ key: `h-${r.id}`, area: "Help desk", title: r.subject, detail: consultantTurn ? `${r.requester} is waiting for a reply` : "Torrey Tools replied — your turn", href: `/help-desk/${r.id}`, due: null, severity: r.priority === "urgent" ? "overdue" : "action" });
  }
  for (const c of cases?.cases ?? []) {
    if (c.status !== "action_pending" && c.priority !== "high") continue;
    focus.push({ key: `e-${c.id}`, area: "Employee relations", title: `${c.case_number} · ${c.subject_name ?? "No subject"}`, detail: c.status === "action_pending" ? "Action pending" : "High priority", href: `/er-cases/${c.id}`, due: null, severity: c.status === "action_pending" ? "due" : "action" });
  }
  for (const d of documents.pendingForMe) focus.push({ key: `d-${d.id}`, area: "Documents", title: `Acknowledge ${d.title}`, detail: "Required for you", href: `/documents/${d.id}`, due: null, severity: "action" });

  const timeline: TimelineItem[] = [];
  for (const item of compliance?.calendar ?? []) {
    if (!item.completedAt && !item.overdue && item.dueDate <= horizon) timeline.push({ key: `c-${item.code}-${item.dueDate}`, date: item.dueDate, area: "Compliance", title: item.title, href: "/compliance" });
  }
  for (const { kind, board } of boards) {
    for (const c of board.checklists) {
      if (c.anchor_date >= asOf && c.anchor_date <= horizon) timeline.push({ key: `k-${c.id}`, date: c.anchor_date, area: kind === "onboarding" ? "Start date" : "Last day", title: c.worker_name, href: `/${kind}` });
      if (c.finalPay?.dueDate && c.finalPay.dueDate >= asOf && c.finalPay.dueDate <= horizon && c.done < c.tasks.length) timeline.push({ key: `f-${c.id}`, date: c.finalPay.dueDate, area: "Final pay", title: c.worker_name, href: "/offboarding" });
    }
  }
  for (const l of timeOff.leaves) {
    if (l.status === "approved" && !l.actual_return_date && l.expected_return_date && l.expected_return_date >= asOf && l.expected_return_date <= horizon) timeline.push({ key: `l-${l.id}`, date: l.expected_return_date, area: "Return from leave", title: l.name, href: "/pto" });
  }
  for (const s of surveys) {
    if (s.status === "open" && s.closesAt && s.closesAt <= horizon) timeline.push({ key: `s-${s.id}`, date: s.closesAt, area: "Survey closes", title: s.title, href: `/surveys/${s.id}` });
  }
  timeline.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));

  const activeChecklists = (board: typeof onboarding) => board.checklists.filter((c) => c.done < c.tasks.length).length;
  return {
    admin,
    asOf,
    focus: sortFocus(focus),
    timeline: timeline.slice(0, 10),
    metrics: {
      headcount: directory.people.filter((p) => p.workerType === "employee").length,
      onLeave: directory.people.filter((p) => p.onLeave).length,
      onboarding: activeChecklists(onboarding),
      offboarding: activeChecklists(offboarding),
      activeCases: cases?.cases.length ?? 0,
      openHelp: openHelp.length,
    },
    openSurveys: surveys.filter((s) => s.status === "open").map((s) => ({ id: s.id, title: s.title, responseRate: s.responseRate, closesAt: s.closesAt })),
    myTimeOff: timeOff.pending.filter((r) => r.worker_id === viewer.workerId),
  };
}
