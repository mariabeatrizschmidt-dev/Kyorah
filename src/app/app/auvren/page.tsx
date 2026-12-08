import Link from "next/link";
import "@/components/auvren/auvren.css";
import { AuvrenExperience } from "@/components/auvren/auvren-experience";
import { getUsageSummary } from "@/lib/usage";
import { getSession } from "@/lib/session";

export default async function AuvrenPage() {
  const session = await getSession();
  let usage: Awaited<ReturnType<typeof getUsageSummary>>;
  try {
    if (!session?.user?.id) {
      return <p className="p-8 text-sm text-zinc-400">Autenticação necessária.</p>;
    }
    usage = await getUsageSummary(session.user.id);
  } catch (error) {
    console.error("Auvren page could not resolve plan entitlements", error);
    return <p className="p-8 text-sm text-zinc-400">Não foi possível confirmar o acesso ao Auvren agora.</p>;
  }
  if (usage.tools.auvren.limit <= 0) {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-white/[0.08] bg-white/[0.025] p-8">
        <p className="text-xs uppercase tracking-[.22em] text-violet-300">Auvren Live</p>
        <h1 className="mt-3 text-2xl font-medium">Voz indisponível neste plano</h1>
        <p className="mt-3 text-sm text-zinc-500">
          A cota mensal de voz é zero no plano atual. Consulte os limites de cada plano.
        </p>
        <Link href="/app/plans" className="mt-6 inline-flex rounded-xl border border-white/10 px-4 py-2 text-sm text-zinc-300 hover:bg-white/[0.05]">
          Ver planos
        </Link>
      </section>
    );
  }
  return <AuvrenExperience />;
}
