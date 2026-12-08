"use client";

import { memo, useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import NextImage from "next/image";
import "katex/dist/katex.min.css";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  X,
} from "lucide-react";
import "./chat-message.css";

const MermaidDiagram = dynamic(
  () => import("@/components/mermaid-diagram").then((module) => module.MermaidDiagram),
  {
    ssr: false,
    loading: () => <div aria-label="Carregando diagrama" className="my-4 h-24 animate-pulse rounded-xl bg-white/[0.04]" />,
  },
);

export type ProviderUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

export type ChatAttachmentReference = {
  id: string;
  filename: string;
  contentType: string;
  byteSize: number;
  contentUrl?: string;
  previewUrl?: string;
  processingStatus?: string;
};

export type ChatMessageData = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
  modelId?: string | null;
  providerModel?: string | null;
  providerUsage?: ProviderUsage | null;
  attachments?: ChatAttachmentReference[];
};

type Vote = "like" | "dislike";

type ChatMessageProps = {
  message: ChatMessageData;
  modelName: string;
  isStreaming: boolean;
  isSpeaking: boolean;
  canEdit: boolean;
  canRegenerate: boolean;
  vote?: Vote;
  branchIndex?: number;
  branchCount?: number;
  onCopy: (message: ChatMessageData) => void;
  onEdit: (message: ChatMessageData) => void;
  onRegenerate: (message: ChatMessageData) => void;
  onVote: (messageId: string, vote: Vote) => void;
  onSpeak: (message: ChatMessageData) => void;
  onSelectBranch: (messageId: string, index: number) => void;
};

function plainText(children: ReactNode): string {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(plainText).join("");
  if (children && typeof children === "object" && "props" in children) {
    return plainText((children.props as { children?: ReactNode }).children);
  }
  return "";
}

