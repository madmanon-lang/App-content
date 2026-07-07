import { getCurrentProfile } from "@/lib/current-user";
import { SidebarNav, type NavItem } from "@/components/layout/sidebar-nav";
import { UserMenu } from "@/components/layout/user-menu";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();

  const navItems: NavItem[] =
    profile.kind === "agency"
      ? [
          { href: "/clients", label: "Clients" },
          ...(profile.agency_role === "admin"
            ? [{ href: "/team", label: "Équipe agence" }]
            : []),
        ]
      : [{ href: "/calendar", label: "Calendrier" }];

  const roleLabel =
    profile.kind === "agency"
      ? profile.agency_role === "admin"
        ? "Agence — Administrateur"
        : "Agence — Salarié"
      : "Client";

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-card p-4">
        <div className="mb-6 px-2 text-lg font-semibold">Calendrier de contenus</div>
        <SidebarNav items={navItems} />
      </aside>
      <div className="flex flex-1 flex-col">
        <header className="flex h-14 items-center justify-end border-b border-border bg-card px-6">
          <UserMenu fullName={profile.full_name} roleLabel={roleLabel} />
        </header>
        <main className="flex-1 bg-background p-6">{children}</main>
      </div>
    </div>
  );
}
