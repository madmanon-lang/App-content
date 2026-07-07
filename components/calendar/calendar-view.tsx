"use client";

import { useRouter } from "next/navigation";
import { MonthCalendar } from "./month-calendar";
import type { ContentItem } from "@/lib/supabase/types";

export function CalendarView({ items }: { items: ContentItem[] }) {
  const router = useRouter();

  return <MonthCalendar items={items} onSelectItem={(item) => router.push(`/content/${item.id}`)} />;
}
