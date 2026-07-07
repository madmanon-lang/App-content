"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

export interface CommentWithAuthor {
  id: string;
  body: string;
  created_at: string;
  author_id: string;
  author_name: string;
}

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function CommentThread({
  contentId,
  comments,
  disabled,
}: {
  contentId: string;
  comments: CommentWithAuthor[];
  disabled?: boolean;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);

  async function submit() {
    if (!body.trim()) return;
    setPending(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { error } = await supabase
        .from("content_comments")
        .insert({ content_id: contentId, author_id: user.id, body: body.trim() });

      if (error) {
        toast.error(error.message);
        return;
      }

      setBody("");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        {comments.map((c) => (
          <div key={c.id} className="flex gap-3">
            <Avatar className="mt-0.5">
              <AvatarFallback>{initials(c.author_name)}</AvatarFallback>
            </Avatar>
            <div className="flex-1 rounded-md bg-secondary px-3 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{c.author_name}</span>
                <span className="text-xs text-muted-foreground">
                  {formatDistanceToNow(new Date(c.created_at), { addSuffix: true, locale: fr })}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm">{c.body}</p>
            </div>
          </div>
        ))}
        {comments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun commentaire pour le moment.</p>
        ) : null}
      </div>

      {!disabled ? (
        <div className="flex flex-col gap-2">
          <Textarea
            placeholder="Écrire un commentaire..."
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={2}
          />
          <Button className="self-end" size="sm" disabled={pending || !body.trim()} onClick={submit}>
            {pending ? "Envoi..." : "Commenter"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
