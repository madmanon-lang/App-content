"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { CONTENT_MEDIA_BUCKET } from "@/lib/media";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { PLATFORM_LABELS, PLATFORM_ORDER } from "@/lib/content-meta";
import type { ContentItem, MediaType, Platform } from "@/lib/supabase/types";

function toDatetimeLocal(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

export function ContentForm({
  clientId,
  content,
  trigger,
}: {
  clientId: string;
  content?: ContentItem;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const isEdit = Boolean(content);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<"draft" | "review" | "save" | null>(null);
  const [title, setTitle] = useState(content?.title ?? "");
  const [caption, setCaption] = useState(content?.caption ?? "");
  const [mediaType, setMediaType] = useState<MediaType>(content?.media_type ?? "photo");
  const [platforms, setPlatforms] = useState<Platform[]>(content?.platforms ?? []);
  const [scheduledAt, setScheduledAt] = useState(
    content ? toDatetimeLocal(content.scheduled_at) : ""
  );
  const [file, setFile] = useState<File | null>(null);

  function togglePlatform(p: Platform) {
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  }

  async function save(nextStatus: "draft" | "pending_review" | undefined) {
    if (!scheduledAt) {
      toast.error("Merci de choisir une date de publication.");
      return;
    }
    if (!isEdit && !file) {
      toast.error("Merci d'ajouter un fichier photo ou vidéo.");
      return;
    }
    if (platforms.length === 0) {
      toast.error("Sélectionnez au moins un réseau.");
      return;
    }

    setPending(nextStatus === "draft" ? "draft" : nextStatus === "pending_review" ? "review" : "save");
    try {
      const supabase = createClient();
      let mediaPath = content?.media_path;

      if (file) {
        const path = `${clientId}/${crypto.randomUUID()}-${file.name}`;
        const { error: uploadError } = await supabase.storage
          .from(CONTENT_MEDIA_BUCKET)
          .upload(path, file, { upsert: false });
        if (uploadError) {
          toast.error(uploadError.message);
          return;
        }
        mediaPath = path;
      }

      if (!mediaPath) return;

      const payload = {
        client_id: clientId,
        title: title.trim() || null,
        caption: caption.trim(),
        media_type: mediaType,
        media_path: mediaPath,
        platforms,
        scheduled_at: new Date(scheduledAt).toISOString(),
        ...(nextStatus ? { status: nextStatus } : {}),
      };

      if (isEdit && content) {
        const { error } = await supabase.from("content_items").update(payload).eq("id", content.id);
        if (error) {
          toast.error(error.message);
          return;
        }
      } else {
        const { error } = await supabase
          .from("content_items")
          .insert({ ...payload, status: nextStatus ?? "draft" });
        if (error) {
          toast.error(error.message);
          return;
        }
      }

      toast.success(isEdit ? "Contenu mis à jour." : "Contenu créé.");
      setOpen(false);
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  const canSendForReview = !isEdit || content?.status === "draft" || content?.status === "changes_requested";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Modifier le contenu" : "Nouveau contenu"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Les changements seront visibles par le client une fois envoyés pour validation."
              : "Le contenu est créé en brouillon, invisible du client tant qu'il n'est pas envoyé pour validation."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="title">Titre (usage interne)</Label>
              <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="scheduled_at">Date de publication</Label>
              <Input
                id="scheduled_at"
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="caption">Légende</Label>
            <Textarea
              id="caption"
              rows={4}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Texte qui accompagnera le post..."
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Réseaux</Label>
            <div className="flex gap-2">
              {PLATFORM_ORDER.map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() => togglePlatform(p)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-sm",
                    platforms.includes(p)
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-input text-muted-foreground"
                  )}
                >
                  {PLATFORM_LABELS[p]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>Type de média</Label>
              <Select value={mediaType} onValueChange={(v) => setMediaType(v as MediaType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="photo">Photo</SelectItem>
                  <SelectItem value="video">Vidéo</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="file">{isEdit ? "Remplacer le fichier" : "Fichier"}</Label>
              <Input
                id="file"
                type="file"
                accept="image/*,video/*"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </div>
          </div>
        </div>

        <DialogFooter className="mt-2">
          <Button
            type="button"
            variant="outline"
            disabled={pending !== null}
            onClick={() => save(isEdit ? undefined : "draft")}
          >
            {pending === "draft" || pending === "save"
              ? "Enregistrement..."
              : isEdit
                ? "Enregistrer"
                : "Enregistrer en brouillon"}
          </Button>
          {canSendForReview ? (
            <Button type="button" disabled={pending !== null} onClick={() => save("pending_review")}>
              {pending === "review" ? "Envoi..." : "Envoyer pour validation"}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
