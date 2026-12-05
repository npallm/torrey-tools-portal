import Link from "next/link";

export function Card({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value, href, tone }: { label: string; value: React.ReactNode; href?: string; tone?: "warn" }) {
  const body = (
    <>
      <p className={`text-2xl font-semibold ${tone === "warn" ? "text-rose-700" : "text-brand-700"}`}>{value}</p>
      <p className="mt-1 text-sm text-slate-600">{label}</p>
    </>
  );
  const className = "block rounded-lg border border-slate-200 bg-white p-4";
  return href ? <Link href={href} className={`${className} hover:border-brand-500`}>{body}</Link> : <div className={className}>{body}</div>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-slate-500">{children}</p>;
}

export const inputClass = "rounded border border-slate-300 p-2 text-sm";
export const buttonClass = "rounded bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-500";
export const linkButtonClass = "text-sm text-brand-700 underline";

export function money(value: number | null) {
  return value === null ? "—" : value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function label(value: string) {
  return value.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
}
