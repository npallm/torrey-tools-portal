"use server";

import { revalidatePath } from "next/cache";
import { requireRole, requireUser } from "@/lib/auth/session";
import { field, runOrRedirect } from "@/lib/hr/forms";
import { SEPARATION_TYPES, type SeparationType } from "@/lib/hr/offboarding";
import { setChecklistTaskDone, startChecklist } from "@/lib/server/checklists";

export async function startChecklistAction(formData: FormData) {
  const user = await requireRole("client_admin", "consultant");
  const back = field(formData, "kind") === "offboarding" ? "/offboarding" : "/onboarding";
  const separation = field(formData, "separationType");
  await runOrRedirect(back, () => startChecklist({
    workerId: field(formData, "workerId"),
    templateId: field(formData, "templateId"),
    anchorDate: field(formData, "anchorDate"),
    separationType: SEPARATION_TYPES.some((item) => item.value === separation) ? (separation as SeparationType) : null,
    createdBy: user.displayName ?? user.email,
  }));
  revalidatePath(back);
}

export async function toggleChecklistTaskAction(formData: FormData) {
  const user = await requireUser("/onboarding");
  const back = field(formData, "kind") === "offboarding" ? "/offboarding" : "/onboarding";
  await runOrRedirect(back, () => setChecklistTaskDone({ taskId: field(formData, "taskId"), done: formData.get("done") === "true", viewer: user }));
  revalidatePath(back);
}
