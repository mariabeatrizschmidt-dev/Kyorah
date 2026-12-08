
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admin";
import { AdminUsers } from "@/components/admin/admin-users";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login");
  }

  if (!isAdminEmail(session.user.email)) {
    redirect("/app");
  }

  return (
    <main className="min-h-screen bg-[#080910] text-white">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-40 top-0 h-[450px] w-[450px] rounded-full bg-violet-600/[0.07] blur-[150px]" />
        <div className="absolute -right-40 bottom-0 h-[450px] w-[450px] rounded-full bg-cyan-500/[0.05] blur-[150px]" />
      </div>

      <div className="relative mx-auto min-h-screen max-w-[1500px] px-5 py-8 sm:px-8 lg:px-12">
        <header className="flex flex-wrap items-center justify-between gap-5 border-b border-white/[0.08] pb-7">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-300/20 bg-violet-400/10">
                <span className="text-lg font-semibold text-violet-200">K</span>
              </div>
              <div>
                <p className="text-sm font-semibold tracking-[0.16em]">
                  KYORAH <span className="text-violet-300">ADMIN</span>
                </p>
                <p className="text-[9px] tracking-[0.2em] text-zinc-500">
                  EXODUM CONTROL CENTER
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="rounded-full border border-emerald-400/20 bg-emerald-400/[0.07] px-3 py-1.5 text-[10px] text-emerald-300">
              Administrador autorizado
            </span>
            <a
              href="/app"
              className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-400 transition hover:bg-white/[0.05] hover:text-white"
            >
              Voltar à Kyorah
            </a>
          </div>
        </header>

        <section className="py-12">
          <p className="text-[10px] font-semibold tracking-[0.25em] text-violet-300">
            OMNIA / ADMINISTRATION
          </p>
          <h1 className="mt-3 text-3xl font-medium tracking-tight sm:text-4xl">
            Central administrativa
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-500">
            Gerencie usuários, acompanhe a operação e administre os recursos
            da plataforma Kyorah Exodum.
          </p>
          <p className="mt-4 text-xs text-zinc-600">
            Sessão: {session.user.email}
          </p>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              title: "Usuários",
              description: "Pesquisar e consultar contas cadastradas.",
              icon: "01",
              active: true,
            },
            {
              title: "Assinaturas",
              description: "Planos, status e ciclos de cobrança.",
              icon: "02",
              active: false,
            },
            {
              title: "Créditos e utilização",
              description: "Consumo, saldos e eventos de utilização.",
              icon: "03",
              active: false,
            },
            {
              title: "Modelos de IA",
              description: "Catálogo e disponibilidade dos modelos.",
              icon: "04",
              active: false,
            },
          ].map((item) => (
            <article
              key={item.title}
              className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] tracking-[0.2em] text-zinc-600">
                  MÓDULO {item.icon}
                </span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    item.active ? "bg-emerald-400" : "bg-zinc-700"
                  }`}
                />
              </div>
              <h2 className="mt-5 text-base font-medium">{item.title}</h2>
              <p className="mt-2 text-xs leading-5 text-zinc-500">
                {item.description}
              </p>
              <p className="mt-5 text-[9px] uppercase tracking-[0.16em] text-zinc-600">
                {item.active ? "Disponível" : "Próxima implementação"}
              </p>
            </article>
          ))}
        </section>

        <section className="mt-10">
          <div className="mb-5">
            <p className="text-[10px] tracking-[0.2em] text-violet-300">
              ACCOUNT MANAGEMENT
            </p>
            <h2 className="mt-2 text-xl font-medium">Gestão de usuários</h2>
            <p className="mt-2 text-xs text-zinc-500">
              Consulte contas registradas na plataforma.
            </p>
          </div>

          <AdminUsers />
        </section>

        <footer className="mt-16 border-t border-white/[0.07] py-6">
          <p className="text-[9px] tracking-[0.18em] text-zinc-600">
            OMNIA | APEIRONlabs — POWERED BY EVORIAN
          </p>
        </footer>
      </div>
    </main>
  );
}
