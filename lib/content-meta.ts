import type { ContentStatus, Platform } from "@/lib/supabase/types";

export const STATUS_LABELS: Record<ContentStatus, string> = {
  draft: "Brouillon",
  pending_review: "À valider",
  changes_requested: "Modifications demandées",
  approved: "Validé",
  published: "Publié",
};

export const STATUS_BADGE_VARIANT: Record<
  ContentStatus,
  "secondary" | "warning" | "destructive" | "success" | "accent"
> = {
  draft: "secondary",
  pending_review: "warning",
  changes_requested: "destructive",
  approved: "success",
  published: "accent",
};

export const PLATFORM_LABELS: Record<Platform, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
};

export const PLATFORM_ORDER: Platform[] = ["instagram", "facebook", "tiktok"];
