import Link from "next/link";
import { getSession } from "@/lib/session";
import { getDb } from "@/lib/db";
import { MODELS } from "@/lib/models";
import { AppPageHeader } from "@/components/app-page-header";

export default async function LibraryPage() {
  const session = await getSession();
  const conversations: Array<{
    id: string;
    title: string;
    model_id: string;
    updated_at: string;
  }> = [];
  let databaseUnavailable = false;

  if (session?.user?.id) {
    try {
      const db = getDb();
      const rows = await db`
        SELECT id, title, model_id, updated_at
        FROM conversations
        WHERE user_id = ${session.user.id}
        ORDER BY updated_at DESC
        LIMIT 50
      `;
      conversations.push(...(rows as typeof conversations));
    } catch {
      databaseUnavailable = true;
    }
  }

  return (
    <section className="ke-page">
      <AppPageHeader
        eyebrow="Conversas da conta"
        title="Histórico de chats"
        description="Conversas persistidas na sua conta."
      />

      {databaseUnavailable ? (
        <p role="alert" className="mt-8 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] p-5 text-sm text-amber-200">
          Não foi possível acessar seu histórico neste momento. Tente novamente em instantes.
        </p>
      ) : conversations.length ? (
        <div className="mt-8 grid gap-3">
          {conversations.map((conversation) => {
            const model = MODELS.find((item) => item.id === conversation.model_id);
            return (
              <Link
                key={conversation.id}
                href={`/app?conversation=${conversation.id}`}
                className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-5 transition hover:border-white/[0.16] hover:bg-white/[0.04]"
              >
                <div className="flex items-center justify-between gap-4">
                  <p className="truncate text-sm text-zinc-200">{conversation.title}</p>
                  <span className="shrink-0 text-[10px] text-zinc-600">
                    {model?.name ?? conversation.model_id}
                  </span>
                </div>
                <p className="mt-2 text-[10px] text-zinc-600">
                  Atualizada em {new Date(conversation.updated_at).toLocaleString("pt-BR")}
                </p>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="mt-10 rounded-xl border border-dashed border-white/15 p-10 text-center">
          <p className="text-sm text-zinc-400">Nenhuma conversa persistida.</p>
          <Link href="/app" className="mt-3 inline-block text-xs text-violet-300">
            Abrir o workspace
          </Link>
        </div>
      )}
    </section>
  );
}
