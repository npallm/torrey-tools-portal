"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { isAdmin } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session-core";

type NavItem = { href: string; label: string; admin?: boolean; roles?: string[] };

const home: NavItem = { href: "/", label: "Dashboard" };

export const navGroups: { id: string; title: string; items: NavItem[] }[] = [
  { id: "acquisition", title: "Talent Acquisition", items: [
    { href: "/onboarding", label: "Onboarding" },
    { href: "/requests", label: "Change Requests", roles: ["client_admin", "consultant", "manager"] },
  ] },
  { id: "management", title: "Talent Management", items: [
    { href: "/surveys", label: "Manager Surveys", admin: true },
    { href: "/reviews", label: "Reviews", admin: true },
    { href: "/reviews/mine", label: "My reviews", roles: ["manager", "employee"] },
    { href: "/one-on-ones", label: "1:1s" },
    { href: "/feedback", label: "Peer feedback", roles: ["client_admin", "consultant", "manager"] },
    { href: "/succession", label: "Succession", admin: true },
    { href: "/offboarding", label: "Offboarding", roles: ["client_admin", "consultant", "manager"] },
    { href: "/er-cases", label: "Employee Relations", admin: true },
  ] },
  { id: "rewards", title: "Total Rewards", items: [
    { href: "/analytics", label: "Analytics", admin: true },
    { href: "/pto", label: "Time Off & Leave" },
  ] },
  { id: "operations", title: "People Operations", items: [
    { href: "/employees", label: "Employee Directory" },
    { href: "/documents", label: "Documents" },
    { href: "/compliance", label: "Compliance", admin: true },
    { href: "/help-desk", label: "Ask Torrey Tools" },
    { href: "/integrations", label: "Integrations", admin: true },
    { href: "/outbox", label: "Outbox", admin: true },
    { href: "/settings/sso", label: "Settings", admin: true },
  ] },
];

const STORAGE_KEY = "torrey-nav-open";

/** The most specific visible link matching the path, so /reviews/mine doesn't also light up /reviews. */
export function activeHref(pathname: string, hrefs: string[]): string | null {
  if (pathname === "/") return hrefs.includes("/") ? "/" : null;
  return hrefs
    .filter((href) => href !== "/" && (pathname === href || pathname.startsWith(`${href}/`)))
    .sort((a, b) => b.length - a.length)[0] ?? null;
}

function linkClass(active: boolean, nested: boolean) {
  return `rounded-md ${nested ? "py-1.5 pl-6 pr-3" : "px-3 py-2"} text-sm font-medium hover:bg-brand-50 hover:text-brand-700 ${active ? "bg-brand-50 text-brand-700" : "text-slate-700"}`;
}

export function Sidebar({ user }: { user: CurrentUser | null }) {
  const pathname = usePathname();
  const admin = isAdmin(user);
  const canSee = (item: NavItem) =>
    admin || (!item.admin && (!item.roles || (!!user && item.roles.includes(user.role))));
  const groups = navGroups
    .map((group) => ({ ...group, items: group.items.filter(canSee) }))
    .filter((group) => group.items.length > 0);
  const current = activeHref(pathname, [home.href, ...groups.flatMap((group) => group.items.map((item) => item.href))]);
  const currentGroup = groups.find((group) => group.items.some((item) => item.href === current))?.id;

  // `saved` holds only the user's own toggles (persisted); `revealed` is the group opened for the current page.
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [revealed, setRevealed] = useState<string | undefined>(currentGroup);
  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
      if (stored && typeof stored === "object") setSaved(stored);
    } catch {}
  }, []);
  useEffect(() => {
    setRevealed(currentGroup);
  }, [pathname, currentGroup]);
  const toggle = (id: string, expanded: boolean) => {
    if (expanded && revealed === id) setRevealed(undefined);
    const next = { ...saved, [id]: !expanded };
    setSaved(next);
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  };

  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-white">
      <div className="px-6 py-5">
        <p className="text-lg font-semibold text-brand-700">Torrey Tools</p>
        <p className="text-xs text-slate-500">Client Portal</p>
      </div>
      <nav className="flex flex-col gap-1 px-3">
        <Link href={home.href} aria-current={current === home.href ? "page" : undefined} className={linkClass(current === home.href, false)}>
          {home.label}
        </Link>
        {groups.map((group) => {
          const expanded = revealed === group.id || !!saved[group.id];
          const panelId = `nav-${group.id}`;
          return (
            <div key={group.id} className="flex flex-col">
              <button
                type="button"
                onClick={() => toggle(group.id, expanded)}
                aria-expanded={expanded}
                aria-controls={panelId}
                className={`flex items-center justify-between rounded-md px-3 py-2 text-left text-sm font-semibold hover:bg-slate-50 ${group.id === currentGroup ? "text-brand-700" : "text-slate-800"}`}
              >
                {group.title}
                <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className={`h-4 w-4 text-slate-400 transition-transform ${expanded ? "rotate-90" : ""}`}>
                  <path fillRule="evenodd" d="M7.2 14.8a.75.75 0 0 1 0-1.06L10.94 10 7.2 6.26a.75.75 0 1 1 1.06-1.06l4.27 4.27a.75.75 0 0 1 0 1.06L8.26 14.8a.75.75 0 0 1-1.06 0Z" clipRule="evenodd" />
                </svg>
              </button>
              {expanded && (
                <div id={panelId} className="flex flex-col pb-1">
                  {group.items.map((item) => (
                    <Link key={item.href} href={item.href} aria-current={current === item.href ? "page" : undefined} className={linkClass(current === item.href, true)}>
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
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
