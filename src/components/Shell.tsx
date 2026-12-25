import Link from "next/link";
import type { Me } from "@/lib/auth";
import { signOut } from "@/app/actions";
import { Icon } from "./Icon";
import { Alerts } from "./Alerts";

// Two different panels: a rep works leads, the admin runs the business.
const REP = [
  { href: "/queue", icon: "phone", label: "Next call" },
  { href: "/leads", icon: "users", label: "Leads" },
  { href: "/board", icon: "board", label: "Board" },
  { href: "/meetings", icon: "cal", label: "Meetings" },
  { href: "/clients", icon: "brief", label: "Clients" },
  { href: "/me", icon: "chart", label: "My numbers" },
];
const ADMIN = [
  { href: "/dashboard", icon: "chart", label: "Dashboard" },
  { href: "/leads", icon: "users", label: "Leads" },
  { href: "/board", icon: "board", label: "Board" },
  { href: "/meetings", icon: "cal", label: "Meetings" },
  { href: "/accounts", icon: "brief", label: "Active clients" },
  { href: "/payments", icon: "cash", label: "Payments" },
  { href: "/team", icon: "hand", label: "Team" },
  { href: "/queue", icon: "phone", label: "Next call" },
];

export function Shell({ me, active, title, actions, children, wide }: {
  me: Me; active: string; title: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; wide?: boolean;
}) {
  const items = me.role === "admin" ? ADMIN : REP;
  const initials = me.name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  return (
    <div className="app">
      <nav className="rail" aria-label="Main">
        <Link href="/" className="rail-logo" aria-label="Nemax"><img src="/brand/nemax-mark.png" alt="" width={38} height={38} /></Link>
        {items.map((i) => (
          <Link key={i.label} href={i.href} className={i.label === active ? "on" : ""} title={i.label} aria-label={i.label}>
            <Icon name={i.icon} />
          </Link>
        ))}
        <span className="rail-sp" />
        {me.role === "admin" && (
          <Link href="/settings" className={active === "Settings" ? "on" : ""} title="Settings" aria-label="Settings"><Icon name="gear" /></Link>
        )}
        <form action={signOut}>
          <button className="rail-me" title={`${me.name}: sign out`}>{initials}</button>
        </form>
      </nav>
      <main className="main lm-main">
        <header className="top">
          <h1>{title}</h1>
          {me.role === "admin" ? <span className="pill pill-staff">Admin</span> : <span className="pill">{me.name}</span>}
          <div className="ml lm-actions"><Alerts uid={me.id} />{actions}</div>
        </header>
        <div className={wide ? "lm-body lm-wide" : "lm-body"}>{children}</div>
      </main>
    </div>
  );
}

export function StageTag({ stage }: { stage: string }) {
  return <span className={`tag lm-stage st-${stage}`}>{stageLabelLocal(stage)}</span>;
}
import { stageLabel as stageLabelLocal } from "@/lib/fmt";
