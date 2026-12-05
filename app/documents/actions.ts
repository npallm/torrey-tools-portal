"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole, requireUser } from "@/lib/auth/session";
import { field, runOrRedirect } from "@/lib/hr/forms";
import { acknowledgeDocument, archiveDocument, saveDocument } from "@/lib/server/documents";

export async function createDocumentAction(formData: FormData) {
  const user = await requireRole("client_admin", "consultant");
  let id = "";
  await runOrRedirect("/documents", async () => {
    id = await saveDocument({
      title: field(formData, "title"),
      category: field(formData, "category"),
      description: field(formData, "description"),
      owner: field(formData, "owner"),
      url: field(formData, "url"),
      body: field(formData, "body"),
      requiresAcknowledgement: formData.get("requiresAcknowledgement") === "on",
      createdBy: user.displayName ?? user.email,
    });
  });
  revalidatePath("/documents");
  redirect(`/documents/${id}`);
}

export async function archiveDocumentAction(formData: FormData) {
  await requireRole("client_admin", "consultant");
  await archiveDocument(field(formData, "documentId"));
  revalidatePath("/documents");
  redirect("/documents");
}

export async function acknowledgeDocumentAction(formData: FormData) {
  const user = await requireUser("/documents");
  const documentId = field(formData, "documentId");
  await runOrRedirect(`/documents/${documentId}`, () => acknowledgeDocument(documentId, user));
  revalidatePath("/documents");
  revalidatePath(`/documents/${documentId}`);
}
