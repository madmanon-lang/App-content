"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AgencyRole, UserKind } from "@/lib/supabase/types";

interface InviteUserDialogProps {
  kind: UserKind;
  clientId?: string;
  triggerLabel: string;
  title: string;
  description: string;
}

export function InviteUserDialog({
  kind,
  clientId,
  triggerLabel,
  title,
  description,
}: InviteUserDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [agencyRole, setAgencyRole] = useState<AgencyRole>("member");
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);

  function reset() {
    setFullName("");
    setEmail("");
    setAgencyRole("member");
    setCredentials(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      const res = await fetch("/api/admin/create-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          full_name: fullName,
          kind,
          agency_role: kind === "agency" ? agencyRole : undefined,
          client_id: clientId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Erreur lors de la création du compte.");
        return;
      }
      setCredentials(data);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button>{triggerLabel}</Button>
      </DialogTrigger>
      <DialogContent>
        {credentials ? (
          <>
            <DialogHeader>
              <DialogTitle>Compte créé</DialogTitle>
              <DialogDescription>
                Transmettez ces identifiants temporaires — ils ne seront plus affichés ensuite.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2 rounded-md border border-border bg-secondary p-4 text-sm">
              <div>
                <span className="text-muted-foreground">Email : </span>
                <span className="font-mono">{credentials.email}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Mot de passe : </span>
                <span className="font-mono">{credentials.password}</span>
              </div>
            </div>
            <DialogFooter>
              <Button
                onClick={() => {
                  navigator.clipboard.writeText(
                    `Email : ${credentials.email}\nMot de passe : ${credentials.password}`
                  );
                  toast.success("Identifiants copiés.");
                }}
                variant="outline"
              >
                Copier
              </Button>
              <Button onClick={() => setOpen(false)}>Fermer</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </DialogHeader>
            <div className="mt-4 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="full_name">Nom complet</Label>
                <Input
                  id="full_name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              {kind === "agency" ? (
                <div className="flex flex-col gap-1.5">
                  <Label>Rôle</Label>
                  <Select value={agencyRole} onValueChange={(v) => setAgencyRole(v as AgencyRole)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="member">Salarié</SelectItem>
                      <SelectItem value="admin">Administrateur</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
            <DialogFooter className="mt-6">
              <Button type="submit" disabled={pending}>
                {pending ? "Création..." : "Créer le compte"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
