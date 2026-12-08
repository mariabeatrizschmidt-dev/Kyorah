"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Brain, LoaderCircle, Plus, Trash2 } from "lucide-react";

type Memory = {
  id: string;
  category: string;
  content: string;
  importance: number;
  source: string;
};

type MemoryState = {
  memoryEnabled: boolean;
  memories: Memory[];
};

export function MemorySettings() {
  const [state, setState] = useState<MemoryState>({ memoryEnabled: false, memories: [] });
  const [category, setCategory] = useState("general");
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    try {
      const response = await fetch("/api/memories", { cache: "no-store" });
      const data = await response.json() as {
        error?: string;
        settings?: { memoryEnabled?: boolean };
        memories?: Memory[];
      };
      if (!response.ok) throw new Error(data.error || "Não foi possível carregar a memória.");
      setState({
        memoryEnabled: data.settings?.memoryEnabled === true,
        memories: Array.isArray(data.memories) ? data.memories : [],
      });
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível carregar a memória.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function updateEnabled(memoryEnabled: boolean) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memoryEnabled }),
      });
      const data = await response.json() as { error?: string; settings?: { memoryEnabled?: boolean } };
      if (!response.ok) throw new Error(data.error || "Não foi possível atualizar a memória.");
      setState((current) => ({
        ...current,
        memoryEnabled: data.settings?.memoryEnabled === true,
      }));
      setNotice(memoryEnabled ? "Memória ativada." : "Memória desativada. As informações salvas foram mantidas.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível atualizar a memória.");
    } finally {
      setSaving(false);
    }
  }

  async function addMemory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!content.trim() || !state.memoryEnabled) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: category.trim() || "general", content: content.trim() }),
      });
      const data = await response.json() as { error?: string; memory?: Memory };
      if (!response.ok || !data.memory) throw new Error(data.error || "Não foi possível salvar esta memória.");
      setState((current) => ({ ...current, memories: [data.memory!, ...current.memories] }));
      setContent("");
      setNotice("Informação adicionada à memória.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar esta memória.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteMemory(id: string) {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/memories", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível excluir esta memória.");
      setState((current) => ({
        ...current,
        memories: current.memories.filter((memory) => memory.id !== id),
      }));
      setNotice("Informação removida da memória.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível excluir esta memória.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="memory-settings-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="memory-settings-title" className="flex items-center gap-2 text-sm font-medium">
            <Brain className="h-4 w-4 text-violet-200" />
            Memória da conta
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-zinc-500">
            Diferente do histórico de conversas, a memória guarda apenas informações adicionadas por você para personalizar respostas. Ela é privada da sua conta.
          </p>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-[10px] text-zinc-400">
          <span>{state.memoryEnabled ? "Ativada" : "Desativada"}</span>
          <input
            type="checkbox"
            checked={state.memoryEnabled}
            disabled={loading || saving}
            onChange={(event) => void updateEnabled(event.target.checked)}
            aria-label="Ativar memória persistente"
            className="accent-violet-400"
          />
        </label>
      </div>

      {loading ? (
        <p role="status" className="mt-4 flex items-center gap-2 text-xs text-zinc-500">
          <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          Carregando memória
        </p>
      ) : state.memoryEnabled ? (
        <>
          <form onSubmit={(event) => void addMemory(event)} className="mt-4 grid gap-2 sm:grid-cols-[140px_1fr_auto]">
            <label className="sr-only" htmlFor="memory-category">Categoria</label>
            <input
              id="memory-category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              maxLength={60}
              placeholder="Categoria"
              className="min-h-10 rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 text-xs text-zinc-200 outline-none focus:border-violet-300/40"
            />
            <label className="sr-only" htmlFor="memory-content">Informação para lembrar</label>
            <input
              id="memory-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={2000}
              placeholder="Escreva algo que deseja manter em memória"
              className="min-h-10 min-w-0 rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 text-xs text-zinc-200 outline-none focus:border-violet-300/40"
            />
            <button type="submit" disabled={saving || !content.trim()} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-violet-300/20 bg-violet-300/[0.07] px-3 text-xs text-violet-100 disabled:opacity-40">
              <Plus className="h-3.5 w-3.5" />
              Adicionar
            </button>
          </form>
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {state.memories.map((memory) => (
              <li key={memory.id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[9px] uppercase tracking-[0.12em] text-violet-200/65">{memory.category}</p>
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-zinc-300">{memory.content}</p>
                  <p className="mt-1 text-[9px] text-zinc-600">
                    {memory.source === "user" ? "Adicionada por você" : "Fonte: sistema"} · importância {memory.importance}/5
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void deleteMemory(memory.id)}
                  aria-label="Excluir informação da memória"
                  title="Excluir"
                  className="rounded-md p-1.5 text-zinc-600 transition hover:bg-red-400/[0.08] hover:text-red-200 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
            {!state.memories.length && (
              <li className="py-4 text-xs text-zinc-600">Nenhuma informação salva. Você controla o que é adicionado.</li>
            )}
          </ul>
        </>
      ) : (
        <p className="mt-4 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[11px] leading-5 text-zinc-600">
          Quando desativada, as respostas não usam memória persistente. As informações existentes ficam preservadas e podem ser removidas ao reativá-la.
        </p>
      )}

      {error && <p role="alert" className="mt-3 text-xs text-amber-200">{error}</p>}
      {notice && <p role="status" className="mt-3 text-xs text-cyan-200/80">{notice}</p>}
    </section>
  );
}
