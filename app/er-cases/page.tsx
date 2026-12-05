import Link from "next/link";
import { Badge } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { FormError } from "@/components/hr/FormError";
import { Card, Empty, buttonClass, inputClass, label } from "@/components/hr/ui";
import { openCaseAction } from "@/app/er-cases/actions";
import { requireRole } from "@/lib/auth/session";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { CASE_PRIORITIES, CASE_TYPES, caseTypeLabel, getCases } from "@/lib/server/erCases";

export const dynamic = "force-dynamic";

const priorityTone = { high: "red", medium: "yellow", low: "slate" } as const;

export default async function ErCasesPage({ searchParams }: { searchParams: Promise<{ status?: string; error?: string }> }) {
  const user = await requireRole("client_admin", "consultant");
  const { status = "active", error } = await searchParams;
  try {
    const data = await getCases({ status });
    return (
      <div>
        <PageHeader title="Employee relations" subtitle="Confidential log of complaints, investigations, corrective action, PIPs and accommodation requests. Visible to HR admins and Torrey Tools only." />
        <FormError message={error} />
        <div className="mb-4 flex gap-3 text-sm">
          {[["active", "Active"], ["closed", "Closed"], ["all", "All"]].map(([value, text]) => (
            <Link key={value} href={`/er-cases?status=${value}`} className={status === value ? "font-semibold text-brand-700" : "text-slate-600 underline"}>{text}</Link>
          ))}
        </div>
        <div className="mb-6 overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-3">Case</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Opened</th><th className="px-4 py-3">Priority</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Assigned</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.cases.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3"><Link href={`/er-cases/${c.id}`} className="font-medium text-brand-700 underline">{c.case_number}</Link><p className="max-w-xs truncate text-xs text-slate-500">{c.summary}</p></td>
                  <td className="px-4 py-3">{caseTypeLabel(c.case_type)}</td>
                  <td className="px-4 py-3">{c.subject_name ?? "—"}</td>
                  <td className="px-4 py-3">{c.opened_on}</td>
                  <td className="px-4 py-3"><Badge tone={priorityTone[c.priority as keyof typeof priorityTone]}>{label(c.priority)}</Badge></td>
                  <td className="px-4 py-3">{label(c.status)}</td>
                  <td className="px-4 py-3">{c.assigned_to ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.cases.length === 0 && <div className="p-4"><Empty>No cases.</Empty></div>}
        </div>
        <Card title="Open a case">
          <form action={openCaseAction} className="grid gap-2 sm:grid-cols-3">
            <select name="caseType" className={inputClass}>{CASE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
            <select name="subjectWorkerId" className={inputClass}>
              <option value="">Employee involved (optional)</option>
              {data.people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.department ? ` · ${p.department}` : ""}</option>)}
            </select>
            <select name="priority" defaultValue="medium" className={inputClass}>{CASE_PRIORITIES.map((p) => <option key={p} value={p}>{label(p)} priority</option>)}</select>
            <input name="reportedBy" placeholder="Reported by" className={inputClass} />
            <input name="assignedTo" placeholder="Assigned investigator" defaultValue={user.displayName ?? ""} className={`${inputClass} sm:col-span-2`} />
            <textarea name="summary" required rows={3} placeholder="Summary of the concern (facts only)" className={`${inputClass} sm:col-span-3`} />
            <button className={`${buttonClass} sm:col-span-3`}>Open case</button>
          </form>
        </Card>
      </div>
    );
  } catch (error) {
    if (isDatabaseRequiredError(error)) return <DatabaseNotice />;
    throw error;
  }
}
