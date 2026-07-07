import { notFound } from "next/navigation";
import { requireAgency } from "@/lib/current-user";
import { createClient } from "@/lib/supabase/server";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CalendarView } from "@/components/calendar/calendar-view";
import { ContentForm } from "@/components/content/content-form";
import { InviteUserDialog } from "@/components/admin/invite-user-dialog";

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export default async function ClientDetailPage({
  params,
}: {
  params: Promise<{ clientId: string }>;
}) {
  await requireAgency();
  const { clientId } = await params;
  const supabase = await createClient();

  const { data: client } = await supabase.from("clients").select("*").eq("id", clientId).single();
  if (!client) notFound();

  const { data: items } = await supabase
    .from("content_items")
    .select("*")
    .eq("client_id", clientId)
    .order("scheduled_at", { ascending: true });

  const { data: memberRows } = await supabase
    .from("client_members")
    .select("profile_id")
    .eq("client_id", clientId);

  const memberIds = memberRows?.map((m) => m.profile_id) ?? [];
  const { data: members } = memberIds.length
    ? await supabase.from("profiles").select("*").in("id", memberIds)
    : { data: [] };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{client.name}</h1>
        <ContentForm clientId={clientId} trigger={<Button>Nouveau contenu</Button>} />
      </div>

      <Tabs defaultValue="calendar">
        <TabsList>
          <TabsTrigger value="calendar">Calendrier</TabsTrigger>
          <TabsTrigger value="team">Équipe client</TabsTrigger>
        </TabsList>

        <TabsContent value="calendar">
          <CalendarView items={items ?? []} />
        </TabsContent>

        <TabsContent value="team">
          <div className="flex flex-col gap-4">
            <div className="flex justify-end">
              <InviteUserDialog
                kind="client"
                clientId={clientId}
                triggerLabel="Ajouter un contact"
                title={`Nouveau contact — ${client.name}`}
                description="Créez un accès au calendrier pour un interlocuteur de ce client."
              />
            </div>
            <Card>
              <CardContent className="flex flex-col divide-y divide-border p-0">
                {members?.map((m) => (
                  <div key={m.id} className="flex items-center gap-3 p-4">
                    <Avatar>
                      <AvatarFallback>{initials(m.full_name)}</AvatarFallback>
                    </Avatar>
                    <p className="text-sm font-medium">{m.full_name}</p>
                  </div>
                ))}
                {!members?.length ? (
                  <p className="p-6 text-center text-sm text-muted-foreground">
                    Aucun contact client pour le moment.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
