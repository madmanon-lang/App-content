import { Badge } from "@/components/ui/badge";
import { STATUS_BADGE_VARIANT, STATUS_LABELS } from "@/lib/content-meta";
import type { ContentStatus } from "@/lib/supabase/types";

export function StatusBadge({ status }: { status: ContentStatus }) {
  return <Badge variant={STATUS_BADGE_VARIANT[status]}>{STATUS_LABELS[status]}</Badge>;
}
