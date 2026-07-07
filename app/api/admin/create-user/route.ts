import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateTemporaryPassword } from "@/lib/generate-password";
import type { AgencyRole, UserKind } from "@/lib/supabase/types";

interface CreateUserBody {
  email: string;
  full_name: string;
  kind: UserKind;
  agency_role?: AgencyRole;
  client_id?: string;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const { data: callerProfile } = await supabase
    .from("profiles")
    .select("kind, agency_role")
    .eq("id", user.id)
    .single();

  if (!callerProfile || callerProfile.kind !== "agency") {
    return NextResponse.json({ error: "Réservé aux comptes agence." }, { status: 403 });
  }

  const body = (await request.json()) as CreateUserBody;
  const email = body.email?.trim().toLowerCase();
  const fullName = body.full_name?.trim();

  if (!email || !fullName || !body.kind) {
    return NextResponse.json({ error: "Champs manquants." }, { status: 400 });
  }

  if (body.kind === "agency" && callerProfile.agency_role !== "admin") {
    return NextResponse.json(
      { error: "Seul un administrateur agence peut créer un compte employé." },
      { status: 403 }
    );
  }

  if (body.kind === "client" && !body.client_id) {
    return NextResponse.json({ error: "client_id requis pour un compte client." }, { status: 400 });
  }

  const password = generateTemporaryPassword();
  const admin = createAdminClient();

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      kind: body.kind,
      agency_role: body.kind === "agency" ? body.agency_role ?? "member" : "",
    },
  });

  if (createError || !created.user) {
    return NextResponse.json(
      { error: createError?.message ?? "Impossible de créer le compte." },
      { status: 400 }
    );
  }

  if (body.kind === "client" && body.client_id) {
    const { error: linkError } = await admin
      .from("client_members")
      .insert({ client_id: body.client_id, profile_id: created.user.id });

    if (linkError) {
      return NextResponse.json({ error: linkError.message }, { status: 400 });
    }
  }

  return NextResponse.json({ email, password });
}
