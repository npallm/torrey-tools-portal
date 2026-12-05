import type { CurrentUser } from "@/lib/auth/session-core";
import { isAdmin } from "@/lib/auth/permissions";
import { getChecklistDashboard } from "./checklists";
import { getComplianceCenter } from "./compliance";
import { getDocumentLibrary } from "./documents";
import { getCases } from "./erCases";
import { getHelpRequests } from "./helpDesk";
import { getDirectory } from "./people";
import { getTimeOffDashboard } from "./timeOff";

export async function getDashboard(viewer: CurrentUser) {
  const admin = isAdmin(viewer);
  const [directory, timeOff, documents, onboarding, offboarding, help, compliance, cases] = await Promise.all([
    getDirectory(viewer),
    getTimeOffDashboard(viewer),
    getDocumentLibrary(viewer),
    getChecklistDashboard(viewer, "onboarding"),
    getChecklistDashboard(viewer, "offboarding"),
    getHelpRequests(viewer),
    admin ? getComplianceCenter(viewer) : Promise.resolve(null),
    admin ? getCases({ status: "active" }) : Promise.resolve(null),
  ]);
  const openTasks = (board: typeof onboarding) =>
    board.checklists.flatMap((c) => c.tasks.filter((t) => !t.completed_at && t.canComplete).map((t) => ({ ...t, workerName: c.worker_name, kind: board === onboarding ? "onboarding" : "offboarding" })));
  const myTasks = [...openTasks(onboarding), ...openTasks(offboarding)].sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  return {
    admin,
    headcount: directory.people.filter((p) => p.workerType === "employee").length,
    onLeave: directory.people.filter((p) => p.onLeave).length,
    pendingApprovals: timeOff.pending.filter((r) => r.canDecide),
    myPending: timeOff.pending.filter((r) => r.worker_id === viewer.workerId),
    pendingAcknowledgements: documents.pendingForMe,
    myTasks: myTasks.slice(0, 8),
    myTaskCount: myTasks.length,
    overdueTaskCount: myTasks.filter((t) => t.overdue).length,
    openHelp: help.filter((r) => r.status !== "resolved"),
    compliance: compliance && {
      overdue: compliance.calendar.filter((i) => i.overdue),
      upcoming: compliance.calendar.filter((i) => !i.completedAt && !i.overdue).slice(0, 5),
      overdueTraining: compliance.harassment.filter((h) => h.status === "overdue").length,
      exemptFindings: compliance.exemptFindingCount,
    },
    activeCases: cases?.cases.length ?? 0,
  };
}
