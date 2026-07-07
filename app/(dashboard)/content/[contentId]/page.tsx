import { notFound } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { ArrowLeft } from "lucide-react";
import { getCurrentProfile } from "@/lib/current-user";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/content/status-badge";
import { MediaPreview } from "@/components/content/media-preview";
import { CommentThread, type CommentWithAuthor } from "@/components/content/comment-thread";
import { ContentForm } from "@/components/content/content-form";
import { AgencyPublishAction, ClientReviewActions } from "@/components/content/status-actions";
import { PLATFORM_LABELS } from "@/lib/content-meta";

export default async function ContentDetailPage({
  params,
}: {
  params: Promise<{ contentId: string }>;
}) {
  const profile = await getCurrentProfile();
  const { contentId } = await params;
  const supabase = await createClient();

  const { data: content } = await supabase
    .from("content_items")
    .select("*")
    .eq("id", contentId)
    .single();

  if (!content) notFound();

  const { data: client } = await supabase
    .from("clients")
    .select("id, name")
    .eq("id", content.client_id)
    .single();

  const { data: comments } = await supabase
    .from("content_comments")
    .select("*")
    .eq("content_id", contentId)
    .order("created_at", { ascending: true });

  const authorIds = [...new Set((comments ?? []).map((c) => c.author_id))];
  const { data: authors } = authorIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", authorIds)
    : { data: [] };
  const authorNameById = new Map((authors ?? []).map((a) => [a.id, a.full_name]));

  const commentsWithAuthor: CommentWithAuthor[] = (comments ?? []).map((c) => ({
    id: c.id,
    body: c.body,
    created_at: c.created_at,
    author_id: c.author_id,
    author_name: authorNameById.get(c.author_id) ?? "Utilisateur",
  }));

  const backHref = profile.kind === "agency" ? `/clients/${content.client_id}` : "/calendar";

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <Link href={backHref} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        Retour au calendrier
      </Link>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card className="overflow-hidden">
          <MediaPreview path={content.media_path} mediaType={content.media_type} className="aspect-square w-full" />
        </Card>

        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">{client?.name}</p>
              <h1 className="text-xl font-semibold">{content.title || "Contenu"}</h1>
            </div>
            <StatusBadge status={content.status} />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {content.platforms.map((p) => (
              <span key={p} className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium">
                {PLATFORM_LABELS[p]}
              </span>
            ))}
          </div>

          <p className="text-sm text-muted-foreground">
            Publication prévue le{" "}
            {format(new Date(content.scheduled_at), "d MMMM yyyy 'à' HH:mm", { locale: fr })}
          </p>

          <Card>
            <CardContent className="whitespace-pre-wrap p-4 text-sm">
              {content.caption || <span className="text-muted-foreground">Pas de légende.</span>}
            </CardContent>
          </Card>

          <div className="flex flex-wrap gap-2">
            {profile.kind === "agency" ? (
              <>
                <ContentForm
                  clientId={content.client_id}
                  content={content}
                  trigger={<Button variant="outline">Modifier</Button>}
                />
                <AgencyPublishAction contentId={content.id} status={content.status} />
              </>
            ) : (
              <ClientReviewActions contentId={content.id} status={content.status} />
            )}
          </div>
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Discussion</h2>
        <CommentThread contentId={content.id} comments={commentsWithAuthor} />
      </div>
    </div>
  );
}