function mediaKind(href: string): "video" | "audio" | null {
  const cleanHref = href.split(/[?#]/, 1)[0].toLowerCase();
  if (/\.(mp4|webm|mov|ogv)$/.test(cleanHref)) return "video";
  if (/\.(mp3|wav|ogg|m4a|aac|flac)$/.test(cleanHref)) return "audio";
  return null;
}

function attachmentFormat(contentType: string, filename: string) {
  const extension = filename.split(".").pop()?.toUpperCase();
  if (contentType.startsWith("image/")) return `Imagem ${extension || ""}`.trim();
  if (contentType === "application/pdf") return "PDF";
  if (contentType.includes("wordprocessingml")) return "DOCX";
  if (contentType.includes("spreadsheetml")) return "XLSX";
  if (contentType.includes("presentationml")) return "PPTX";
  if (contentType === "text/csv") return "CSV";
  if (contentType.startsWith("audio/")) return `Áudio ${extension || ""}`.trim();
  if (contentType.startsWith("video/")) return `Vídeo ${extension || ""}`.trim();
  return extension || "Arquivo";
}

function ChatMessageContent({
  message,
  modelName,
  isStreaming,
  isSpeaking,
  canEdit,
  canRegenerate,
  vote,
  branchIndex,
  branchCount,
  onCopy,
  onEdit,
  onRegenerate,
  onVote,
  onSpeak,
  onSelectBranch,
}: ChatMessageProps) {
  const [lightboxImage, setLightboxImage] = useState("");

  useEffect(() => {
    if (!lightboxImage) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightboxImage("");
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [lightboxImage]);

  const markdownComponents: Components = {
    pre({ children }) {
      return <>{children}</>;
    },
    code({ className, children }) {
      const language = /language-([\w-]+)/.exec(className || "")?.[1] || "";
      const codeText = plainText(children).replace(/\n$/, "");
      const isBlock = Boolean(language) || plainText(children).includes("\n");
      if (!isBlock) {
        return <code className="chat-inline-code">{children}</code>;
      }
      if (language === "mermaid") {
        return <MermaidDiagram chart={codeText} />;
      }
      return (
        <div className="chat-code-block">
          <div className="chat-code-header">
            <span>{language || "código"}</span>
            <button type="button" onClick={() => onCopy({ ...message, content: codeText })} aria-label="Copiar código">
              <Copy className="h-3.5 w-3.5" />
              Copiar
            </button>
          </div>
          <pre><code className={className}>{children}</code></pre>
        </div>
      );
    },
    table({ children }) {
      return <div className="chat-table-wrap"><table>{children}</table></div>;
    },
    a({ href, children }) {
      if (!href) return <>{children}</>;
      const kind = mediaKind(href);
      if (kind === "video") {
        return <video className="chat-video" controls preload="metadata" src={href} />;
      }
      if (kind === "audio") {
        return <audio className="chat-audio" controls preload="metadata" src={href} />;
      }
      return <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>;
    },
    img({ src, alt }) {
      if (!src) return null;
      return (
        <button
          type="button"
          className="chat-image-button"
          onClick={() => setLightboxImage(src)}
          aria-label={`Ampliar imagem${alt ? `: ${alt}` : ""}`}
        >
          <NextImage
            src={src}
            width={1200}
            height={800}
            unoptimized
            alt={alt || ""}
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        </button>
      );
    },
  };

  return (
    <>
      <article
        className={`chat-message ${
          message.role === "user" ? "chat-message--user" : "chat-message--assistant"
        }`}
      >
        <header className="chat-message__header">
          <span className="chat-message__avatar">{message.role === "user" ? "Você" : "K"}</span>
          <span className="chat-message__author">{message.role === "user" ? "Você" : "Kyorah"}</span>
          {message.role === "assistant" && (
            <span className="chat-message__model">{modelName}</span>
          )}
          <time dateTime={message.created_at}>
            {new Date(message.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          </time>
        </header>

        {message.role === "assistant" ? (
          isStreaming ? (
            <div className="chat-markdown chat-markdown--streaming">
              {message.content}
              <span className="chat-stream-caret" aria-hidden="true" />
            </div>
          ) : (
            <div className="chat-markdown">
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkMath]}
                rehypePlugins={[rehypeKatex, rehypeHighlight]}
                components={markdownComponents}
              >
                {message.content}
              </ReactMarkdown>
            </div>
          )
        ) : (
          <>
            <div className="chat-user-content">{message.content}</div>
            {!!message.attachments?.length && (
              <div className="mt-3 flex flex-wrap gap-2">
                {message.attachments.map((attachment) => (
                  <a
                    key={attachment.id}
                    href={attachment.contentUrl || attachment.previewUrl || undefined}
                    target={attachment.contentUrl ? undefined : "_blank"}
                    rel={attachment.contentUrl ? undefined : "noreferrer"}
                    aria-label={`Abrir anexo ${attachment.filename}, ${attachmentFormat(attachment.contentType, attachment.filename)}, ${(attachment.byteSize / 1024).toFixed(0)} KB`}
                    title={attachment.contentUrl ? "Abrir arquivo privado da conversa" : "Visualização temporária do anexo"}
                    className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.035] px-2.5 py-1.5 text-xs text-zinc-300"
                  >
                    {attachment.previewUrl || attachment.contentType.startsWith("image/") ? (
                      <NextImage
                        src={attachment.previewUrl || attachment.contentUrl || ""}
                        width={48}
                        height={48}
                        unoptimized
                        alt=""
                        className="h-10 w-10 rounded object-cover"
                      />
                    ) : null}
                    <span className="max-w-56 truncate">{attachment.filename}</span>
                    <span className="shrink-0 rounded bg-white/[0.055] px-1.5 py-0.5 text-[9px] text-zinc-400">
                      {attachmentFormat(attachment.contentType, attachment.filename)}
                    </span>
                    <span className="shrink-0 text-zinc-500">{(attachment.byteSize / 1024).toFixed(0)} KB</span>
                    {attachment.contentUrl && (
                      <span className="sr-only">
                        {attachment.processingStatus === "partial"
                          ? "Conteúdo parcialmente extraído."
                          : "Anexo armazenado com acesso privado."}
                      </span>
                    )}
                  </a>
                ))}
              </div>
            )}
          </>
        )}

        {!isStreaming && (
          <footer className="chat-message__actions">
            {message.role === "user" ? (
              canEdit && (
                <button type="button" onClick={() => onEdit(message)} aria-label="Editar pergunta" title="Editar pergunta">
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </button>
              )
            ) : (
              <>
                <button type="button" onClick={() => onCopy(message)} aria-label="Copiar resposta" title="Copiar resposta">
                  <Copy className="h-3.5 w-3.5" />
                  Copiar
                </button>
                {canRegenerate && (
                  <button type="button" onClick={() => onRegenerate(message)} aria-label="Gerar novamente" title="Gerar novamente">
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refazer
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onVote(message.id, "like")}
                  aria-label="Gostei da resposta"
                  aria-pressed={vote === "like"}
                  title="Gostei"
                  className={vote === "like" ? "is-selected" : ""}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onVote(message.id, "dislike")}
                  aria-label="Não gostei da resposta"
                  aria-pressed={vote === "dislike"}
                  title="Não gostei"
                  className={vote === "dislike" ? "is-selected" : ""}
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onSpeak(message)}
                  aria-label={isSpeaking ? "Parar leitura em voz alta" : "Ouvir resposta"}
                  aria-pressed={isSpeaking}
                  title={isSpeaking ? "Parar leitura" : "Ouvir"}
                  className={isSpeaking ? "is-selected" : ""}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
                <span
                  className="chat-token-count"
                  title={message.providerUsage
                    ? `${message.providerUsage.inputTokens} tokens de entrada · ${message.providerUsage.outputTokens} tokens de saída`
                    : "Estimativa aproximada: 1 token para cada 4 caracteres"}
                >
                  {message.providerUsage
                    ? `${message.providerUsage.totalTokens} tokens`
                    : `~${Math.ceil(message.content.length / 4)} tokens`}
                </span>
              </>
            )}
          </footer>
        )}

        {message.role === "assistant" && branchCount && branchCount > 1 && branchIndex !== undefined && (
          <nav className="chat-branch-control" aria-label="Versões da resposta">
            <button
              type="button"
              onClick={() => onSelectBranch(message.id, (branchIndex - 1 + branchCount) % branchCount)}
              aria-label="Versão anterior"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span>{branchIndex + 1}/{branchCount}</span>
            <button
              type="button"
              onClick={() => onSelectBranch(message.id, (branchIndex + 1) % branchCount)}
              aria-label="Próxima versão"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </nav>
        )}
      </article>

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Imagem ampliada"
          className="chat-lightbox"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setLightboxImage("");
          }}
        >
          <button type="button" onClick={() => setLightboxImage("")} aria-label="Fechar imagem">
            <X className="h-5 w-5" />
          </button>
          <NextImage
            src={lightboxImage}
            width={1920}
            height={1080}
            unoptimized
            alt="Imagem ampliada da resposta"
            referrerPolicy="no-referrer"
          />
        </div>
      )}
    </>
  );
}

export const ChatMessage = memo(ChatMessageContent, (previous, next) =>
  previous.message === next.message &&
  previous.modelName === next.modelName &&
  previous.isStreaming === next.isStreaming &&
  previous.isSpeaking === next.isSpeaking &&
  previous.canEdit === next.canEdit &&
  previous.canRegenerate === next.canRegenerate &&
  previous.vote === next.vote &&
  previous.branchIndex === next.branchIndex &&
  previous.branchCount === next.branchCount
);

export type { Vote as ChatMessageVote };
