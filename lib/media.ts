import { createClient } from "@/lib/supabase/client";

export const CONTENT_MEDIA_BUCKET = "content-media";

export async function getSignedMediaUrl(path: string, expiresIn = 300): Promise<string | null> {
  const supabase = createClient();
  const { data, error } = await supabase.storage
    .from(CONTENT_MEDIA_BUCKET)
    .createSignedUrl(path, expiresIn);

  if (error) return null;
  return data.signedUrl;
}
