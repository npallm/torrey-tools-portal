import Link from "next/link";
import { Badge } from "@/components/Badge";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { PageHeader } from "@/components/PageHeader";
import { Card, Empty, Stat, label } from "@/components/hr/ui";
import { requireUser } from "@/lib/auth/session";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { getDashboard } from "@/lib/server/dashboard";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const user = await requireUser("/");
  try {
    const data = await getDashboard(user);
    const cards: { label: string; value: number; href: string; warn?: boolean }[] = [
      { label: "Employees", value: data.headcount, href: "/employees" },
      { label: "PTO awaiting your approval", value: data.pendingApprovals.length, href: "/pto" },
      { label: "Your open checklist tasks", value: data.myTaskCount, href: "/onboarding", warn: data.overdueTaskCount > 0 },
      { label: "Open help requests", value: data.openHelp.length, href: "/help-desk" },
    ];
    if (data.compliance) {
      cards.push(
        { label: "On leave", value: data.onLeave, href: "/pto" },
        { label: "Overdue compliance items", value: data.compliance.overdue.length, href: "/compliance", warn: data.compliance.overdue.length > 0 },
        { label: "Overdue harassment training", value: data.compliance.overdueTraining, href: "/compliance", warn: data.compliance.overdueTraining > 0 },
        { label: "Active ER cases", value: data.activeCases, href: "/er-cases" },
      );
    }
    return (
      <div>
        <PageHeader title="Dashboard" subtitle="What needs attention across your people operations." />
        {data.pendingAcknowledgements.length > 0 && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Please acknowledge: {data.pendingAcknowledgements.map((d, i) => <span key={d.id}>{i > 0 && ", "}<Link className="underline" href={`/documents/${d.id}`}>{d.title}</Link></span>)}
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((c) => <Stat key={c.label} label={c.label} value={c.value} href={c.href} tone={c.warn ? "warn" : undefined} />)}
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title="PTO awaiting approval">
            {data.pendingApprovals.length === 0 ? <Empty>Nothing pending.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {data.pendingApprovals.slice(0, 6).map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2">
                    <div><p className="text-sm font-medium">{r.name}</p><p className="text-xs text-slate-500">{label(r.pto_type)} · {r.start_date} → {r.end_date} ({r.days}d)</p></div>
                    <Link href="/pto" className="text-sm text-brand-700 underline">Review</Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Your checklist tasks">
            {data.myTasks.length === 0 ? <Empty>No open tasks.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {data.myTasks.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <div><Link href={`/${t.kind}`} className="font-medium text-brand-700 underline">{t.label}</Link><p className="text-xs text-slate-500">{t.workerName} · {t.kind}</p></div>
                    <span className={`whitespace-nowrap text-xs ${t.overdue ? "font-semibold text-rose-700" : "text-slate-500"}`}>{t.due_date}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {data.compliance && (
            <Card title="Compliance deadlines" action={<Link href="/compliance" className="text-sm text-brand-700 underline">Compliance center</Link>}>
              <ul className="divide-y divide-slate-100">
                {[...data.compliance.overdue, ...data.compliance.upcoming].map((i) => (
                  <li key={`${i.code}-${i.dueDate}`} className="flex items-center justify-between py-2 text-sm">
                    <span>{i.title}</span>
                    {i.overdue ? <Badge tone="red">Overdue {i.dueDate}</Badge> : <span className="text-xs text-slate-500">{i.dueDate}</span>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Help requests" action={<Link href="/help-desk" className="text-sm text-brand-700 underline">Ask Torrey Tools</Link>}>
            {data.openHelp.length === 0 ? <Empty>No open questions.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {data.openHelp.slice(0, 5).map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/help-desk/${r.id}`} className="text-brand-700 underline">{r.subject}</Link>
                    <Badge tone={r.status === "open" ? "yellow" : "blue"}>{r.status === "open" ? "Open" : "Answered"}</Badge>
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
