import { PLAN_ENTITLEMENTS, PLAN_IDS } from "@/lib/entitlements";
import { getSession } from "@/lib/session";
import { getUsageSummary } from "@/lib/usage";
import { getPublicModels, MODELS } from "@/lib/models";
import { AppPageHeader } from "@/components/app-page-header";
import { Check } from "lucide-react";

const REFERENCE_BRL_PER_USD = 5.6934;

export default async function PlansPage() {
  const session = await getSession();
  let usage: Awaited<ReturnType<typeof getUsageSummary>> | null = null;
  if (session?.user?.id) {
    try {
      usage = await getUsageSummary(session.user.id);
    } catch (error) {
      console.error("Plans page could not resolve the current plan", error);
    }
  }
  const publishedModels = new Set(getPublicModels());

  return (
    <section className="ke-page ke-page--wide">
      <AppPageHeader
        eyebrow="Assinatura"
        title="Escolha seu plano"
        description="Valores e cotas abaixo são uma proposta comercial. A contratação e a cobrança de planos pagos ainda não estão disponíveis."
        centered
      />
      <div className="ke-plan-grid grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
        {PLAN_IDS.map((id) => {
          const plan = PLAN_ENTITLEMENTS[id];
          const current = usage?.planId === id;
          const eligibleModels = plan.allowedModels.map((modelId) => {
            const model = MODELS.find((item) => item.id === modelId);
            return model
              ? `${model.name} ${model.version}${publishedModels.has(modelId) ? "" : " · não publicado"}`
              : modelId;
          });
          return (
            <article key={id} data-current={current} className="ke-plan-card">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="ke-plan-label">Kyorah plan</p>
                  <h2>{plan.name}</h2>
                </div>
                {current && <span className="ke-plan-current">Plano atual</span>}
              </div>
              <p className="ke-plan-positioning">{plan.positioning}</p>
              <p className="ke-plan-price">
                <span>R$ {plan.price.toFixed(2).replace(".", ",")}</span>
                <small> / mês</small>
              </p>
              {plan.price > 0 && (
                <p className="ke-plan-currency">
                  ≈ US$ {(plan.price / REFERENCE_BRL_PER_USD).toFixed(2)} · câmbio de referência de 04/12/2026
                </p>
              )}
              <p className="ke-plan-note">Preço proposto · sem cobrança ativa</p>
              <div className="ke-plan-details">
                <div>
                  <p className="text-zinc-500">Modelos elegíveis</p>
                  <p className="mt-1 leading-5 text-zinc-300">{eligibleModels.join(", ")}</p>
                </div>
                <div>
                  <p className="text-zinc-500">Inteligência híbrida mensal</p>
                  <p className="mt-1 text-zinc-300">{plan.normalCredits.toLocaleString("pt-BR")} créditos compartilhados</p>
                </div>
                <div>
                  <p className="text-zinc-500">Maena Coder · cota independente</p>
                  <p className="mt-1 text-zinc-300">{plan.maenaRequests.toLocaleString("pt-BR")} solicitações; fora da pool híbrida</p>
                </div>
                <div>
                  <p className="text-zinc-500">Ferramentas mensais</p>
                  <ul className="mt-1 space-y-1 leading-5 text-zinc-300">
                    <li>Web Research: {plan.webResearch}</li>
                    <li>Arquivos: {plan.files} · limite do plano {plan.fileSizeMb} MB; limite técnico atual: 1 MB por arquivo</li>
                    <li>Análise de dados: {plan.dataAnalyses}</li>
                    <li>WIMI: {plan.wimiGenerations} gerações</li>
                    <li>Auvren Live: {plan.auvrenMinutes} minutos</li>
                    <li>Máximo por resposta: {plan.maxCompletionTokens.toLocaleString("pt-BR")} tokens</li>
                  </ul>
                </div>
              </div>
              <ul className="ke-plan-features">
                {plan.features.map((feature) => (
                  <li key={feature}><Check aria-hidden="true" />{feature}</li>
                ))}
              </ul>
              <button
                type="button"
                disabled
                title={current ? "Este é o plano atual da conta." : "O checkout ainda não foi configurado."}
                className="ke-plan-cta"
              >
                {current ? "Plano atual" : "Checkout indisponível"}
              </button>
            </article>
          );
        })}
      </div>
      <p className="mt-6 text-center text-[10px] leading-5 text-zinc-600">
        A conversão em USD é apenas uma referência cambial, não um preço de cobrança. A disponibilidade dos modelos pode variar conforme o plano e a disponibilidade do serviço.
      </p>
    </section>
  );
}
