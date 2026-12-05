import Link from "next/link";
import { Badge, statusTone } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { FormError } from "@/components/hr/FormError";
import { Card, Empty, buttonClass, inputClass, label } from "@/components/hr/ui";
import { decidePtoAction, recordLeaveAction, returnFromLeaveAction, submitPtoAction } from "@/app/pto/actions";
import { requireUser } from "@/lib/auth/session";
import { isAdmin } from "@/lib/auth/permissions";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { getTimeOffDashboard, LEAVE_TYPES, PTO_TYPES } from "@/lib/server/timeOff";

export const dynamic = "force-dynamic";

export default async function PtoPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser("/pto");
  const { error } = await searchParams;
  const admin = isAdmin(user);
  try {
    const data = await getTimeOffDashboard(user);
    const activeLeaves = data.leaves.filter((row) => row.status !== "closed" && !row.actual_return_date);
    const review = data.eligibility.filter((row) => row.results.some((result) => result.status !== "not_eligible"));
    return (
      <div>
        <PageHeader title="Time Off" subtitle="Request PTO, approve your team's requests, and track leaves of absence." />
        <FormError message={error} />
        <div className="grid gap-6 lg:grid-cols-2">
          {(user.workerId || admin) && (
            <Card title="Request time off">
              <form action={submitPtoAction} className="grid gap-2 sm:grid-cols-2">
                {admin ? (
                  <select name="workerId" required className={`${inputClass} sm:col-span-2`} defaultValue={user.workerId ?? ""}>
                    <option value="">Employee</option>
                    {data.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                ) : <input type="hidden" name="workerId" value={user.workerId ?? ""} />}
                <select name="ptoType" className={inputClass}>{PTO_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
                <span />
                <label className="text-xs text-slate-500">Start<input type="date" name="startDate" required className={`${inputClass} block w-full`} /></label>
                <label className="text-xs text-slate-500">End<input type="date" name="endDate" required className={`${inputClass} block w-full`} /></label>
                <input name="note" placeholder="Note (optional)" className={`${inputClass} sm:col-span-2`} />
                <button className={`${buttonClass} sm:col-span-2`}>Submit request</button>
              </form>
              <p className="mt-2 text-xs text-slate-500">Days are counted as weekdays between the dates.</p>
            </Card>
          )}
          <Card title={`Needs approval (${data.pending.length})`}>
            {data.pending.length === 0 ? <Empty>Nothing waiting.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {data.pending.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <p className="text-sm font-medium">{r.name}</p>
                      <p className="text-xs text-slate-500">{label(r.pto_type)} · {r.start_date} → {r.end_date} ({r.days}d){r.note ? ` · ${r.note}` : ""}</p>
                    </div>
                    <div className="flex gap-2">
                      {r.canDecide && (["approved", "denied"] as const).map((decision) => (
                        <form key={decision} action={decidePtoAction}>
                          <input type="hidden" name="requestId" value={r.id} />
                          <input type="hidden" name="decision" value={decision} />
                          <button className={decision === "approved" ? buttonClass : "rounded border px-3 py-2 text-sm"}>{decision === "approved" ? "Approve" : "Deny"}</button>
                        </form>
                      ))}
                      {r.canCancel && (
                        <form action={decidePtoAction}>
                          <input type="hidden" name="requestId" value={r.id} />
                          <input type="hidden" name="decision" value="cancelled" />
                          <button className="rounded border px-3 py-2 text-sm">Cancel</button>
                        </form>
                      )}
                      {!r.canDecide && !r.canCancel && <Badge tone="yellow">Pending</Badge>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Card title="Leaves of absence">
            {data.leaves.length === 0 ? <Empty>No leaves on record.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {data.leaves.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <p><Link className="font-medium text-brand-700 underline" href={`/employees/${row.worker_id}`}>{row.name}</Link> · {label(row.leave_type)}{row.is_protected ? " (protected)" : ""}</p>
                      <p className="text-xs text-slate-500">{row.start_date} → {row.actual_return_date ?? `expected ${row.expected_return_date ?? "—"}`}{row.notes ? ` · ${row.notes}` : ""}</p>
                    </div>
                    {admin && activeLeaves.includes(row) ? (
                      <form action={returnFromLeaveAction} className="flex gap-1">
                        <input type="hidden" name="leaveId" value={row.id} />
                        <input type="date" name="returnDate" required className={inputClass} />
                        <button className="rounded border px-2 text-sm">Returned</button>
                      </form>
                    ) : <Badge tone={row.status === "closed" ? "slate" : "yellow"}>{row.status === "closed" ? "Closed" : "On leave"}</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {admin && (
            <Card title="Record a leave">
              <form action={recordLeaveAction} className="grid gap-2 sm:grid-cols-2">
                <select name="workerId" required className={`${inputClass} sm:col-span-2`}>
                  <option value="">Employee</option>
                  {data.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select name="leaveType" className={inputClass}>{LEAVE_TYPES.map((t) => <option key={t} value={t}>{t === "fmla" ? "FMLA / CFRA" : label(t)}</option>)}</select>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isProtected" defaultChecked /> Job-protected</label>
                <label className="text-xs text-slate-500">Start<input type="date" name="startDate" required className={`${inputClass} block w-full`} /></label>
                <label className="text-xs text-slate-500">Expected return<input type="date" name="expectedReturnDate" className={`${inputClass} block w-full`} /></label>
                <input name="notes" placeholder="Notes (certification, designation notice…)" className={`${inputClass} sm:col-span-2`} />
                <button className={`${buttonClass} sm:col-span-2`}>Record leave</button>
              </form>
              <p className="mt-2 text-xs text-slate-500">Send the eligibility notice within 5 business days of learning the leave may qualify (29 CFR 825.300).</p>
            </Card>
          )}
        </div>

        {admin && (
          <div className="mt-6">
            <Card title={`FMLA / CFRA eligibility screen (${review.length} eligible or need review)`}>
              {review.length === 0 ? <Empty>No one currently meets FMLA or CFRA eligibility screens.</Empty> : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-2">Employee</th><th>FMLA</th><th>CFRA</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {review.map((row) => (
                        <tr key={row.workerId}>
                          <td className="py-2"><Link className="text-brand-700 underline" href={`/employees/${row.workerId}`}>{row.name}</Link></td>
                          {(["FMLA", "CFRA"] as const).map((law) => {
                            const result = row.results.find((item) => item.law === law);
                            return <td key={law} title={result?.reasons.join("\n")}>{result ? <Badge tone={result.status === "eligible" ? "green" : result.status === "review" ? "yellow" : "slate"}>{label(result.status)}</Badge> : "—"}</td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        )}

        <div className="mt-6">
          <Card title="Recent decisions">
            {data.decided.length === 0 ? <Empty>No decided requests.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {data.decided.slice(0, 15).map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="text-sm font-medium">{r.name}</p>
                      <p className="text-xs text-slate-500">{label(r.pto_type)} · {r.start_date} → {r.end_date} ({r.days}d)</p>
                    </div>
                    <Badge tone={statusTone(label(r.status))}>{label(r.status)}</Badge>
                  </li>
                ))}
              </ul>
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
