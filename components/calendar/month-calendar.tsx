"use client";

import { useMemo, useState } from "react";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { fr } from "date-fns/locale";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ContentItem } from "@/lib/supabase/types";
import { PLATFORM_LABELS, STATUS_BADGE_VARIANT, STATUS_LABELS } from "@/lib/content-meta";
import { Badge } from "@/components/ui/badge";

const badgeDotClass: Record<string, string> = {
  secondary: "bg-muted-foreground",
  warning: "bg-warning",
  destructive: "bg-destructive",
  success: "bg-success",
  accent: "bg-accent-foreground",
};

export function MonthCalendar({
  items,
  onSelectItem,
}: {
  items: ContentItem[];
  onSelectItem: (item: ContentItem) => void;
}) {
  const [month, setMonth] = useState(() => new Date());

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [month]);

  const itemsByDay = useMemo(() => {
    const map = new Map<string, ContentItem[]>();
    for (const item of items) {
      const key = format(new Date(item.scheduled_at), "yyyy-MM-dd");
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
    }
    return map;
  }, [items]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold capitalize">
          {format(month, "MMMM yyyy", { locale: fr })}
        </h2>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={() => setMonth((m) => subMonths(m, 1))}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setMonth(new Date())}>
            Aujourd&apos;hui
          </Button>
          <Button variant="outline" size="icon" onClick={() => setMonth((m) => addMonths(m, 1))}>
            <ChevronRight />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-border bg-border text-xs font-medium text-muted-foreground">
        {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => (
          <div key={d} className="bg-card px-2 py-2 text-center">
            {d}
          </div>
        ))}
        {days.map((day) => {
          const key = format(day, "yyyy-MM-dd");
          const dayItems = itemsByDay.get(key) ?? [];
          const inMonth = isSameMonth(day, month);
          return (
            <div
              key={key}
              className={cn(
                "min-h-28 bg-card p-1.5",
                !inMonth && "bg-background/60 text-muted-foreground"
              )}
            >
              <div
                className={cn(
                  "mb-1 inline-flex size-6 items-center justify-center rounded-full text-xs",
                  isToday(day) && "bg-primary text-primary-foreground font-semibold"
                )}
              >
                {format(day, "d")}
              </div>
              <div className="flex flex-col gap-1">
                {dayItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => onSelectItem(item)}
                    className="flex w-full items-center gap-1.5 rounded-sm bg-secondary px-1.5 py-1 text-left text-[11px] leading-tight hover:bg-accent"
                    title={item.title ?? item.caption}
                  >
                    <span
                      className={cn(
                        "size-1.5 shrink-0 rounded-full",
                        badgeDotClass[STATUS_BADGE_VARIANT[item.status]]
                      )}
                    />
                    <span className="truncate">
                      {item.title || item.platforms.map((p) => PLATFORM_LABELS[p]).join(", ") || "Contenu"}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {(["draft", "pending_review", "changes_requested", "approved", "published"] as const).map(
          (status) => (
            <div key={status} className="flex items-center gap-1.5">
              <span className={cn("size-1.5 rounded-full", badgeDotClass[STATUS_BADGE_VARIANT[status]])} />
              <Badge variant={STATUS_BADGE_VARIANT[status]} className="px-1.5 py-0">
                {STATUS_LABELS[status]}
              </Badge>
            </div>
          )
        )}
      </div>
    </div>
  );
}
