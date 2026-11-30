import Link from "next/link";
import type { Metadata } from "next";
import { ActionButton } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { getUser } from "@/lib/auth";
import { acceptInvitation } from "../../actions";

export const metadata: Metadata = { title: "Invito" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await getUser();
  const next = encodeURIComponent(`/invito/${token}`);
  return (
    <Card className="p-6">
      <h1 className="text-lg font-semibold tracking-tight">Sei stato invitato su ServiceDue</h1>
      {user ? (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            Accetta l&apos;invito con l&apos;account <strong className="text-foreground">{user.email}</strong>.
            L&apos;invito deve essere stato inviato a questo indirizzo.
          </p>
          <ActionButton className="mt-5 w-full" action={acceptInvitation.bind(null, token)}>
            Accetta invito
          </ActionButton>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            Accedi o crea un account con l&apos;indirizzo email a cui è stato inviato l&apos;invito, poi torna su questa pagina.
          </p>
          <div className="mt-5 grid gap-2">
            <Button asChild>
              <Link href={`/login?next=${next}`}>Accedi</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/registrati">Crea un account</Link>
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
