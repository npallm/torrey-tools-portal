"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { field, runOrRedirect } from "@/lib/hr/forms";
import { createHelpRequest, replyToHelpRequest } from "@/lib/server/helpDesk";

export async function createHelpRequestAction(formData: FormData) {
  const user = await requireUser("/help-desk");
  let id = "";
  await runOrRedirect("/help-desk", async () => {
    id = await createHelpRequest({
      viewer: user,
      subject: field(formData, "subject"),
      category: field(formData, "category"),
      priority: field(formData, "priority"),
      body: field(formData, "body"),
    });
  });
  revalidatePath("/help-desk");
  redirect(`/help-desk/${id}`);
}

export async function replyHelpRequestAction(formData: FormData) {
  const user = await requireUser("/help-desk");
  const requestId = field(formData, "requestId");
  await runOrRedirect(`/help-desk/${requestId}`, () => replyToHelpRequest({
    viewer: user,
    requestId,
    body: field(formData, "body"),
    resolve: field(formData, "intent") === "resolve",
  }));
  revalidatePath(`/help-desk/${requestId}`);
  revalidatePath("/help-desk");
}
