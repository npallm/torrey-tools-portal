import Link from "next/link";
import { Badge, statusTone } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { inputClass, buttonClass, money } from "@/components/hr/ui";
import { requireUser } from "@/lib/auth/session";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { getDirectory, statusLabel, typeLabel } from "@/lib/server/people";

export const dynamic = "force-dynamic";

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<{ q?: string; department?: string; type?: string }> }) {
  const user = await requireUser("/employees");
  const { q = "", department = "", type = "" } = await searchParams;
  try {
    const data = await getDirectory(user);
    const needle = q.trim().toLowerCase();
    const departments = [...new Set(data.people.map((p) => p.department).filter((d): d is string => !!d))].sort();
    const rows = data.people.filter((p) =>
      (!needle || `${p.name} ${p.title} ${p.workEmail ?? ""} ${p.employeeNumber ?? ""}`.toLowerCase().includes(needle))
      && (!department || p.department === department)
      && (!type || typeLabel(p) === type));
    return (
      <div>
        <PageHeader title="Employee Directory" subtitle={`${data.people.length} active people. Open a record for job, leave, training and document history.`} />
        <form className="mb-4 flex flex-wrap gap-2">
          <input name="q" defaultValue={q} placeholder="Search name, title, email" className={`${inputClass} w-64`} />
          <select name="department" defaultValue={department} className={inputClass}>
            <option value="">All departments</option>
            {departments.map((d) => <option key={d}>{d}</option>)}
          </select>
          <select name="type" defaultValue={type} className={inputClass}>
            <option value="">All types</option>
            {["Full-time", "Part-time", "Temporary", "Intern", "Contractor"].map((t) => <option key={t}>{t}</option>)}
          </select>
          <button className={buttonClass}>Filter</button>
        </form>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Start date</th>
                <th className="px-4 py-3">Manager</th>
                {data.showCompensation && <th className="px-4 py-3">Salary</th>}
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    {p.viewable ? <Link href={`/employees/${p.id}`} className="font-medium text-brand-700 underline">{p.name}</Link> : <p className="font-medium">{p.name}</p>}
                    <p className="text-xs text-slate-500">{p.workEmail}</p>
                  </td>
                  <td className="px-4 py-3">{p.title}</td>
                  <td className="px-4 py-3">{p.department ?? "—"}</td>
                  <td className="px-4 py-3">{typeLabel(p)} · {p.flsaStatus === "exempt" ? "Exempt" : "Non-exempt"}</td>
                  <td className="px-4 py-3">{p.location ?? "—"}{p.workState ? ` (${p.workState})` : ""}</td>
                  <td className="px-4 py-3">{p.hireDate}</td>
                  <td className="px-4 py-3">{p.managerName ?? "—"}</td>
                  {data.showCompensation && <td className="px-4 py-3">{money(p.annualSalary)}</td>}
                  <td className="px-4 py-3"><Badge tone={statusTone(statusLabel(p))}>{statusLabel(p)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="p-4 text-sm text-slate-500">No one matches these filters.</p>}
        </div>
      </div>
    );
  } catch (error) {
    if (isDatabaseRequiredError(error)) return <DatabaseNotice />;
    throw error;
  }
}
