import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, statusTone } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { Card, Empty, label, money } from "@/components/hr/ui";
import { requireUser } from "@/lib/auth/session";
import { leaveEligibility } from "@/lib/hr/leave";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { getEmployeeProfile, statusLabel, typeLabel } from "@/lib/server/people";

export const dynamic = "force-dynamic";

const eligibilityTone = { eligible: "green", not_eligible: "slate", review: "yellow" } as const;

export default async function EmployeeProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/employees/${id}`);
  try {
    const data = await getEmployeeProfile(id, user);
    if (!data) notFound();
    const { person } = data;
    const eligibility = leaveEligibility({
      asOf: data.asOf,
      employerEmployees: data.employerEmployees,
      serviceStart: person.hireDate,
      hoursLast12Months: data.hoursLast12Months,
      scheduledAnnualHours: person.scheduledWeeklyHours * 52,
      workState: person.workState,
    });
    const facts: [string, React.ReactNode][] = [
      ["Employee #", person.employeeNumber ?? "—"],
      ["Department", person.department ?? "—"],
      ["Manager", !person.managerId ? "—" : !data.managerViewable ? person.managerName : <Link className="text-brand-700 underline" href={`/employees/${person.managerId}`}>{person.managerName}</Link>],
      ["Location", `${person.location ?? "—"}${person.workState ? ` (${person.workState})` : ""}`],
      ["Type", `${typeLabel(person)} · ${person.flsaStatus === "exempt" ? "Exempt" : "Non-exempt"}`],
      ["Scheduled hours", `${person.scheduledWeeklyHours} / week`],
      ["Hire date", person.hireDate],
      ["Work email", person.workEmail ?? "—"],
    ];
    if (data.showCompensation) facts.push(["Annual salary", money(person.annualSalary)]);
    return (
      <div>
        <p className="mb-2 text-sm"><Link href="/employees" className="text-brand-700 underline">← Directory</Link></p>
        <PageHeader title={person.name} subtitle={person.title} />
        <div className="mb-6 flex items-center gap-2"><Badge tone={statusTone(statusLabel(person))}>{statusLabel(person)}</Badge></div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Employment">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {facts.map(([term, value]) => <div key={term}><dt className="text-xs text-slate-500">{term}</dt><dd>{value}</dd></div>)}
            </dl>
          </Card>
          <Card title="Leave eligibility screen">
            <ul className="space-y-3 text-sm">
              {eligibility.map((result) => (
                <li key={result.law}>
                  <p className="font-medium">{result.law} <Badge tone={eligibilityTone[result.status]}>{label(result.status)}</Badge></p>
                  <ul className="ml-4 list-disc text-xs text-slate-600">{result.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-500">Screening only. Confirm with the employee&apos;s actual hours and worksite headcount before designating leave.</p>
          </Card>
          <Card title="Job history">
            <ul className="divide-y divide-slate-100 text-sm">
              {data.jobHistory.map((row) => (
                <li key={`${row.effective_from}-${row.title}`} className="py-2">
                  <p className="font-medium">{row.title} · {row.department ?? "—"}</p>
                  <p className="text-xs text-slate-500">{row.effective_from} → {row.effective_to ?? "present"} · {label(row.change_reason)}{row.manager_name ? ` · reports to ${row.manager_name}` : ""}</p>
                </li>
              ))}
            </ul>
          </Card>
          {data.showCompensation && (
            <Card title="Compensation history">
              {data.compensation.length === 0 ? <Empty>No compensation records.</Empty> : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {data.compensation.map((row) => <li key={row.effectiveFrom} className="flex justify-between py-2"><span>{row.effectiveFrom} · {label(row.reason ?? "change")}</span><span className="font-medium">{money(row.annualSalary)}</span></li>)}
                </ul>
              )}
            </Card>
          )}
          <Card title="Time off and leave" action={<Link href="/pto" className="text-sm text-brand-700 underline">Time Off</Link>}>
            {data.leaves.length > 0 && (
              <ul className="mb-3 divide-y divide-slate-100 text-sm">
                {data.leaves.map((row) => <li key={row.id} className="py-2"><span className="font-medium">{label(row.leave_type)} leave</span>{row.is_protected ? " (protected)" : ""} · {row.start_date} → {row.actual_return_date ?? row.expected_return_date ?? "open"} · {label(row.status)}</li>)}
              </ul>
            )}
            {data.pto.length === 0 ? <Empty>No time-off requests.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {data.pto.slice(0, 8).map((row) => <li key={row.id} className="flex justify-between py-2"><span>{label(row.pto_type)} · {row.start_date} → {row.end_date} ({row.days}d)</span><Badge tone={statusTone(label(row.status))}>{label(row.status)}</Badge></li>)}
              </ul>
            )}
          </Card>
          <Card title="Required acknowledgements">
            {data.acknowledgements.length === 0 ? <Empty>No documents require acknowledgement.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {data.acknowledgements.map((row) => <li key={row.title} className="flex justify-between py-2"><span>{row.title}</span>{row.acknowledged_at ? <Badge tone="green">{row.acknowledged_at.toISOString().slice(0, 10)}</Badge> : <Badge tone="red">Outstanding</Badge>}</li>)}
              </ul>
            )}
          </Card>
          <Card title="Training">
            {data.training.length === 0 ? <Empty>No training on file.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {data.training.map((row) => <li key={`${row.course_name}-${row.completed_on}`} className="py-2"><p>{row.course_name}</p><p className="text-xs text-slate-500">Completed {row.completed_on}{row.expires_on ? ` · expires ${row.expires_on}` : ""}</p></li>)}
              </ul>
            )}
          </Card>
          <Card title="Checklists">
            {data.checklists.length === 0 ? <Empty>No onboarding or offboarding checklists.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {data.checklists.map((row) => <li key={row.id} className="flex justify-between py-2"><Link className="text-brand-700 underline" href={`/${row.kind}`}>{row.name}</Link><span>{row.done}/{row.total} done</span></li>)}
              </ul>
            )}
          </Card>
          {data.directReports.length > 0 && (
            <Card title={`Direct reports (${data.directReports.length})`}>
              <ul className="divide-y divide-slate-100 text-sm">
                {data.directReports.map((row) => <li key={row.id} className="py-2"><Link className="text-brand-700 underline" href={`/employees/${row.id}`}>{row.name}</Link> · {row.title}</li>)}
              </ul>
            </Card>
          )}
          <Card title="Emergency contacts">
            {data.emergencyContacts.length === 0 ? <Empty>None on file.</Empty> : (
              <ul className="text-sm">{data.emergencyContacts.map((row) => <li key={row.name}>{row.name}{row.relationship ? ` (${row.relationship})` : ""} · {row.phone ?? "—"}</li>)}</ul>
            )}
          </Card>
        </div>
      </div>
    );
  } catch (error) {
    if (isDatabaseRequiredError(error)) return <DatabaseNotice />;
    throw error;
  }
}
