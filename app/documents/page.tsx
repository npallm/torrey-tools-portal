import Link from "next/link";
import { Badge } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { FormError } from "@/components/hr/FormError";
import { Card, buttonClass, inputClass } from "@/components/hr/ui";
import { createDocumentAction } from "@/app/documents/actions";
import { requireUser } from "@/lib/auth/session";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { DOCUMENT_CATEGORIES, getDocumentLibrary } from "@/lib/server/documents";

export const dynamic = "force-dynamic";

const categoryTone: Record<string, "blue" | "green" | "yellow" | "slate" | "red"> = {
  Policy: "blue",
  Handbook: "green",
  Form: "yellow",
  Template: "slate",
  Compliance: "red",
};

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser("/documents");
  const { error } = await searchParams;
  try {
    const data = await getDocumentLibrary(user);
    return (
      <div>
        <PageHeader title="Documents" subtitle="Policies, handbooks, forms and templates, with acknowledgement tracking." />
        <FormError message={error} />
        {data.pendingForMe.length > 0 && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            You have {data.pendingForMe.length} document{data.pendingForMe.length === 1 ? "" : "s"} to acknowledge:{" "}
            {data.pendingForMe.map((d, i) => <span key={d.id}>{i > 0 && ", "}<Link className="underline" href={`/documents/${d.id}`}>{d.title}</Link></span>)}
          </div>
        )}
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Document</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Updated</th>
                <th className="px-4 py-3">Acknowledgement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.documents.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link href={`/documents/${d.id}`} className="font-medium text-brand-700 underline">{d.title}</Link>
                    {d.description && <p className="text-xs text-slate-500">{d.description}</p>}
                  </td>
                  <td className="px-4 py-3"><Badge tone={categoryTone[d.category] ?? "slate"}>{d.category}</Badge></td>
                  <td className="px-4 py-3">{d.owner ?? "—"}</td>
                  <td className="px-4 py-3">{d.updatedAt}</td>
                  <td className="px-4 py-3">
                    {!d.requiresAcknowledgement ? <span className="text-slate-400">Not required</span>
                      : data.admin ? <span>{d.ackCount}/{d.audience} acknowledged</span>
                      : d.acknowledgedByMe ? <Badge tone="green">Acknowledged</Badge> : <Badge tone="red">Action needed</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data.admin && (
          <div className="mt-6">
            <Card title="Add a document">
              <form action={createDocumentAction} className="grid gap-2 sm:grid-cols-2">
                <input name="title" required placeholder="Title" className={inputClass} />
                <select name="category" className={inputClass}>{DOCUMENT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
                <input name="description" placeholder="Short description" className={inputClass} />
                <input name="owner" placeholder="Owner (e.g. People team)" className={inputClass} />
                <input name="url" type="url" placeholder="Link (https://…), optional" className={`${inputClass} sm:col-span-2`} />
                <textarea name="body" rows={5} placeholder="Policy text, optional" className={`${inputClass} sm:col-span-2`} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requiresAcknowledgement" /> Employees must acknowledge</label>
                <button className={buttonClass}>Add document</button>
              </form>
            </Card>
          </div>
        )}
      </div>
    );
  } catch (error) {
    if (isDatabaseRequiredError(error)) return <DatabaseNotice />;
    throw error;
  }
}
