import { getModelAvailability, getPrimaryModel, getPublicModels, MODELS } from "@/lib/models";
import { getSession } from "@/lib/session";
import { getUsageSummary } from "@/lib/usage";
import { getPlan, isModelAllowed } from "@/lib/entitlements";
import { AppPageHeader } from "@/components/app-page-header";

export default async function ModelsPage() {
  const session = await getSession();
  let plan = getPlan("origin");
  if (session?.user?.id) {
    try {
      const usage = await getUsageSummary(session.user.id);
      plan = getPlan(usage.planId);
    } catch (error) {
      console.error("Kyorah model page could not resolve plan entitlements", error);
    }
  }
  const publicModels = getPublicModels();
  const primary = getPrimaryModel();
  const publishedModels = MODELS.filter((model) => publicModels.includes(model.id));

  return (
    <section className="ke-page">
      <AppPageHeader
        eyebrow="OMNIA Intelligence"
        title="Modelos"
        description="Conheça as inteligências disponíveis no Kyorah e o que cada uma pode fazer."
      />
      {publishedModels.length ? (
        <div className="mt-8 grid gap-3 md:grid-cols-2">
          {publishedModels.map((model, index) => {
            const planAvailable = isModelAllowed(plan.id, model.id);
            return (
            <article key={model.id} className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.18em] text-zinc-600">Modelo 0{index + 1}</p>
                  <h2 className="mt-2 text-lg font-medium text-zinc-100">
                    {model.name} <span className="text-sm font-normal text-zinc-500">{model.version}</span>
                  </h2>
                </div>
                <span className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[9px] text-zinc-400">
                  {!planAvailable
                    ? "Não incluído neste plano"
                    : getModelAvailability(model.id) === "disabled"
                    ? "Temporariamente indisponível"
                    : getModelAvailability(model.id) === "invalid"
                      ? "Indisponível no momento"
                    : model.id === primary
                      ? "Principal"
                      : "Configurado"}
                </span>
              </div>
              <p className="mt-2 text-xs text-zinc-500">{model.edition} · Família {model.family}</p>
              <p className="mt-3 text-xs leading-5 text-zinc-400">{model.description}</p>
            </article>
            );
          })}
        </div>
      ) : (
        <p className="mt-8 rounded-xl border border-white/10 p-6 text-sm text-zinc-400">
          Nenhum modelo está publicado e autorizado para este plano.
        </p>
      )}
      <p className="mt-8 text-center text-[10px] tracking-wide text-zinc-600">
        OMNIA | APEIRONlabs — Powered by EVORIAN
      </p>
    </section>
  );
}
