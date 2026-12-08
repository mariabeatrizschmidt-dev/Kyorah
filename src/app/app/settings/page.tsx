import Link from "next/link";
import { getSession } from "@/lib/session";
import { getBillingHistory, getUsageSummary } from "@/lib/usage";
import { PLAN_ENTITLEMENTS } from "@/lib/entitlements";
import { AppPageHeader } from "@/components/app-page-header";
import { MemorySettings } from "@/components/memory-settings";

export default async function SettingsPage() {
  const session = await getSession();
  let usage: Awaited<ReturnType<typeof getUsageSummary>> | null = null;
  let billingHistory: Awaited<ReturnType<typeof getBillingHistory>> | null = null;
  if (session?.user?.id) {
    try {
      usage = await getUsageSummary(session.user.id);
    } catch (error) {
      console.error("Settings could not load subscription usage", error);
    }
    try {
      billingHistory = await getBillingHistory(session.user.id);
    } catch (error) {
      console.error("Settings could not load billing history", error);
    }
  }
  const plan = usage ? PLAN_ENTITLEMENTS[usage.planId] : null;
  const statusLabel = usage?.status === "active"
    ? "Ativo"
    : usage?.status === "trialing"
      ? "Em avaliação"
      : usage?.status === "past_due"
        ? "Pagamento pendente"
        : usage?.status === "expired"
          ? "Expirado"
          : usage?.status === "canceled"
            ? "Cancelado"
            : "Não disponível";
  return (
    <section className="ke-page">
      <AppPageHeader eyebrow="Conta e preferências" title="Configurações" />
      <div className="max-w-3xl divide-y divide-white/10 border-y border-white/10">
        <div className="py-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-medium">Plano atual</h2>
              <p className="mt-1 text-xs text-zinc-500">
                {plan ? `${plan.name} · R$ ${plan.price.toFixed(2).replace(".", ",")}/mês · preço proposto` : "Plano indisponível"}
              </p>
            </div>
            <span className="rounded-full border border-violet-400/20 bg-violet-500/10 px-3 py-1 text-[10px] uppercase tracking-wider text-violet-200">
              {statusLabel}
            </span>
          </div>
          {usage && (
            <div className="mt-5 space-y-3">
              {[
                ["Pool híbrida", usage.normal.used, usage.normal.limit],
                ["Maena", usage.tools.maena.used, usage.tools.maena.limit],
                ["Pesquisa Web", usage.tools.web_research.used, usage.tools.web_research.limit],
                ["Arquivos", usage.tools.files.used, usage.tools.files.limit],
                ["Análise de dados", usage.tools.data_analysis.used, usage.tools.data_analysis.limit],
                ["WIMI", usage.tools.wimi.used, usage.tools.wimi.limit],
                ["Auvren", usage.tools.auvren.used, usage.tools.auvren.limit],
              ].map(([label, used, limit]) => {
                const usedNumber = Number(used);
                const limitNumber = Number(limit);
                const percentage = limitNumber > 0 ? Math.min(100, (usedNumber / limitNumber) * 100) : 0;
                return (
                  <div key={String(label)}>
                    <div className="mb-1.5 flex justify-between text-[11px] text-zinc-500">
                      <span>{String(label)}</span>
                      <span>{usedNumber} / {limitNumber}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                      <div className="h-full rounded-full bg-violet-400" style={{ width: `${percentage}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {usage && (
            <p className="mt-3 text-[10px] text-zinc-600">
              Maena é contabilizada separadamente e não consome a pool híbrida.
            </p>
          )}
          <p className="mt-4 text-xs text-zinc-600">
            Renovação: {usage ? new Date(usage.periodEnd).toLocaleDateString("pt-BR") : "Não disponível"}
          </p>
          <Link href="/app/plans" className="mt-3 inline-flex text-xs text-violet-300 hover:text-violet-200">
            Comparar planos
          </Link>
        </div>
        <div className="py-5">
          <h2 className="text-sm font-medium">Conta e autenticação</h2>
          <p className="mt-1 text-xs text-zinc-500">{session?.user?.email ?? "Conta conectada"}</p>
          <p className="mt-2 text-xs text-zinc-600">Entre com sua conta Google para acessar o Kyorah.</p>
        </div>
        <div className="py-5">
          <h2 className="text-sm font-medium">Central de notificações</h2>
          <p className="mt-1 text-xs leading-5 text-zinc-500">
            Acesse o sino no cabeçalho para ver atualizações da sua conta, limites de uso e operações de IA. Notificações internas são persistentes; e-mail e push não estão habilitados.
          </p>
        </div>
        <div className="py-5">
          <MemorySettings />
        </div>
        <div className="py-5">
          <h2 className="text-sm font-medium">Preferência de aparência</h2>
          <p className="mt-1 text-xs text-zinc-500">Altere o tema pelo botão de configurações no cabeçalho.</p>
        </div>
        <div className="py-5">
          <h2 className="text-sm font-medium">Integrações</h2>
          <p className="mt-1 text-xs text-zinc-500">Os serviços de inteligência e autenticação são gerenciados pela plataforma.</p>
        </div>
        <div className="py-5">
          <h2 className="text-sm font-medium">Histórico comercial</h2>
          {billingHistory ? (
            <div className="mt-3 space-y-4 text-xs text-zinc-500">
              <div>
                <p className="text-zinc-300">Alterações de plano</p>
                {billingHistory.changes.length ? (
                  <ul className="mt-1 space-y-1">
                    {billingHistory.changes.map((change) => (
                      <li key={`${change.eventType}-${change.effectiveAt}`}>
                        {change.eventType} · {change.planId} · {new Date(change.effectiveAt).toLocaleDateString("pt-BR")}
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-1">Nenhuma alteração registrada.</p>}
              </div>
              <div>
                <p className="text-zinc-300">Pagamentos</p>
                {billingHistory.payments.length ? (
                  <ul className="mt-1 space-y-1">
                    {billingHistory.payments.map((payment) => (
                      <li key={`${payment.provider}-${payment.providerPaymentId}`}>
                        {payment.status} · {payment.currency} {(Number(payment.amountMinor) / 100).toFixed(2)}
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-1">Ainda não há pagamentos registrados.</p>}
              </div>
            </div>
          ) : (
            <p className="mt-1 text-xs text-amber-200/70">Não foi possível carregar o histórico comercial.</p>
          )}
        </div>
      </div>
    </section>
  );
}
