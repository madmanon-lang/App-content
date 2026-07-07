import { requireClient } from "@/lib/current-user";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { CalendarView } from "@/components/calendar/calendar-view";

export default async function ClientCalendarPage() {
  await requireClient();
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership } = await supabase
    .from("client_members")
    .select("client_id")
    .eq("profile_id", user!.id)
    .limit(1)
    .maybeSingle();

  if (!membership) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Votre compte n&apos;est encore rattaché à aucun client. Contactez votre agence.
        </CardContent>
      </Card>
    );
  }

  const { data: client } = await supabase
    .from("clients")
    .select("name")
    .eq("id", membership.client_id)
    .single();

  const { data: items } = await supabase
    .from("content_items")
    .select("*")
    .eq("client_id", membership.client_id)
    .order("scheduled_at", { ascending: true });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{client?.name}</h1>
        <p className="text-sm text-muted-foreground">
          Calendrier de contenus à valider. Cliquez sur un contenu pour l&apos;approuver ou demander des
          modifications.
        </p>
      </div>
      <CalendarView items={items ?? []} />
    </div>
  );
}
