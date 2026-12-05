import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { FormError } from "@/components/hr/FormError";
import { Card, Empty, buttonClass, inputClass, label } from "@/components/hr/ui";
import { addCaseNoteAction, updateCaseStatusAction } from "@/app/er-cases/actions";
import { requireRole } from "@/lib/auth/session";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { CASE_STATUSES, caseTypeLabel, getCaseDetail } from "@/lib/server/erCases";

export const dynamic = "force-dynamic";

const priorityTone = { high: "red", medium: "yellow", low: "slate" } as const;

export default async function ErCasePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  await requireRole("client_admin", "consultant");
  try {
    const data = await getCaseDetail(id);
    if (!data) notFound();
    return (
      <div>
        <p className="mb-2 text-sm"><Link href="/er-cases" className="text-brand-700 underline">← Employee relations</Link></p>
        <PageHeader title={`${data.case_number} · ${caseTypeLabel(data.case_type)}`} subtitle={`Opened ${data.opened_on}${data.closed_on ? ` · closed ${data.closed_on}` : ""}`} />
        <FormError message={error} />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card title="Summary">
              <p className="whitespace-pre-wrap text-sm">{data.summary}</p>
              {data.outcome && <p className="mt-3 rounded bg-slate-50 p-2 text-sm"><strong>Outcome:</strong> {data.outcome}</p>}
            </Card>
            <Card title="Timeline">
              {data.notes.length === 0 ? <Empty>No notes yet.</Empty> : (
                <ol className="space-y-3">
                  {data.notes.map((n) => (
                    <li key={n.id} className="border-l-2 border-brand-500 pl-3 text-sm">
                      <p className="text-xs text-slate-500">{n.created_at.toISOString().slice(0, 16).replace("T", " ")} · {n.author}</p>
                      <p className="whitespace-pre-wrap">{n.body}</p>
                    </li>
                  ))}
                </ol>
              )}
              <form action={addCaseNoteAction} className="mt-4 flex flex-col gap-2">
                <input type="hidden" name="caseId" value={data.id} />
                <textarea name="body" required rows={3} placeholder="Interview notes, evidence reviewed, decisions…" className={inputClass} />
                <button className={`${buttonClass} self-start`}>Add note</button>
              </form>
            </Card>
          </div>
          <div className="space-y-6">
            <Card title="Details">
              <dl className="space-y-2 text-sm">
                <div><dt className="text-xs text-slate-500">Employee</dt><dd>{data.subject_worker_id ? <Link className="text-brand-700 underline" href={`/employees/${data.subject_worker_id}`}>{data.subject_name}</Link> : "—"}</dd></div>
                <div><dt className="text-xs text-slate-500">Reported by</dt><dd>{data.reported_by ?? "—"}</dd></div>
                <div><dt className="text-xs text-slate-500">Assigned</dt><dd>{data.assigned_to ?? "—"}</dd></div>
                <div><dt className="text-xs text-slate-500">Priority</dt><dd><Badge tone={priorityTone[data.priority as keyof typeof priorityTone]}>{label(data.priority)}</Badge></dd></div>
                <div><dt className="text-xs text-slate-500">Status</dt><dd>{label(data.status)}</dd></div>
              </dl>
            </Card>
            <Card title="Update status">
              <form action={updateCaseStatusAction} className="flex flex-col gap-2">
                <input type="hidden" name="caseId" value={data.id} />
                <select name="status" defaultValue={data.status} className={inputClass}>{CASE_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
                <textarea name="outcome" rows={2} placeholder="Outcome (required to close)" className={inputClass} />
                <button className={buttonClass}>Update</button>
              </form>
              <p className="mt-3 text-xs text-slate-500">Keep notes factual. Retaliation against anyone who reports or participates is prohibited.</p>
            </Card>
          </div>
        </div>
      </div>
    );
  } catch (error) {
    if (isDatabaseRequiredError(error)) return <DatabaseNotice />;
    throw error;
  }
}
