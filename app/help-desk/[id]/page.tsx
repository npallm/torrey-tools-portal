import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { FormError } from "@/components/hr/FormError";
import { buttonClass, inputClass } from "@/components/hr/ui";
import { replyHelpRequestAction } from "@/app/help-desk/actions";
import { requireUser } from "@/lib/auth/session";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { getHelpRequest, helpCategoryLabel } from "@/lib/server/helpDesk";

export const dynamic = "force-dynamic";

export default async function HelpRequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const user = await requireUser(`/help-desk/${id}`);
  try {
    const request = await getHelpRequest(id, user);
    if (!request) notFound();
    return (
      <div className="max-w-3xl">
        <p className="mb-2 text-sm"><Link href="/help-desk" className="text-brand-700 underline">← Ask Torrey Tools</Link></p>
        <PageHeader title={request.subject} subtitle={`${helpCategoryLabel(request.category)} · asked by ${request.requester} on ${request.created_at.toISOString().slice(0, 10)}`} />
        <FormError message={error} />
        <div className="mb-4 flex gap-2">
          {request.priority === "urgent" && <Badge tone="red">Urgent</Badge>}
          <Badge tone={request.status === "resolved" ? "green" : "yellow"}>{request.status === "resolved" ? "Resolved" : request.status === "waiting_on_client" ? "Answered" : "Waiting on Torrey Tools"}</Badge>
        </div>
        <ol className="space-y-3">
          {request.messages.map((m) => (
            <li key={m.id} className={`rounded-lg border p-4 text-sm ${m.from_consultant ? "border-brand-500 bg-brand-50" : "border-slate-200 bg-white"}`}>
              <p className="mb-1 text-xs text-slate-500">{m.author_name}{m.from_consultant ? " · Torrey Tools" : ""} · {m.created_at.toISOString().slice(0, 16).replace("T", " ")}</p>
              <p className="whitespace-pre-wrap">{m.body}</p>
            </li>
          ))}
        </ol>
        <form action={replyHelpRequestAction} className="mt-4 flex flex-col gap-2">
          <input type="hidden" name="requestId" value={request.id} />
          <textarea name="body" rows={4} placeholder={request.status === "resolved" ? "Reply to reopen" : "Reply"} className={inputClass} />
          <div className="flex gap-2">
            <button name="intent" value="reply" className={buttonClass}>Send reply</button>
            {request.status !== "resolved" && <button name="intent" value="resolve" className="rounded border px-3 py-2 text-sm">Mark resolved</button>}
          </div>
        </form>
      </div>
    );
  } catch (error) {
    if (isDatabaseRequiredError(error)) return <DatabaseNotice />;
    throw error;
  }
}
