"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { field, runOrRedirect } from "@/lib/hr/forms";
import { addCaseNote, openCase, updateCaseStatus } from "@/lib/server/erCases";

export async function openCaseAction(formData: FormData) {
  const user = await requireRole("client_admin", "consultant");
  let id = "";
  await runOrRedirect("/er-cases", async () => {
    id = await openCase({
      caseType: field(formData, "caseType"),
      subjectWorkerId: field(formData, "subjectWorkerId") || null,
      reportedBy: field(formData, "reportedBy"),
      summary: field(formData, "summary"),
      priority: field(formData, "priority"),
      assignedTo: field(formData, "assignedTo"),
      createdBy: user.displayName ?? user.email,
    });
  });
  revalidatePath("/er-cases");
  redirect(`/er-cases/${id}`);
}

export async function addCaseNoteAction(formData: FormData) {
  const user = await requireRole("client_admin", "consultant");
  const caseId = field(formData, "caseId");
  await runOrRedirect(`/er-cases/${caseId}`, () => addCaseNote(caseId, user.displayName ?? user.email, field(formData, "body")));
  revalidatePath(`/er-cases/${caseId}`);
}

export async function updateCaseStatusAction(formData: FormData) {
  const user = await requireRole("client_admin", "consultant");
  const caseId = field(formData, "caseId");
  await runOrRedirect(`/er-cases/${caseId}`, () => updateCaseStatus({ caseId, status: field(formData, "status"), outcome: field(formData, "outcome"), author: user.displayName ?? user.email }));
  revalidatePath(`/er-cases/${caseId}`);
  revalidatePath("/er-cases");
}
