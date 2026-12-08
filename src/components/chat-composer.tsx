"use client";

import { useContext, useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import NextImage from "next/image";
import {
  AtSign,
  ArrowUp,
  Bot,
  BarChart3,
  Command,
  Check,
  ChevronDown,
  Globe,
  Mic,
  Paperclip,
  StopCircle,
  Sparkles,
  X,
} from "lucide-react";
import { ThinkingOrb } from "thinking-orbs";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { ModelCatalogContext } from "@/components/model-catalog-context";
import { Brand } from "@/components/brand";

export type PromptMenuKind = "mention" | "command";
export type PromptMenuAction = "agent" | "web-search";
export type PromptMenuOption = {
  label: string;
  description: string;
  insert: string;
  action?: PromptMenuAction;
};
export type ChatAttachment = {
  id: string;
  filename: string;
  contentType: string;
  byteSize: number;
  file: File;
  previewUrl?: string;
};
type ModelPickerPosition = {
  left: number;
  width: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
};
export type GenerationState =
  | "idle"
  | "thinking"
  | "streaming"
  | "completed"
  | "cancelled"
  | "error";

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

type ChatComposerProps = {
  prompt: string;
  onPromptChange: (value: string, cursor: number) => void;
  composerRef: RefObject<HTMLTextAreaElement>;
  busy: boolean;
  attachments: ChatAttachment[];
  onRemoveAttachment: (attachment: ChatAttachment) => void;
  onAttachFiles: (files: File[]) => void;
  promptMenu: PromptMenuKind | null;
  onClosePromptMenu: () => void;
  promptMenuOptions: PromptMenuOption[];
  activeMenuIndex: number;
  onActiveMenuIndexChange: (index: number) => void;
  onChoosePromptOption: (option: PromptMenuOption) => void;
  agentMode: boolean;
  onToggleAgentMode: () => void;
  webSearchEnabled: boolean;
  onToggleWebSearch: () => void;
  dataAnalysisEnabled: boolean;
  onToggleDataAnalysis: () => void;
  listening: boolean;
  onStartVoiceDictation: () => void;
  generationState: GenerationState;
  canCancelGeneration: boolean;
  hasConversation: boolean;
  hasMessages: boolean;
  canSend: boolean;
  onSend: () => void;
  onStop: () => void;
  onChooseStarterPrompt: (prompt: string) => void;
};

export function ChatComposer({
  prompt,
  onPromptChange,
  composerRef,
  busy,
  attachments,
  onRemoveAttachment,
  onAttachFiles,
  promptMenu,
  onClosePromptMenu,
  promptMenuOptions,
  activeMenuIndex,
  onActiveMenuIndexChange,
  onChoosePromptOption,
  agentMode,
  onToggleAgentMode,
  webSearchEnabled,
  onToggleWebSearch,
  dataAnalysisEnabled,
  onToggleDataAnalysis,
  listening,
  onStartVoiceDictation,
  generationState,
  canCancelGeneration,
  hasConversation,
  hasMessages,
  canSend,
  onSend,
  onStop,
  onChooseStarterPrompt,
}: ChatComposerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const modelPickerRef = useRef<HTMLDivElement>(null);
  const modelPickerButtonRef = useRef<HTMLButtonElement>(null);
  const modelOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [dragActive, setDragActive] = useState(false);
  const [starterMenuOpen, setStarterMenuOpen] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modelPickerPosition, setModelPickerPosition] = useState<ModelPickerPosition | null>(null);
  const [activeModelIndex, setActiveModelIndex] = useState(0);
  const reducedMotion = useReducedMotion();
  const { models, selectedModel, toolAccess } = useContext(ModelCatalogContext);
  const generating = generationState === "thinking" || generationState === "streaming";
  const selectedModelDetails = models.find((model) => model.id === selectedModel);
  const hasAvailableModel = models.some((model) => model.available);

  function measureModelPickerPosition(): ModelPickerPosition | null {
    const rect = modelPickerButtonRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const width = Math.min(360, Math.max(0, window.innerWidth - 32));
    const left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16));
    const availableAbove = rect.top - 28;
    if (availableAbove >= 140) {
      return {
        left,
        bottom: window.innerHeight - rect.top + 12,
        width,
        maxHeight: Math.min(360, availableAbove),
      };
    }
    const top = rect.bottom + 12;
    return {
      left,
      top,
      width,
      maxHeight: Math.max(0, Math.min(360, window.innerHeight - top - 16)),
    };
  }

  useEffect(() => {
    if (!modelPickerOpen) return;
    const updatePosition = () => {
      setModelPickerPosition(measureModelPickerPosition());
    };
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !modelPickerRef.current?.contains(event.target)) {
        setModelPickerOpen(false);
      }
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
    };
  }, [modelPickerOpen]);

  useEffect(() => {
    if (modelPickerOpen) modelOptionRefs.current[activeModelIndex]?.focus();
  }, [activeModelIndex, modelPickerOpen]);

  function getFirstAvailableModelIndex() {
    const selectedIndex = models.findIndex((model) => model.id === selectedModel && model.available);
    return selectedIndex >= 0 ? selectedIndex : models.findIndex((model) => model.available);
  }

  function moveActiveModel(direction: 1 | -1) {
    if (!models.length) return;
    for (let offset = 1; offset <= models.length; offset += 1) {
      const index = (activeModelIndex + direction * offset + models.length) % models.length;
      if (models[index].available) {
        setActiveModelIndex(index);
        return;
      }
    }
  }

  function chooseModel(modelId: string) {
    const model = models.find((item) => item.id === modelId && item.available);
    if (!model) return;
    window.dispatchEvent(new CustomEvent("kyorah:model-changed", { detail: model.id }));
    setModelPickerOpen(false);
    modelPickerButtonRef.current?.focus();
  }

  function openModelPicker() {
    setModelPickerPosition(measureModelPickerPosition());
    setActiveModelIndex(Math.max(0, getFirstAvailableModelIndex()));
    setModelPickerOpen(true);
  }

  return (
    <div
      className={`kyorah-composer group relative w-full shrink-0 ${hasMessages ? "mt-2 pb-2" : ""}`}
      onDragEnter={(event) => {
        event.preventDefault();
        setDragActive(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
          setDragActive(false);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragActive(false);
        onAttachFiles(Array.from(event.dataTransfer.files));
      }}
    >
      {starterMenuOpen && (
        <div className="kyorah-composer-suggestions absolute bottom-full left-0 z-30 mb-3 w-full max-w-[320px] rounded-2xl border border-white/[0.1] bg-[#111821]/[0.98] p-2 shadow-[0_20px_70px_rgba(0,0,0,0.48)] backdrop-blur-xl" role="menu" aria-label="Ideias para começar">
          <p className="px-2 py-1.5 text-[9px] font-semibold uppercase tracking-[0.15em] text-zinc-500">Comece por aqui</p>
          {[
            ["Desenvolver uma ideia", "Ajude-me a explorar esta ideia e desenvolver possibilidades: "],
            ["Escrever com clareza", "Ajude-me a escrever ou revisar este texto: "],
            ["Planejar em código", "Ajude-me a planejar ou implementar esta tarefa de programação: "],
          ].map(([label, starterPrompt]) => (
            <button key={label} type="button" role="menuitem" className="flex min-h-9 w-full items-center rounded-xl px-2.5 text-left text-[11px] text-zinc-300 transition hover:bg-white/[0.055] hover:text-white" onClick={() => { setStarterMenuOpen(false); onChooseStarterPrompt(starterPrompt); }}>
              {label}
            </button>
          ))}
        </div>
      )}
      {promptMenu && (
        <div
          role="listbox"
          aria-label={promptMenu === "mention" ? "Menções disponíveis" : "Comandos disponíveis"}
          className="kyorah-prompt-menu absolute bottom-full left-0 z-30 mb-3 max-h-64 w-full max-w-[360px] overflow-y-auto rounded-2xl border border-white/[0.1] bg-[#11121a] p-2 shadow-[0_20px_70px_rgba(0,0,0,0.6)] backdrop-blur-2xl"
        >
          <p className="flex items-center gap-2 px-2 py-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-zinc-600">
            {promptMenu === "mention" ? <AtSign className="h-3 w-3" /> : <Command className="h-3 w-3" />}
            {promptMenu === "mention" ? "Menções" : "Comandos"}
          </p>
          {promptMenuOptions.length ? promptMenuOptions.map((option, index) => (
            <button
              key={`${option.label}-${index}`}
              type="button"
              role="option"
              aria-selected={activeMenuIndex === index}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onChoosePromptOption(option)}
              className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                activeMenuIndex === index ? "bg-white/[0.07]" : "hover:bg-white/[0.045]"
              }`}
            >
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.035] text-violet-200/80">
                {option.action === "web-search" ? <Globe className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
              </span>
              <span>
                <span className="block text-xs text-zinc-200">{option.label}</span>
                <span className="mt-1 block text-[10px] leading-4 text-zinc-600">{option.description}</span>
              </span>
            </button>
          )) : (
            <p className="px-3 py-3 text-[10px] text-zinc-600">Nenhuma opção encontrada.</p>
          )}
        </div>
      )}

      <div className="kyorah-composer-glow absolute -inset-[1px] rounded-[23px] bg-gradient-to-r from-violet-500/50 via-cyan-400/35 to-blue-500/50 opacity-70 blur-[1px] transition duration-500 group-focus-within:opacity-100 group-focus-within:blur-[2px]" />

      <div className="kyorah-composer-surface relative rounded-[22px] border border-white/[0.11] bg-[#0d0f17]/95 shadow-[0_25px_90px_rgba(0,0,0,0.45)] backdrop-blur-2xl">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />

        {!!attachments.length && (
          <div className="flex flex-wrap gap-2 px-4 pt-4">
            {attachments.map((attachment) => (
              <span key={attachment.id} className="flex max-w-full items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.035] px-2.5 py-1.5 text-[10px] text-zinc-400">
                {attachment.previewUrl ? (
                  <NextImage
                    src={attachment.previewUrl}
                    width={64}
                    height={64}
                    unoptimized
                    alt=""
                    className="h-8 w-8 shrink-0 rounded object-cover"
                  />
                ) : (
                  <Paperclip className="h-3 w-3 shrink-0" />
                )}
                <span className="shrink-0 rounded bg-white/[0.055] px-1.5 py-0.5 text-[9px] text-violet-200/80">
                  {attachmentFormat(attachment.contentType, attachment.filename)}
                </span>
                <span className="max-w-48 truncate">{attachment.filename}</span>
                <span className="shrink-0 text-zinc-600">{(attachment.byteSize / 1024).toFixed(0)} KB</span>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Remover ${attachment.filename}`}
                  onClick={() => onRemoveAttachment(attachment)}
                  className="text-zinc-600 hover:text-zinc-200 disabled:opacity-40"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <textarea
          ref={composerRef}
          disabled={busy}
          value={prompt}
          onChange={(event) => onPromptChange(event.target.value, event.target.selectionStart)}
          onPaste={(event) => {
            const pastedFiles = Array.from(event.clipboardData.files);
            if (!pastedFiles.length) return;
            event.preventDefault();
            onAttachFiles(pastedFiles);
          }}
          onKeyDown={(event) => {
            if (promptMenu && event.key === "Escape") {
              event.preventDefault();
              onClosePromptMenu();
              return;
            }
            if (promptMenu && promptMenuOptions.length && event.key === "ArrowDown") {
              event.preventDefault();
              onActiveMenuIndexChange((activeMenuIndex + 1) % promptMenuOptions.length);
              return;
            }
            if (promptMenu && promptMenuOptions.length && event.key === "ArrowUp") {
              event.preventDefault();
              onActiveMenuIndexChange((activeMenuIndex - 1 + promptMenuOptions.length) % promptMenuOptions.length);
              return;
            }
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              if (promptMenu && promptMenuOptions[activeMenuIndex]) {
                onChoosePromptOption(promptMenuOptions[activeMenuIndex]);
              } else {
                onSend();
              }
            }
          }}
          placeholder="Pergunte qualquer coisa. Digite @ para menções e / para atalhos."
          rows={1}
          className="kyorah-composer-input min-h-[72px] w-full resize-none overflow-y-hidden bg-transparent px-5 py-5 text-[14px] leading-7 text-zinc-100 outline-none placeholder:text-zinc-600 transition-[height] duration-150 disabled:opacity-60 sm:px-6"
        />

        {(agentMode || webSearchEnabled || dataAnalysisEnabled) && (
          <div className="flex flex-wrap gap-2 px-4 pb-3">
            {agentMode && <span className="kyorah-composer-mode kyorah-composer-mode--agent"><Bot className="h-3 w-3" /> Planejamento</span>}
            {webSearchEnabled && <span className="kyorah-composer-mode kyorah-composer-mode--search"><Globe className="h-3 w-3" /> Busca na web ao enviar</span>}
            {dataAnalysisEnabled && <span className="kyorah-composer-mode kyorah-composer-mode--search"><BarChart3 className="h-3 w-3" /> Análise de dados ao enviar</span>}
          </div>
        )}

        {dragActive && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[22px] border border-violet-300/40 bg-[#0d0f17]/90 text-xs text-violet-100 shadow-[inset_0_0_40px_rgba(167,139,250,0.12)]">
            Solte arquivos de texto para anexar
          </div>
        )}

        <div className="kyorah-composer-toolbar flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] bg-white/[0.015] px-4 py-3">
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Ideias para começar" aria-haspopup="menu" aria-expanded={starterMenuOpen} onClick={() => setStarterMenuOpen((open) => !open)} disabled={busy} title="Ideias para começar" className="kyorah-composer-tool flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-white/[0.05] hover:text-zinc-200 disabled:opacity-40">
              <Sparkles className="h-[17px] w-[17px]" />
            </button>
            <div className="kyorah-composer-model-wrap relative">
              <button
                ref={modelPickerButtonRef}
                type="button"
                disabled={!hasAvailableModel || busy}
                aria-label={selectedModelDetails
                  ? `Modelo selecionado: ${selectedModelDetails.name} ${selectedModelDetails.version} ${selectedModelDetails.edition}`
                  : "Modelos indisponíveis"}
                aria-haspopup="listbox"
                aria-expanded={modelPickerOpen}
                aria-controls="composer-model-listbox"
                onClick={() => {
                  if (modelPickerOpen) {
                    setModelPickerOpen(false);
                    return;
                  }
                  openModelPicker();
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    openModelPicker();
                  }
                }}
                className="kyorah-composer-model-select flex items-center justify-between gap-2 text-left disabled:opacity-50"
              >
                <Brand compact />
                <span className="kyorah-composer-model-label truncate">
                  {selectedModelDetails
                    ? `${selectedModelDetails.name} ${selectedModelDetails.version}`
                    : "Modelos indisponíveis"}
                </span>
                <ChevronDown className="h-3 w-3 shrink-0" aria-hidden="true" />
              </button>
              {modelPickerOpen && modelPickerPosition && typeof document !== "undefined" && createPortal(
                <div
                  ref={modelPickerRef}
                  id="composer-model-listbox"
                  role="listbox"
                  aria-label="Selecionar modelo de IA"
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                      setModelPickerOpen(false);
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      moveActiveModel(1);
                    } else if (event.key === "ArrowUp") {
                      event.preventDefault();
                      moveActiveModel(-1);
                    } else if (event.key === "Home" || event.key === "End") {
                      event.preventDefault();
                      const indexes = models
                        .map((model, index) => model.available ? index : -1)
                        .filter((index) => index >= 0);
                      const index = event.key === "Home" ? indexes[0] : indexes.at(-1);
                      if (index !== undefined) setActiveModelIndex(index);
                    } else if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      const model = models[activeModelIndex];
                      if (model?.available) chooseModel(model.id);
                    } else if (event.key === "Escape") {
                      event.preventDefault();
                      setModelPickerOpen(false);
                      modelPickerButtonRef.current?.focus();
                    }
                  }}
                  style={{
                    position: "fixed",
                    left: modelPickerPosition.left,
                    bottom: modelPickerPosition.bottom,
                    top: modelPickerPosition.top,
                    width: modelPickerPosition.width,
                    maxHeight: modelPickerPosition.maxHeight,
                  }}
                  className="z-50 overflow-y-auto rounded-2xl border border-white/[0.1] bg-[#0d111a]/[0.98] p-2 shadow-[0_22px_75px_rgba(0,0,0,0.58)] backdrop-blur-2xl"
                >
                  {models.map((model, index) => (
                    <button
                      key={model.id}
                      ref={(element) => { modelOptionRefs.current[index] = element; }}
                      id={`composer-model-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={model.id === selectedModel}
                      aria-disabled={!model.available}
                      disabled={!model.available}
                      tabIndex={activeModelIndex === index ? 0 : -1}
                      onFocus={() => setActiveModelIndex(index)}
                      onClick={() => chooseModel(model.id)}
                      className={`kyorah-model-option flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition ${
                        model.id === selectedModel
                          ? "is-selected bg-violet-300/[0.09] text-white"
                          : "text-zinc-300 hover:bg-white/[0.045]"
                      } disabled:cursor-not-allowed disabled:opacity-45`}
                    >
                      <span
                        className="kyorah-model-color mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: model.color }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-3">
                          <span className="kyorah-model-name text-xs font-medium">
                            {model.name} {model.version} · {model.edition}
                          </span>
                          {model.id === selectedModel && <Check className="kyorah-model-selected h-3.5 w-3.5 text-violet-200" />}
                        </span>
                        <span className="kyorah-model-description mt-1 block text-[10px] leading-4 text-zinc-500">{model.description}</span>
                        <span className={`kyorah-model-status mt-2 inline-flex rounded-full px-2 py-1 text-[9px] ${model.available ? "is-available text-emerald-300/75" : "is-unavailable text-amber-200/75"}`}>
                          {!model.planAvailable
                            ? "Indisponível neste plano"
                            : model.availability === "available"
                            ? "Configurado"
                            : model.availability === "temporarily_unavailable"
                              ? "Temporariamente indisponível"
                              : model.availability === "invalid"
                                  ? "Indisponível no momento"
                                  : "Indisponível no momento"}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>,
                document.body,
              )}
            </div>
            {toolAccess.files && (
              <>
                <button type="button" disabled={busy} onClick={() => fileInputRef.current?.click()} aria-label="Anexar arquivo" title="Anexar arquivo (máx. 1 MB cada)" className="kyorah-composer-tool flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-white/[0.05] hover:text-zinc-200">
                  <Paperclip className="h-[17px] w-[17px]" />
                </button>
                <input
                  ref={fileInputRef}
                  multiple
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.docx,.txt,.md,.rtf,.json,.xml,.yaml,.yml,.csv,.xlsx,.pptx,.mp3,.wav,.m4a,.mp4,.mov"
                  className="hidden"
                  onChange={(event) => {
                    onAttachFiles(Array.from(event.target.files ?? []));
                    event.target.value = "";
                  }}
                />
              </>
            )}
            {toolAccess.web_research && (
              <button type="button" onClick={onToggleWebSearch} disabled={busy} aria-label={webSearchEnabled ? "Desativar pesquisa na web ao enviar" : "Ativar pesquisa na web ao enviar"} aria-pressed={webSearchEnabled} title={webSearchEnabled ? "Pesquisa na web ativada para o próximo envio" : "Ativar pesquisa na web"} className={`kyorah-composer-tool flex h-9 w-9 items-center justify-center rounded-xl transition disabled:opacity-40 ${webSearchEnabled ? "bg-cyan-300/[0.1] text-cyan-200" : "text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200"}`}>
                <Globe className="h-[17px] w-[17px]" />
              </button>
            )}
            {toolAccess.data_analysis && (
              <button type="button" onClick={onToggleDataAnalysis} disabled={busy || !attachments.some((attachment) => attachment.contentType === "text/csv")} aria-label={dataAnalysisEnabled ? "Desativar análise de dados do CSV" : "Ativar análise de dados do CSV"} aria-pressed={dataAnalysisEnabled} title={attachments.some((attachment) => attachment.contentType === "text/csv") ? "Analisar o CSV anexado ao enviar" : "Anexe um arquivo CSV para ativar a análise de dados"} className={`kyorah-composer-tool flex h-9 w-9 items-center justify-center rounded-xl transition disabled:cursor-not-allowed disabled:opacity-30 ${dataAnalysisEnabled ? "bg-violet-300/[0.1] text-violet-200" : "text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200"}`}>
                <BarChart3 className="h-[17px] w-[17px]" />
              </button>
            )}
            <button type="button" onClick={onToggleAgentMode} disabled={busy} aria-label={agentMode ? "Desativar modo planejamento" : "Ativar modo planejamento"} aria-pressed={agentMode} title={agentMode ? "Modo planejamento ativado; ferramentas são executadas apenas quando selecionadas." : "Pedir ao modelo que estruture a resposta em etapas."} className={`kyorah-composer-tool flex h-9 w-9 items-center justify-center rounded-xl transition disabled:opacity-40 ${agentMode ? "bg-violet-300/[0.1] text-violet-200" : "text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200"}`}>
              <Bot className="h-[17px] w-[17px]" />
            </button>
            <button type="button" onClick={onStartVoiceDictation} disabled={busy || listening} aria-label="Ditar mensagem por voz" title="Ditar mensagem por voz" className={`kyorah-composer-tool flex h-9 w-9 items-center justify-center rounded-xl transition disabled:opacity-40 ${listening ? "bg-cyan-300/[0.10] text-cyan-100 ring-1 ring-cyan-200/15" : "text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200"}`}>
              {listening ? <ThinkingOrb state="listening" size={20} theme="dark" paused={reducedMotion} aria-label="Auvren ouvindo" /> : <Mic className="h-[17px] w-[17px]" />}
            </button>
            <div className="mx-2 hidden h-5 w-px bg-white/[0.08] sm:block" />
            <span className="hidden items-center gap-1.5 text-[10px] text-zinc-600 sm:flex"><Command className="h-3 w-3" /> Enter envia · Shift+Enter quebra linha</span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={generating ? onStop : onSend}
              disabled={generating ? !canCancelGeneration && !hasConversation : busy || !canSend}
              aria-label={generating ? "Interromper geração" : "Enviar mensagem"}
              title={generating ? "Interromper geração" : "Enviar mensagem"}
              className={`kyorah-composer-submit flex h-10 w-10 items-center justify-center rounded-xl border transition duration-200 active:scale-95 disabled:cursor-not-allowed disabled:opacity-25 ${
                generating
                  ? "border-red-300/20 bg-red-400/10 text-red-200 hover:bg-red-400/20"
                  : "border-white/20 bg-gradient-to-br from-white to-zinc-300 text-black shadow-[0_3px_18px_rgba(255,255,255,0.10)] hover:scale-[1.04] hover:shadow-[0_3px_25px_rgba(255,255,255,0.2)]"
              }`}
            >
              {generating ? <StopCircle className="h-[17px] w-[17px]" /> : <ArrowUp className="h-[18px] w-[18px] stroke-[2.5]" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
