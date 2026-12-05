import Link from "next/link";
import { DatabaseNotice } from "@/components/DatabaseNotice";
import { requireUser } from "@/lib/auth/session";
import { isDatabaseRequiredError } from "@/lib/server/common";
import { getDashboard, type FocusSeverity } from "@/lib/server/dashboard";

export const dynamic = "force-dynamic";

const severityStyle: Record<FocusSeverity, { dot: string; label: string }> = {
  overdue: { dot: "bg-rose-500", label: "Overdue" },
  due: { dot: "bg-amber-400", label: "Due soon" },
  action: { dot: "bg-sky-400", label: "To do" },
};

function shortDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function Panel({ title, href, linkLabel, children }: { title: string; href?: string; linkLabel?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {href && <Link href={href} className="text-xs font-medium text-brand-700 hover:underline">{linkLabel ?? "View all"}</Link>}
      </div>
      {children}
    </section>
  );
}

export default async function Dashboard() {
  const user = await requireUser("/");
  try {
    const data = await getDashboard(user);
    const first = (user.displayName ?? user.email).split(/[ @]/)[0];
    const asOfLabel = new Date(`${data.asOf}T00:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    const overdue = data.focus.filter((item) => item.severity === "overdue").length;
    const metrics = [
      { label: "Employees", value: data.metrics.headcount, href: "/employees" },
      { label: "On leave", value: data.metrics.onLeave, href: "/pto" },
      { label: "Onboarding", value: data.metrics.onboarding, href: "/onboarding" },
      { label: "Offboarding", value: data.metrics.offboarding, href: "/offboarding" },
      ...(data.admin ? [{ label: "Open ER cases", value: data.metrics.activeCases, href: "/er-cases" }] : []),
      { label: "Open help requests", value: data.metrics.openHelp, href: "/help-desk" },
    ];
    const quickActions = data.admin
      ? [
          { label: "Log a leave", href: "/pto" },
          { label: "Start onboarding", href: "/onboarding" },
          { label: "Start offboarding", href: "/offboarding" },
          { label: "Open ER case", href: "/er-cases" },
          { label: "Add a policy", href: "/documents" },
          { label: "Workforce analytics", href: "/analytics" },
        ]
      : [
          { label: "Request time off", href: "/pto" },
          { label: "Ask Torrey Tools", href: "/help-desk" },
          { label: "Documents", href: "/documents" },
          { label: "Employee directory", href: "/employees" },
        ];

    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">{asOfLabel}</p>
            <h1 className="text-2xl font-semibold text-slate-900">Good to see you, {first}</h1>
            <p className="mt-1 text-sm text-slate-600">
              {data.focus.length === 0
                ? "Nothing needs your attention right now."
                : `${data.focus.length} item${data.focus.length === 1 ? "" : "s"} need${data.focus.length === 1 ? "s" : ""} attention${overdue ? `, ${overdue} overdue` : ""}.`}
            </p>
          </div>
          <nav aria-label="Quick actions" className="flex flex-wrap gap-2">
            {quickActions.map((action) => (
              <Link key={action.label} href={action.href} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-brand-500 hover:text-brand-700">
                {action.label}
              </Link>
            ))}
          </nav>
        </header>

        <section aria-label="Key numbers" className="grid grid-cols-2 divide-x divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
          {metrics.map((metric) => (
            <Link key={metric.label} href={metric.href} className="px-4 py-3 hover:bg-slate-50">
              <p className="text-xl font-semibold text-slate-900">{metric.value}</p>
              <p className="text-xs text-slate-500">{metric.label}</p>
            </Link>
          ))}
        </section>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Panel title="Needs attention">
              {data.focus.length === 0 ? (
                <p className="px-5 py-6 text-sm text-slate-500">You&apos;re all caught up.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.focus.slice(0, 12).map((item) => (
                    <li key={item.key}>
                      <Link href={item.href} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${severityStyle[item.severity].dot}`} title={severityStyle[item.severity].label} aria-label={severityStyle[item.severity].label} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-900">{item.title}</span>
                          <span className="block truncate text-xs text-slate-500">{item.area} · {item.detail}</span>
                        </span>
                        {item.due && <span className={`shrink-0 text-xs ${item.severity === "overdue" ? "font-medium text-rose-700" : "text-slate-500"}`}>{shortDate(item.due)}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {data.focus.length > 12 && <p className="border-t border-slate-100 px-5 py-2 text-xs text-slate-500">+{data.focus.length - 12} more in the modules</p>}
            </Panel>
          </div>

          <div className="space-y-6">
            <Panel title="Next 30 days">
              {data.timeline.length === 0 ? (
                <p className="px-5 py-6 text-sm text-slate-500">No dates coming up.</p>
              ) : (
                <ol className="divide-y divide-slate-100">
                  {data.timeline.map((item) => (
                    <li key={item.key}>
                      <Link href={item.href} className="flex gap-3 px-5 py-2.5 hover:bg-slate-50">
                        <span className="w-12 shrink-0 text-xs font-semibold text-slate-700">{shortDate(item.date)}</span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm text-slate-900">{item.title}</span>
                          <span className="block text-xs text-slate-500">{item.area}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>

            {data.admin && (
              <Panel title="Manager surveys" href="/surveys">
                {data.openSurveys.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-slate-500">No survey is open. <Link href="/surveys/new" className="text-brand-700 hover:underline">Launch one</Link></p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {data.openSurveys.map((survey) => (
                      <li key={survey.id}>
                        <Link href={`/surveys/${survey.id}`} className="block px-5 py-3 hover:bg-slate-50">
                          <span className="flex justify-between text-sm"><span className="truncate font-medium text-slate-900">{survey.title}</span><span className="text-slate-600">{Math.round(survey.responseRate ?? 0)}%</span></span>
                          <span className="mt-1.5 block h-1.5 rounded-full bg-slate-100"><span className="block h-1.5 rounded-full bg-brand-500" style={{ width: `${Math.round(survey.responseRate ?? 0)}%` }} /></span>
                          {survey.closesAt && <span className="mt-1 block text-xs text-slate-500">Closes {shortDate(survey.closesAt)}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )}

            {data.myTimeOff.length > 0 && (
              <Panel title="Your pending time off" href="/pto">
                <ul className="divide-y divide-slate-100">
                  {data.myTimeOff.map((r) => (
                    <li key={r.id} className="px-5 py-2.5 text-sm text-slate-700">{r.start_date} → {r.end_date} · {r.days}d</li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        </div>
      </div>
    );
  } catch (error) {
    if (isDatabaseRequiredError(error)) return <DatabaseNotice />;
    throw error;
  }
}
