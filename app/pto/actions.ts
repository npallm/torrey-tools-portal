"use server";

import { revalidatePath } from "next/cache";
import { requireRole, requireUser } from "@/lib/auth/session";
import { field, runOrRedirect } from "@/lib/hr/forms";
import { decidePtoRequest, recordLeave, recordLeaveReturn, submitPtoRequest } from "@/lib/server/timeOff";

export async function submitPtoAction(formData: FormData) {
  const user = await requireUser("/pto");
  await runOrRedirect("/pto", () => submitPtoRequest({
    viewer: user,
    workerId: field(formData, "workerId") || user.workerId || "",
    ptoType: field(formData, "ptoType"),
    startDate: field(formData, "startDate"),
    endDate: field(formData, "endDate"),
    note: field(formData, "note"),
  }));
  revalidatePath("/pto");
}

export async function decidePtoAction(formData: FormData) {
  const user = await requireUser("/pto");
  const decision = field(formData, "decision");
  if (decision !== "approved" && decision !== "denied" && decision !== "cancelled") throw new Error("Invalid decision.");
  await runOrRedirect("/pto", () => decidePtoRequest({ viewer: user, requestId: field(formData, "requestId"), decision }));
  revalidatePath("/pto");
  revalidatePath("/");
}

export async function recordLeaveAction(formData: FormData) {
  await requireRole("client_admin", "consultant");
  await runOrRedirect("/pto", () => recordLeave({
    workerId: field(formData, "workerId"),
    leaveType: field(formData, "leaveType"),
    isProtected: formData.get("isProtected") === "on",
    startDate: field(formData, "startDate"),
    expectedReturnDate: field(formData, "expectedReturnDate") || null,
    notes: field(formData, "notes"),
  }));
  revalidatePath("/pto");
}

export async function returnFromLeaveAction(formData: FormData) {
  await requireRole("client_admin", "consultant");
  await runOrRedirect("/pto", () => recordLeaveReturn(field(formData, "leaveId"), field(formData, "returnDate")));
  revalidatePath("/pto");
}
