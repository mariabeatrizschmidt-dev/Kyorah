
"use client";

import { useState, type FormEvent } from "react";

type AdminUser = {
  id: string;
  email: string | null;
  displayName: string | null;
  imageUrl: string | null;
};

type Subscription = {
  planId: "origin" | "ascend" | "elite" | "sommet";
  status: string;
  periodStart: string;
  periodEnd: string;
};

type SearchResponse = {
  users?: AdminUser[];
  message?: string;
  error?: string;
};

type SubscriptionResponse = {
  subscription?: Subscription;
  error?: string;
};

const PLANS = [
  { id: "origin", name: "ORIGIN", description: "Gratuito" },
  { id: "ascend", name: "ASCEND", description: "R$ 59,90/mês" },
  { id: "elite", name: "ÉLITE", description: "R$ 179,90/mês" },
  { id: "sommet", name: "SOMMET", description: "R$ 399,90/mês" },
] as const;

export function AdminUsers() {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<Subscription["planId"]>("origin");

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searched, setSearched] = useState(false);

  async function searchUsers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const normalized = query.trim();

    if (normalized.length < 2) {
      setError("Digite pelo menos 2 caracteres.");
      setUsers([]);
      setSearched(false);
      return;
    }

    setLoading(true);
    setError("");
    setMessage("");
    setSelectedUser(null);
    setSubscription(null);

    try {
      const response = await fetch(
        `/api/admin/users?q=${encodeURIComponent(normalized)}`,
        { cache: "no-store" },
      );

      const data = (await response.json()) as SearchResponse;

      if (!response.ok) {
        throw new Error(data.error || "Não foi possível pesquisar usuários.");
      }

      setUsers(data.users ?? []);
      setMessage(data.message ?? "");
      setSearched(true);
    } catch (err) {
      setUsers([]);
      setError(
        err instanceof Error ? err.message : "Erro ao pesquisar usuários.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function openProfile(user: AdminUser) {
    setSelectedUser(user);
    setSubscription(null);
    setSelectedPlan("origin");
    setProfileLoading(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/admin/subscriptions/${encodeURIComponent(user.id)}`,
        { cache: "no-store" },
      );

      const data = (await response.json()) as SubscriptionResponse;

      if (!response.ok || !data.subscription) {
        throw new Error(data.error || "Não foi possível carregar a assinatura.");
      }

      setSubscription(data.subscription);
      setSelectedPlan(data.subscription.planId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao carregar o perfil.",
      );
    } finally {
      setProfileLoading(false);
    }
  }

  async function saveChanges() {
    if (!selectedUser || !subscription) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/admin/subscriptions/${encodeURIComponent(selectedUser.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planId: selectedPlan }),
        },
      );

      const data = (await response.json()) as SubscriptionResponse;

      if (!response.ok || !data.subscription) {
        throw new Error(data.error || "Não foi possível salvar as alterações.");
      }

      setSubscription(data.subscription);
      setSelectedPlan(data.subscription.planId);
      setMessage("Alterações salvas com sucesso.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao salvar as alterações.",
      );
    } finally {
      setSaving(false);
    }
  }

  function closeProfile() {
    setSelectedUser(null);
    setSubscription(null);
    setError("");
    setMessage("");
  }

  const currentPlan = PLANS.find(
    (plan) => plan.id === subscription?.planId,
  );

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 sm:p-7">
        <form
          onSubmit={searchUsers}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <label htmlFor="admin-user-search" className="sr-only">
            Pesquisar usuários
          </label>

          <input
            id="admin-user-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Pesquisar por nome ou e-mail..."
            maxLength={100}
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-4 text-sm text-white outline-none transition placeholder:text-zinc-600 focus:border-violet-400/40"
          />

          <button
            type="submit"
            disabled={loading}
            className="min-h-12 rounded-xl border border-violet-300/20 bg-violet-400/10 px-6 text-xs font-medium text-violet-200 transition hover:bg-violet-400/20 disabled:opacity-50"
          >
            {loading ? "Pesquisando..." : "Pesquisar usuários"}
          </button>
        </form>

        {message && !selectedUser && (
          <p role="status" className="mt-4 text-xs text-emerald-300">
            {message}
          </p>
        )}

        {searched && (
          <div className="mt-6">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-xs text-zinc-400">Resultados encontrados</p>
              <span className="text-xs tabular-nums text-zinc-500">
                {users.length} / 20
              </span>
            </div>

            {users.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center">
                <p className="text-sm text-zinc-400">
                  Nenhum usuário encontrado.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {users.map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => openProfile(user)}
                    className="flex w-full items-center gap-3 py-4 text-left transition hover:bg-white/[0.035]"
                  >
                    {user.imageUrl ? (
                      <img
                        src={user.imageUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 rounded-full border border-white/10 object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-sm text-violet-200">
                        {(user.displayName || user.email || "?")
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-200">
                        {user.displayName || "Nome não informado"}
                      </p>
                      <p className="truncate text-xs text-zinc-500">
                        {user.email || "E-mail não informado"}
                      </p>
                    </div>

                    <span className="hidden rounded-lg border border-white/[0.07] px-2.5 py-1 text-[9px] text-zinc-500 sm:block">
                      {user.id.slice(0, 8)}
                    </span>

                    <span className="text-xs text-violet-300">
                      Abrir perfil →
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {!searched && !loading && (
          <div className="py-9 text-center">
            <p className="text-xs text-zinc-600">
              Os resultados da pesquisa aparecerão aqui.
            </p>
          </div>
        )}
      </section>

      {selectedUser && (
        <section className="rounded-2xl border border-violet-300/15 bg-white/[0.025] p-5 sm:p-7">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-300">
                Perfil do usuário
              </p>
              <h2 className="mt-2 text-xl font-semibold text-white">
                {selectedUser.displayName || "Usuário"}
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                {selectedUser.email || "E-mail não informado"}
              </p>
            </div>

            <button
              type="button"
              onClick={closeProfile}
              className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-400 transition hover:bg-white/5 hover:text-white"
            >
              Fechar
            </button>
          </div>

          <div className="mt-6 border-t border-white/[0.07] pt-6">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-300">
              Planos e Pagamentos
            </p>

            {profileLoading ? (
              <p className="mt-5 text-sm text-zinc-500">
                Carregando assinatura...
              </p>
            ) : subscription ? (
              <div className="mt-5 space-y-5">
                <div className="rounded-xl border border-white/[0.08] bg-black/20 p-4">
                  <p className="text-xs text-zinc-500">Plano atual</p>
                  <p className="mt-2 text-lg font-semibold text-white">
                    {currentPlan?.name || subscription.planId.toUpperCase()}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {currentPlan?.description}
                  </p>
                  <p className="mt-3 text-xs text-zinc-500">
                    Status:{" "}
                    <span className="text-zinc-300">
                      {subscription.status}
                    </span>
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="admin-plan"
                    className="mb-2 block text-xs font-medium text-zinc-400"
                  >
                    Upgrade / Downgrade
                  </label>

                  <select
                    id="admin-plan"
                    value={selectedPlan}
                    onChange={(event) =>
                      setSelectedPlan(
                        event.target.value as Subscription["planId"],
                      )
                    }
                    className="min-h-12 w-full rounded-xl border border-white/10 bg-[#11111a] px-4 text-sm text-white outline-none focus:border-violet-400/50"
                  >
                    {PLANS.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name} — {plan.description}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={saveChanges}
                  disabled={saving || selectedPlan === subscription.planId}
                  className="min-h-12 w-full rounded-xl border border-violet-300/20 bg-violet-400/15 px-5 text-xs font-semibold text-violet-200 transition hover:bg-violet-400/25 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
                >
                  {saving ? "Salvando..." : "Salvar Alterações"}
                </button>

                {message && (
                  <p role="status" className="text-xs text-emerald-300">
                    {message}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-5 text-sm text-zinc-500">
                Não foi possível carregar os dados da assinatura.
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-4 text-xs text-red-300">
              {error}
            </p>
          )}

          <p className="mt-5 break-all text-[10px] text-zinc-600">
            ID: {selectedUser.id}
          </p>
        </section>
      )}

      {error && !selectedUser && (
        <p role="alert" className="text-xs text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
