import Link from "next/link";
import { Badge } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { FormError } from "@/components/hr/FormError";
import { Card, Empty, Stat, buttonClass, inputClass, money } from "@/components/hr/ui";
import { recordTrainingAction, toggleComplianceItemAction } from "@/app/compliance/actions";
import { requireRole } from "@/lib/auth/session";
import { TRAINING_COURSES } from "@/lib/hr/training";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { getComplianceCenter } from "@/lib/server/compliance";

export const dynamic = "force-dynamic";

const applicabilityTone = { applies: "green", review: "yellow", not_applicable: "slate" } as const;
const applicabilityLabel = { applies: "Applies", review: "Review", not_applicable: "Not yet" } as const;
const trainingTone = { current: "green", due_soon: "yellow", overdue: "red" } as const;

export default async function CompliancePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireRole("client_admin", "consultant");
  const { error } = await searchParams;
  try {
    const data = await getComplianceCenter(user);
    const applies = data.obligations.filter((o) => o.applicability !== "not_applicable");
    const upcoming = data.calendar.filter((item) => !item.completedAt || item.dueDate >= data.asOf);
    const overdueTraining = data.harassment.filter((h) => h.status === "overdue");
    const states = Object.entries(data.profile.employeesByState).map(([state, count]) => `${state} ${count}`).join(", ");
    return (
      <div>
        <PageHeader title="Compliance center" subtitle={`Obligations triggered by your headcount (${data.profile.employees} employees${states ? `: ${states}` : ""}${data.profile.unknownStateEmployees ? `, ${data.profile.unknownStateEmployees} with no work state` : ""}).`} />
        <FormError message={error} />
        <div className="mb-6 grid gap-3 sm:grid-cols-4">
          <Stat label="Obligations that apply or need review" value={applies.length} />
          <Stat label="Overdue calendar items" value={data.calendar.filter((i) => i.overdue).length} tone={data.calendar.some((i) => i.overdue) ? "warn" : undefined} />
          <Stat label="Overdue harassment training" value={overdueTraining.length} tone={overdueTraining.length ? "warn" : undefined} />
          <Stat label="Exempt employees below salary minimum" value={data.exemptFindingCount} tone={data.exemptFindingCount ? "warn" : undefined} />
        </div>
        <p className="mb-6 rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          Screening based on current HRIS headcount and work state. Thresholds such as the 20-week tests, worksite radius and integrated-employer rules need consultant confirmation. Not legal advice.
          {data.profile.unknownStateEmployees > 0 && " Employees without a work state are counted as possibly California for training and leave screens."}
        </p>

        <Card title="Obligations">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-2 pr-4">Law</th><th className="pr-4">Threshold</th><th className="pr-4">Status</th><th>What it requires</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.obligations.map((o) => (
                  <tr key={o.code} className={o.applicability === "not_applicable" ? "text-slate-400" : ""}>
                    <td className="py-2 pr-4 align-top"><p className="font-medium">{o.law}</p><p className="text-xs">{o.jurisdiction}</p></td>
                    <td className="pr-4 align-top text-xs">{o.threshold}</td>
                    <td className="pr-4 align-top"><Badge tone={applicabilityTone[o.applicability]}>{applicabilityLabel[o.applicability]}</Badge></td>
                    <td className="align-top text-xs">{o.requirement} <span className="text-slate-400">({o.source})</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Card title="Filing and notice calendar (next 12 months)">
            {upcoming.length === 0 ? <Empty>No upcoming items.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {upcoming.map((item) => (
                  <li key={`${item.code}-${item.dueDate}`} className="flex items-start gap-3 py-2 text-sm">
                    <form action={toggleComplianceItemAction}>
                      <input type="hidden" name="code" value={item.code} />
                      <input type="hidden" name="dueDate" value={item.dueDate} />
                      <input type="hidden" name="done" value={item.completedAt ? "false" : "true"} />
                      <button aria-label={item.completedAt ? `Reopen ${item.title}` : `Mark ${item.title} done`} className={`mt-0.5 h-5 w-5 rounded border ${item.completedAt ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-400"}`}>{item.completedAt ? "✓" : ""}</button>
                    </form>
                    <div className="flex-1">
                      <p className={item.completedAt ? "text-slate-400 line-through" : "font-medium"}>{item.title}</p>
                      <p className="text-xs text-slate-500">{item.detail}{item.completedBy ? ` · done by ${item.completedBy}` : ""}</p>
                    </div>
                    <span className={`whitespace-nowrap text-xs ${item.overdue ? "font-semibold text-rose-700" : "text-slate-500"}`}>{item.overdue ? "Overdue " : ""}{item.estimated ? "~" : ""}{item.dueDate}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="space-y-6">
            <Card title="Exempt salary threshold check">
              {!data.showCompensation ? <Empty>{data.exemptFindingCount} finding(s). Compensation access is required to see names.</Empty>
                : data.exemptFindings.length === 0 ? <Empty>All exempt employees meet the salary minimum for their state.</Empty> : (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {data.exemptFindings.map((f) => (
                      <li key={f.workerId} className="py-2">
                        <Link className="font-medium text-brand-700 underline" href={`/employees/${f.workerId}`}>{f.name}</Link> ({f.state ?? "no state"}): {money(f.annualSalary)}, {money(f.shortfall)} below {money(f.minimum)}
                        <p className="text-xs text-slate-500">{f.basis}. Raise salary or reclassify as non-exempt.</p>
                      </li>
                    ))}
                  </ul>
                )}
            </Card>

            <Card title="Record training">
              <form action={recordTrainingAction} className="grid gap-2 sm:grid-cols-2">
                <select name="workerId" required className={`${inputClass} sm:col-span-2`}>
                  <option value="">Employee</option>
                  {data.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select name="courseCode" className={`${inputClass} sm:col-span-2`}>{TRAINING_COURSES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
                <input name="courseName" placeholder="Course name (for Other)" className={inputClass} />
                <input name="provider" placeholder="Provider" className={inputClass} />
                <label className="text-xs text-slate-500">Completed<input type="date" name="completedOn" required className={`${inputClass} block w-full`} /></label>
                <button className={`${buttonClass} self-end`}>Save</button>
              </form>
            </Card>
          </div>
        </div>

        {data.harassment.length > 0 && (
          <div className="mt-6">
            <Card title="California harassment prevention training (SB 1343)">
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-2">Employee</th><th>Course</th><th>Last completed</th><th>Due</th><th>Status</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.harassment.map((h) => (
                      <tr key={h.workerId}>
                        <td className="py-2"><Link className="text-brand-700 underline" href={`/employees/${h.workerId}`}>{h.name}</Link></td>
                        <td>{h.isSupervisor ? "Supervisor (2h)" : "Non-supervisor (1h)"}</td>
                        <td>{h.lastCompleted ?? "Never"}</td>
                        <td>{h.dueDate}</td>
                        <td><Badge tone={trainingTone[h.status]}>{h.status === "due_soon" ? "Due soon" : h.status === "overdue" ? "Overdue" : "Current"}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
