"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { field, runOrRedirect } from "@/lib/hr/forms";
import { recordTraining, setComplianceItemDone } from "@/lib/server/compliance";

export async function toggleComplianceItemAction(formData: FormData) {
  const user = await requireRole("client_admin", "consultant");
  await setComplianceItemDone({
    code: field(formData, "code"),
    dueDate: field(formData, "dueDate"),
    done: formData.get("done") === "true",
    completedBy: user.displayName ?? user.email,
  });
  revalidatePath("/compliance");
}

export async function recordTrainingAction(formData: FormData) {
  await requireRole("client_admin", "consultant");
  await runOrRedirect("/compliance", () => recordTraining({
    workerId: field(formData, "workerId"),
    courseCode: field(formData, "courseCode"),
    courseName: field(formData, "courseName"),
    completedOn: field(formData, "completedOn"),
    provider: field(formData, "provider"),
  }));
  revalidatePath("/compliance");
}
