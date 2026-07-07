import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/supabase/types";

export async function getCurrentProfile(): Promise<Profile> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!profile) {
    redirect("/login");
  }

  return profile;
}

export async function requireAgency(): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (profile.kind !== "agency") {
    redirect("/calendar");
  }
  return profile;
}

export async function requireAgencyAdmin(): Promise<Profile> {
  const profile = await requireAgency();
  if (profile.agency_role !== "admin") {
    redirect("/clients");
  }
  return profile;
}

export async function requireClient(): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (profile.kind !== "client") {
    redirect("/clients");
  }
  return profile;
}

export async function getClientIdForCurrentUser(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data } = await supabase
    .from("client_members")
    .select("client_id")
    .eq("profile_id", user.id)
    .limit(1)
    .maybeSingle();

  return data?.client_id ?? null;
}
