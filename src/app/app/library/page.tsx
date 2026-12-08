"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, FileText, Folder, LoaderCircle, Trash2 } from "lucide-react";
import { AppPageHeader } from "@/components/app-page-header";

type LibraryAttachment = {
  id: string;
  filename: string;
  content_type: string;
  byte_size: number;
  created_at: string;
  conversation_id: string;
  conversation_title: string;
};

export default function LibraryPage() {
  const [attachments, setAttachments] = useState<LibraryAttachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAttachments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/attachments", { cache: "no-store" });
      const data = await response.json() as { attachments?: LibraryAttachment[]; error?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível carregar a biblioteca.");
      setAttachments(Array.isArray(data.attachments) ? data.attachments : []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar a biblioteca.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAttachments();
  }, [loadAttachments]);

  async function deleteAttachment(attachmentId: string) {
    try {
      const response = await fetch(`/api/attachments?attachmentId=${encodeURIComponent(attachmentId)}`, {
        method: "DELETE",
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível excluir o arquivo.");
      setAttachments((current) => current.filter((attachment) => attachment.id !== attachmentId));
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Não foi possível excluir o arquivo.");
    }
  }

  return (
    <section className="ke-page ke-page--narrow">
      <AppPageHeader
        eyebrow="Materiais pessoais"
        title="Biblioteca"
        description="Arquivos de texto anexados às suas conversas ficam associados à sua conta e podem ser removidos a qualquer momento."
      />

      {error && (
        <div role="alert" className="mt-6 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3 text-sm text-rose-200">
          {error}
          <button type="button" onClick={() => void loadAttachments()} className="ml-3 text-rose-100 underline underline-offset-4">
            Tentar novamente
          </button>
        </div>
      )}

      {loading ? (
        <div className="mt-10 flex items-center justify-center gap-2 rounded-2xl border border-white/[0.08] p-12 text-sm text-zinc-500">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Carregando biblioteca
        </div>
      ) : attachments.length === 0 ? (
        <div className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-white/15 p-12 text-center">
          <Folder className="h-6 w-6 text-zinc-600" />
          <p className="mt-4 text-sm text-zinc-300">Nenhum arquivo salvo</p>
          <p className="mt-2 text-xs text-zinc-600">Anexe um arquivo de texto em uma conversa para encontrá-lo aqui.</p>
        </div>
      ) : (
        <ul className="mt-8 space-y-3">
          {attachments.map((attachment) => (
            <li key={attachment.id} className="flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4">
              <FileText className="h-5 w-5 shrink-0 text-violet-300" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-zinc-200">{attachment.filename}</p>
                <p className="mt-1 truncate text-xs text-zinc-500">
                  {attachment.conversation_title} · {new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(attachment.created_at))}
                  {" · "}{Math.max(1, Math.ceil(attachment.byte_size / 1024))} KB
                </p>
              </div>
              <Link
                href={`/app?conversation=${encodeURIComponent(attachment.conversation_id)}`}
                aria-label={`Abrir conversa ${attachment.conversation_title}`}
                className="rounded-lg p-2 text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
              >
                <ExternalLink className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={() => void deleteAttachment(attachment.id)}
                aria-label={`Excluir ${attachment.filename}`}
                className="rounded-lg p-2 text-zinc-500 transition hover:bg-rose-400/10 hover:text-rose-200"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
