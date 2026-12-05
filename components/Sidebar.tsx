"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isAdmin } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session-core";

type NavItem = { href: string; label: string; admin?: boolean; roles?: string[] };

const sections: { title: string | null; items: NavItem[] }[] = [
  { title: null, items: [
    { href: "/", label: "Dashboard" },
    { href: "/analytics", label: "Analytics", admin: true },
    { href: "/help-desk", label: "Ask Torrey Tools" },
  ] },
  { title: "People", items: [
    { href: "/employees", label: "Employee Directory" },
    { href: "/requests", label: "Change Requests", roles: ["client_admin", "consultant", "manager"] },
    { href: "/pto", label: "Time Off & Leave" },
    { href: "/onboarding", label: "Onboarding" },
    { href: "/offboarding", label: "Offboarding", roles: ["client_admin", "consultant", "manager"] },
    { href: "/documents", label: "Documents" },
  ] },
  { title: "Risk", items: [
    { href: "/compliance", label: "Compliance", admin: true },
    { href: "/er-cases", label: "Employee Relations", admin: true },
  ] },
  { title: "Talent", items: [
    { href: "/surveys", label: "Manager Surveys", admin: true },
    { href: "/reviews", label: "Reviews", admin: true },
    { href: "/reviews/mine", label: "My reviews", roles: ["manager", "employee"] },
    { href: "/one-on-ones", label: "1:1s" },
    { href: "/feedback", label: "Peer feedback", roles: ["client_admin", "consultant", "manager"] },
    { href: "/succession", label: "Succession", admin: true },
  ] },
  { title: "Admin", items: [
    { href: "/integrations", label: "Integrations", admin: true },
    { href: "/outbox", label: "Outbox", admin: true },
    { href: "/settings/sso", label: "Settings", admin: true },
  ] },
];

export function Sidebar({ user }: { user: CurrentUser | null }) {
  const pathname = usePathname();
  const admin = isAdmin(user);
  const canSee = (item: NavItem) =>
    admin || (!item.admin && (!item.roles || (!!user && item.roles.includes(user.role))));
  const visibleSections = sections
    .map((section) => ({ ...section, items: section.items.filter(canSee) }))
    .filter((section) => section.items.length > 0);
  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-white">
      <div className="px-6 py-5">
        <p className="text-lg font-semibold text-brand-700">Torrey Tools</p>
        <p className="text-xs text-slate-500">Client Portal</p>
      </div>
      <nav className="flex flex-col gap-4 px-3">
        {visibleSections.map((section) => (
          <div key={section.title ?? "main"} className="flex flex-col">
            {section.title && <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{section.title}</p>}
            {section.items.map((item) => {
              const active = item.href === "/"
                ? pathname === "/"
                : pathname === item.href || (pathname.startsWith(`${item.href}/`) && !section.items.some((other) => other.href !== item.href && other.href.startsWith(item.href) && pathname.startsWith(other.href)));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium hover:bg-brand-50 hover:text-brand-700 ${active ? "bg-brand-50 text-brand-700" : "text-slate-700"}`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      {user && (
        <div className="mt-auto border-t px-6 py-4">
          <p className="text-xs text-slate-500">Signed in as</p>
          <p className="truncate text-sm font-medium">{user.displayName ?? user.email}</p>
          <p className="truncate text-xs text-slate-500">{user.email}</p>
          <form action="/api/auth/logout" method="post" className="mt-3">
            <button className="text-sm text-brand-700 underline">Sign out</button>
          </form>
        </div>
      )}
    </aside>
  );
}
