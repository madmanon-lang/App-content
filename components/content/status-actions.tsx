"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ContentStatus } from "@/lib/supabase/types";

export function AgencyPublishAction({ contentId, status }: { contentId: string; status: ContentStatus }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  if (status !== "approved") return null;

  async function markPublished() {
    setPending(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("content_items")
        .update({ status: "published" })
        .eq("id", contentId);
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success("Contenu marqué comme publié.");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <Button onClick={markPublished} disabled={pending}>
      {pending ? "..." : "Marquer comme publié"}
    </Button>
  );
}

export function ClientReviewActions({ contentId, status }: { contentId: string; status: ContentStatus }) {
  const router = useRouter();
  const [pending, setPending] = useState<"approve" | "request" | null>(null);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [comment, setComment] = useState("");

  if (status !== "pending_review") return null;

  async function callRpc(newStatus: "approved" | "changes_requested", commentBody?: string) {
    setPending(newStatus === "approved" ? "approve" : "request");
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("set_content_status", {
        p_content_id: contentId,
        p_new_status: newStatus,
        p_comment: commentBody ?? null,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(newStatus === "approved" ? "Contenu validé." : "Modifications demandées.");
      setShowRequestForm(false);
      setComment("");
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Button onClick={() => callRpc("approved")} disabled={pending !== null}>
          {pending === "approve" ? "..." : "Approuver"}
        </Button>
        <Button
          variant="outline"
          disabled={pending !== null}
          onClick={() => setShowRequestForm((v) => !v)}
        >
          Demander une modification
        </Button>
      </div>
      {showRequestForm ? (
        <div className="flex flex-col gap-2 rounded-md border border-border p-3">
          <Textarea
            placeholder="Précisez ce qui doit être modifié..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
          />
          <Button
            size="sm"
            className="self-end"
            disabled={pending !== null || !comment.trim()}
            onClick={() => callRpc("changes_requested", comment)}
          >
            {pending === "request" ? "Envoi..." : "Envoyer la demande"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
