import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { FormError } from "@/components/hr/FormError";
import { Card, Empty, buttonClass } from "@/components/hr/ui";
import { acknowledgeDocumentAction, archiveDocumentAction } from "@/app/documents/actions";
import { requireUser } from "@/lib/auth/session";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { getDocument } from "@/lib/server/documents";

export const dynamic = "force-dynamic";

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const user = await requireUser(`/documents/${id}`);
  try {
    const data = await getDocument(id, user);
    if (!data) notFound();
    const { document } = data;
    return (
      <div>
        <p className="mb-2 text-sm"><Link href="/documents" className="text-brand-700 underline">← Documents</Link></p>
        <PageHeader title={document.title} subtitle={`${document.category}${document.owner ? ` · ${document.owner}` : ""} · updated ${document.updated_at.toISOString().slice(0, 10)}`} />
        <FormError message={error} />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card title="Document">
              {document.description && <p className="mb-3 text-sm text-slate-600">{document.description}</p>}
              {document.url && <p className="mb-3 text-sm"><a href={document.url} target="_blank" rel="noreferrer" className="text-brand-700 underline">Open {document.url}</a></p>}
              {document.body ? <div className="whitespace-pre-wrap text-sm leading-6">{document.body}</div> : !document.url && <Empty>No content attached yet.</Empty>}
              {document.requires_acknowledgement && data.canAcknowledge && (
                <div className="mt-5 border-t pt-4">
                  {document.acknowledged_at
                    ? <Badge tone="green">You acknowledged this on {document.acknowledged_at.toISOString().slice(0, 10)}</Badge>
                    : (
                      <form action={acknowledgeDocumentAction} className="flex items-center gap-3">
                        <input type="hidden" name="documentId" value={document.id} />
                        <label className="flex items-center gap-2 text-sm"><input type="checkbox" required /> I have read and understand this document.</label>
                        <button className={buttonClass}>Acknowledge</button>
                      </form>
                    )}
                </div>
              )}
            </Card>
          </div>
          {data.admin && (
            <div className="space-y-6">
              {document.requires_acknowledgement && (
                <Card title={`Outstanding (${data.outstanding.length})`}>
                  {data.outstanding.length === 0 ? <Empty>Everyone has acknowledged.</Empty> : (
                    <ul className="max-h-72 overflow-y-auto text-sm">{data.outstanding.map((p) => <li key={p.id} className="py-1"><Link className="text-brand-700 underline" href={`/employees/${p.id}`}>{p.name}</Link> <span className="text-xs text-slate-500">{p.department}</span></li>)}</ul>
                  )}
                  <p className="mt-3 text-xs text-slate-500">{data.acknowledged.length} acknowledged.</p>
                </Card>
              )}
              <form action={archiveDocumentAction}>
                <input type="hidden" name="documentId" value={document.id} />
                <button className="rounded border border-rose-300 px-3 py-2 text-sm text-rose-700">Archive document</button>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  } catch (error) {
    if (isDatabaseRequiredError(error)) return <DatabaseNotice />;
    throw error;
  }
}
