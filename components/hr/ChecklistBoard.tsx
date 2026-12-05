import Link from "next/link";
import { Badge } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { FormError } from "@/components/hr/FormError";
import { Card, Empty, buttonClass, inputClass, label } from "@/components/hr/ui";
import { startChecklistAction, toggleChecklistTaskAction } from "@/app/onboarding/actions";
import type { CurrentUser } from "@/lib/auth/session-core";
import { SEPARATION_TYPES } from "@/lib/hr/offboarding";
import { getChecklistDashboard, type ChecklistKind } from "@/lib/server/checklists";
import { isDatabaseRequiredError } from "@/lib/server/common";

const copy = {
  onboarding: { title: "Onboarding", subtitle: "New-hire checklists: paperwork, I-9, new-hire reporting, notices, equipment and check-ins.", date: "Start date", start: "Start onboarding" },
  offboarding: { title: "Offboarding", subtitle: "Separation checklists with the final-pay deadline, required notices, COBRA and access removal.", date: "Last day", start: "Start offboarding" },
};

export async function ChecklistBoard({ user, kind, error }: { user: CurrentUser; kind: ChecklistKind; error?: string }) {
  const text = copy[kind];
  try {
    const data = await getChecklistDashboard(user, kind);
    const open = data.checklists.filter((c) => c.done < c.tasks.length);
    const complete = data.checklists.filter((c) => c.done === c.tasks.length);
    return (
      <div>
        <PageHeader title={text.title} subtitle={text.subtitle} />
        <FormError message={error} />
        {data.admin && (
          <details className="mb-6 rounded-lg border border-slate-200 bg-white p-4">
            <summary className="cursor-pointer font-semibold">{text.start}</summary>
            {data.templates.length === 0 ? <Empty>No active templates.</Empty> : (
              <form action={startChecklistAction} className="mt-4 flex flex-wrap items-end gap-2">
                <input type="hidden" name="kind" value={kind} />
                <select name="workerId" required className={inputClass}>
                  <option value="">Employee</option>
                  {data.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select name="templateId" required className={inputClass}>
                  {data.templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.itemCount} tasks)</option>)}
                </select>
                {kind === "offboarding" && (
                  <select name="separationType" required className={inputClass}>
                    <option value="">Separation type</option>
                    {SEPARATION_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                )}
                <label className="text-xs text-slate-500">{text.date}<input type="date" name="anchorDate" required className={`${inputClass} block`} /></label>
                <button className={buttonClass}>Create checklist</button>
              </form>
            )}
          </details>
        )}
        {open.length === 0 && <Empty>No open {kind} checklists.</Empty>}
        <div className="grid gap-6 lg:grid-cols-2">
          {open.map((c) => (
            <Card key={c.id} title={`${c.worker_name} · ${text.date.toLowerCase()} ${c.anchor_date}`} action={<span className="text-sm text-slate-500">{c.done}/{c.tasks.length} done</span>}>
              <p className="mb-2 text-xs text-slate-500"><Link href={`/employees/${c.worker_id}`} className="text-brand-700 underline">Employee record</Link> · {c.name}</p>
              {c.finalPay && (
                <p className="mb-3 rounded border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
                  Final pay: {c.finalPay.dueDate ? <strong>due {c.finalPay.dueDate}</strong> : "confirm the state rule"}. {c.finalPay.rule}
                </p>
              )}
              <div className="mb-3 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-brand-500" style={{ width: `${c.tasks.length ? (c.done / c.tasks.length) * 100 : 0}%` }} /></div>
              <ul className="divide-y divide-slate-100">
                {c.tasks.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
                    {t.canComplete ? (
                      <form action={toggleChecklistTaskAction}>
                        <input type="hidden" name="kind" value={kind} />
                        <input type="hidden" name="taskId" value={t.id} />
                        <input type="hidden" name="done" value={t.completed_at ? "false" : "true"} />
                        <button aria-label={t.completed_at ? `Reopen ${t.label}` : `Complete ${t.label}`} className={`h-5 w-5 rounded border ${t.completed_at ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-400"}`}>{t.completed_at ? "✓" : ""}</button>
                      </form>
                    ) : <span className={`h-5 w-5 rounded border ${t.completed_at ? "border-emerald-600 bg-emerald-600" : "border-slate-200"}`} />}
                    <span className={`flex-1 ${t.completed_at ? "text-slate-400 line-through" : ""}`}>{t.label}</span>
                    <Badge tone="slate">{label(t.owner_role === "it" ? "IT" : t.owner_role === "hr" ? "HR" : t.owner_role)}</Badge>
                    {t.due_date && <span className={`text-xs ${t.overdue ? "font-semibold text-rose-700" : "text-slate-500"}`}>{t.overdue ? "Overdue " : ""}{t.due_date}</span>}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
        {complete.length > 0 && (
          <div className="mt-6">
            <Card title="Completed">
              <ul className="text-sm">{complete.map((c) => <li key={c.id} className="py-1">{c.worker_name} · {c.anchor_date}</li>)}</ul>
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
