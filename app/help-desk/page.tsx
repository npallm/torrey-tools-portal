import Link from "next/link";
import { Badge } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { FormError } from "@/components/hr/FormError";
import { Card, Empty, buttonClass, inputClass } from "@/components/hr/ui";
import { createHelpRequestAction } from "@/app/help-desk/actions";
import { requireUser } from "@/lib/auth/session";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { getHelpRequests, HELP_CATEGORIES, helpCategoryLabel } from "@/lib/server/helpDesk";

export const dynamic = "force-dynamic";

const statusText = { open: "Open", waiting_on_client: "Answered", resolved: "Resolved" } as Record<string, string>;

export default async function HelpDeskPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser("/help-desk");
  const { error } = await searchParams;
  try {
    const requests = await getHelpRequests(user);
    return (
      <div>
        <PageHeader title="Ask Torrey Tools" subtitle="Send HR questions to your consultant and keep the answers on file." />
        <FormError message={error} />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card title={user.role === "consultant" ? "All requests" : "Your requests"}>
              {requests.length === 0 ? <Empty>No requests yet.</Empty> : (
                <ul className="divide-y divide-slate-100">
                  {requests.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                      <div>
                        <Link href={`/help-desk/${r.id}`} className="font-medium text-brand-700 underline">{r.subject}</Link>
                        <p className="text-xs text-slate-500">{helpCategoryLabel(r.category)} · {r.requester} · updated {r.updated_at.toISOString().slice(0, 10)} · {r.messageCount} message{r.messageCount === 1 ? "" : "s"}</p>
                      </div>
                      <div className="flex gap-2">
                        {r.priority === "urgent" && <Badge tone="red">Urgent</Badge>}
                        <Badge tone={r.status === "resolved" ? "green" : r.status === "open" ? "yellow" : "blue"}>{statusText[r.status]}</Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          {user.role !== "consultant" && (
            <Card title="Ask a question">
              <form action={createHelpRequestAction} className="flex flex-col gap-2">
                <input name="subject" required placeholder="Subject" className={inputClass} />
                <select name="category" className={inputClass}>{HELP_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
                <textarea name="body" required rows={6} placeholder="What happened and what do you need to decide? Avoid medical details." className={inputClass} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="priority" value="urgent" /> Urgent (termination, safety, agency notice)</label>
                <button className={buttonClass}>Send to Torrey Tools</button>
              </form>
            </Card>
          )}
        </div>
      </div>
    );
  } catch (error) {
    if (isDatabaseRequiredError(error)) return <DatabaseNotice />;
    throw error;
  }
}
