"use client";

import { useEffect, useState } from "react";
import { getSignedMediaUrl } from "@/lib/media";
import type { MediaType } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

export function MediaPreview({
  path,
  mediaType,
  className,
}: {
  path: string;
  mediaType: MediaType;
  className?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getSignedMediaUrl(path).then((signed) => {
      if (active) setUrl(signed);
    });
    return () => {
      active = false;
    };
  }, [path]);

  if (!url) {
    return (
      <div className={cn("flex items-center justify-center bg-secondary text-xs text-muted-foreground", className)}>
        Chargement...
      </div>
    );
  }

  if (mediaType === "video") {
    return <video src={url} controls className={cn("bg-black object-contain", className)} />;
  }

  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" className={cn("object-cover", className)} />;
}
