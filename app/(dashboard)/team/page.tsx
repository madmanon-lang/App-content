import { requireAgencyAdmin } from "@/lib/current-user";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { InviteUserDialog } from "@/components/admin/invite-user-dialog";

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export default async function TeamPage() {
  await requireAgencyAdmin();
  const supabase = await createClient();

  const { data: employees } = await supabase
    .from("profiles")
    .select("*")
    .eq("kind", "agency")
    .order("full_name", { ascending: true });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Équipe agence</h1>
          <p className="text-sm text-muted-foreground">
            Gérez les comptes des salariés qui ont accès à l&apos;espace agence.
          </p>
        </div>
        <InviteUserDialog
          kind="agency"
          triggerLabel="Ajouter un salarié"
          title="Nouveau salarié"
          description="Créez un compte pour un membre de l'agence."
        />
      </div>

      <Card>
        <CardContent className="flex flex-col divide-y divide-border p-0">
          {employees?.map((employee) => (
            <div key={employee.id} className="flex items-center gap-3 p-4">
              <Avatar>
                <AvatarFallback>{initials(employee.full_name) || "?"}</AvatarFallback>
              </Avatar>
              <div className="flex-1">
                <p className="text-sm font-medium">{employee.full_name}</p>
              </div>
              <Badge variant={employee.agency_role === "admin" ? "default" : "secondary"}>
                {employee.agency_role === "admin" ? "Administrateur" : "Salarié"}
              </Badge>
            </div>
          ))}
          {!employees?.length ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Aucun salarié pour le moment.</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
