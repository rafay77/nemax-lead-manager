import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { Shell } from "@/components/Shell";
import { ClientFields } from "@/components/ClientFields";
import { saveClient } from "@/app/actions";

export const metadata = { title: "Add client" };

export default async function NewClient({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const me = await requireAdmin();
  const { err } = await searchParams;
  return (
    <Shell me={me} active="Active clients" title="Add client">
      <form action={saveClient} className="card lm-narrow">
        {err && <p className="lm-err">{err}</p>}
        <p className="muted lm-form">Saved as waiting for payment. Add the payment proof on the next screen to make them a client.</p>
        <ClientFields isNew />
        <div className="set-actions"><button className="btn btn-pri">Add client</button><Link href="/clients" className="btn btn-sec">Cancel</Link></div>
      </form>
    </Shell>
  );
}
