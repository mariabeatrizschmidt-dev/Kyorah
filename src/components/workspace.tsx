
"use client";

import { useContext, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  LoaderCircle,
  ArrowDown,
  X,
} from "lucide-react";

import { MODELS, type ModelId } from "@/lib/models";
import { cancelActiveActivities, upsertActivity } from "@/lib/ai/activity-state.mjs";
import { getSseEventData, SseDecoder } from "@/lib/ai/sse.mjs";
import GeneratingOrb from "@/components/ui/generating-orb";
import { InlineNotice } from "@/components/ui/inline-notice";
import { getNoticeTone } from "@/lib/ui/notice-tone.mjs";
import {
  ThinkingIndicator,
  type ActivityStatus,
  type ChatActivity,
  type ThinkingPhase,
} from "@/components/thinking-indicator";
import { ChatWelcome } from "@/components/chat-welcome";
import type { ChatMessageData, ChatMessageVote, ProviderUsage } from "@/components/chat-message";
import { ModelCatalogContext } from "@/components/model-catalog-context";
import {
  ChatComposer,
  type ChatAttachment,
  type GenerationState,
  type PromptMenuKind,
  type PromptMenuOption,
} from "@/components/chat-composer";

const ChatMessageView = dynamic(
  () => import("@/components/chat-message").then((module) => module.ChatMessage),
  {
    ssr: false,
    loading: () => <div aria-hidden="true" className="h-20 w-full animate-pulse rounded-2xl bg-white/[0.025]" />,
  },
);

const promptCommands: PromptMenuOption[] = [
  {
    label: "Pesquisar na web",
    description: "Ativa a busca antes de enviar a pergunta.",
    insert: "Pesquise na web sobre: ",
    action: "web-search",
  },
  {
    label: "Planejamento",
    description: "Pede ao modelo para estruturar a resposta em etapas. Ferramentas devem ser selecionadas separadamente.",
    insert: "",
    action: "agent",
  },
  {
    label: "Resumir",
    description: "Cria um resumo claro e conciso.",
    insert: "Faça um resumo conciso de: ",
  },
  {
    label: "Melhorar texto",
    description: "Revisa clareza, estrutura e tom.",
    insert: "Melhore a clareza e a estrutura deste texto: ",
  },
];

type ChatMessage = ChatMessageData;

function revokeAttachmentPreviews(attachments: ChatAttachment[]) {
  for (const attachment of attachments) {
    if (attachment.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
  }
}

type MessageBranchVersion = {
  user: ChatMessage;
  assistant: ChatMessage;
};

type MessageBranch = {
  versions: MessageBranchVersion[];
  activeIndex: number;
};

type SendOptions = {
  content?: string;
  history?: ChatMessage[];
  regenerate?: boolean;
  branchKey?: string;
  restoreVersion?: MessageBranchVersion;
};

function isChatMessage(value: unknown, role: ChatMessage["role"]): value is ChatMessage {
  const providerUsage = value && typeof value === "object" && "providerUsage" in value
    ? value.providerUsage
    : undefined;
  return Boolean(
    value &&
    typeof value === "object" &&
    "id" in value &&
    typeof value.id === "string" &&
    "role" in value &&
    value.role === role &&
    "content" in value &&
    typeof value.content === "string" &&
    "created_at" in value &&
    typeof value.created_at === "string" &&
    (!("modelId" in value) || value.modelId === null || typeof value.modelId === "string") &&
    (!("providerModel" in value) || value.providerModel === null || typeof value.providerModel === "string") &&
    (providerUsage === undefined || providerUsage === null || isProviderUsage(providerUsage))
  );
}

function isProviderUsage(value: unknown): value is ProviderUsage {
  if (!value || typeof value !== "object") return false;
  const usage = value as Record<string, unknown>;
  const inputTokens = usage.inputTokens;
  const outputTokens = usage.outputTokens;
  const totalTokens = usage.totalTokens;
  return typeof inputTokens === "number" &&
    typeof outputTokens === "number" &&
    typeof totalTokens === "number" &&
    Number.isSafeInteger(inputTokens) &&
    Number.isSafeInteger(outputTokens) &&
    Number.isSafeInteger(totalTokens) &&
    inputTokens >= 0 &&
    outputTokens >= 0 &&
    totalTokens >= 0;
}

function parseChatActivity(value: unknown): ChatActivity | undefined {
  if (!value || typeof value !== "object") return undefined;
  const activity = value as {
    id?: unknown;
    executionId?: unknown;
    toolId?: unknown;
    name?: unknown;
    status?: unknown;
    message?: unknown;
  };
  const statuses: ActivityStatus[] = ["requested", "validating", "running", "completed", "failed", "cancelled"];
  const id = typeof activity.id === "string" ? activity.id : activity.executionId;
  if (
    typeof id !== "string" ||
    typeof activity.toolId !== "string" ||
    typeof activity.name !== "string" ||
    !statuses.includes(activity.status as ActivityStatus)
  ) {
    return undefined;
  }
  return {
    id,
    toolId: activity.toolId,
    name: activity.name,
    status: activity.status as ActivityStatus,
    history: [activity.status as ActivityStatus],
    ...(typeof activity.message === "string" ? { message: activity.message } : {}),
  };
}

function parseMessageBranches(value: unknown, history: ChatMessage[]): Record<string, MessageBranch> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("O formato das ramificações salvas é inválido.");
  }
  const branches: Record<string, MessageBranch> = {};
  for (const [anchorId, rawBranch] of Object.entries(value)) {
    if (!rawBranch || typeof rawBranch !== "object") {
      throw new Error("Uma ramificação salva está inválida.");
    }
    const branch = rawBranch as { versions?: unknown; activeIndex?: unknown };
    if (
      !Array.isArray(branch.versions) ||
      branch.versions.length === 0 ||
      !Number.isInteger(branch.activeIndex) ||
      (branch.activeIndex as number) < 0 ||
      (branch.activeIndex as number) >= branch.versions.length ||
      !history.some((message) => message.id === anchorId)
    ) {
      throw new Error("Uma ramificação salva não corresponde a esta conversa.");
    }
    const versions = branch.versions.map((rawVersion): MessageBranchVersion => {
      if (!rawVersion || typeof rawVersion !== "object") {
        throw new Error("Uma versão de resposta salva está inválida.");
      }
      const version = rawVersion as { user?: unknown; assistant?: unknown };
      if (!isChatMessage(version.user, "user") || !isChatMessage(version.assistant, "assistant")) {
        throw new Error("Uma versão de resposta salva está inválida.");
      }
      return { user: version.user, assistant: version.assistant };
    });
    branches[anchorId] = {
      versions,
      activeIndex: branch.activeIndex as number,
    };
  }
  return branches;
}

function restoreMessagesWithBranches(
  history: ChatMessage[],
  branches: Record<string, MessageBranch>,
): ChatMessage[] {
  const branchedIds = new Set(
    Object.values(branches).flatMap((branch) =>
      branch.versions.flatMap((version) => [version.user.id, version.assistant.id])
    )
  );
  const restored: ChatMessage[] = [];
  for (const message of history) {
    const branch = branches[message.id];
    if (branch) {
      const activeVersion = branch.versions[branch.activeIndex];
      restored.push(activeVersion.user, activeVersion.assistant);
      continue;
    }
    if (!branchedIds.has(message.id)) restored.push(message);
  }
  return restored;
}

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
};

export function Workspace() {
  const { models, primaryModel, toolAccess } = useContext(ModelCatalogContext);
  const router = useRouter();
  const searchParams = useSearchParams();
  const conversationParam = searchParams.get("conversation");
  const newChatRequested = searchParams.get("new") === "1";
  const initialPrompt = searchParams.get("prompt");
  const draftKey = `kyorah:draft:${conversationParam ?? "new"}`;
  const [model, setModel] = useState<ModelId>("teko-origin");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [generationState, setGenerationState] = useState<GenerationState>("idle");
  const [thinkingPhase, setThinkingPhase] = useState<ThinkingPhase | null>(null);
  const [canCancelGeneration, setCanCancelGeneration] = useState(false);
  const [chatActivities, setChatActivities] = useState<ChatActivity[]>([]);
  const [notice, setNotice] = useState("");
  const [conversationId, setConversationId] = useState<string>();
  const [conversationMessages, setConversationMessages] = useState<ChatMessage[]>([]);
  const [messageBranches, setMessageBranches] = useState<Record<string, MessageBranch>>({});
  const [branchesHydratedFor, setBranchesHydratedFor] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [restoring, setRestoring] = useState(false);
  const [listening, setListening] = useState(false);
  const [agentMode, setAgentMode] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [dataAnalysisEnabled, setDataAnalysisEnabled] = useState(false);
  const [generationElapsedSeconds, setGenerationElapsedSeconds] = useState(0);
  const [promptMenu, setPromptMenu] = useState<PromptMenuKind | null>(null);
  const [menuQuery, setMenuQuery] = useState("");
  const [activeMenuIndex, setActiveMenuIndex] = useState(0);
  const [draftHydratedKey, setDraftHydratedKey] = useState("");
  const [imageGenerating, setImageGenerating] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string>();
  const [votes, setVotes] = useState<Record<string, ChatMessageVote>>({});
  const [speakingMessageId, setSpeakingMessageId] = useState("");
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const attachmentCountRef = useRef(0);
  const promptRef = useRef("");
  const abortControllerRef = useRef<AbortController>();
  const streamReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array>>();
  const userStoppedRef = useRef(false);
  const pendingNewChatRef = useRef(false);
  const preserveConversationRef = useRef<string>();
  const shouldAutoScrollRef = useRef(true);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const speechUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    const handleModelChange = (event: Event) => {
      const modelId = (event as CustomEvent<unknown>).detail;
      const selectedModel = MODELS.find((item) => item.id === modelId);
      if (selectedModel) setModel(selectedModel.id);
    };
    window.addEventListener("kyorah:model-changed", handleModelChange);
    return () => window.removeEventListener("kyorah:model-changed", handleModelChange);
  }, []);

  useEffect(() => {
    if (conversationParam) return;
    try {
      const storedModel = window.localStorage.getItem("kyorah:selected-model");
      const selectedModel = models.find((item) => item.id === storedModel);
      setModel(selectedModel?.id ?? primaryModel);
    } catch {
      setNotice("Não foi possível ler o modelo preferido salvo neste navegador.");
      setModel(primaryModel);
    }
  }, [conversationParam, models, primaryModel]);

  useEffect(() => {
    if (preserveConversationRef.current) {
      const preservedId = preserveConversationRef.current;
      preserveConversationRef.current = undefined;
      if (conversationParam === preservedId) return;
    }

    if (newChatRequested || !conversationParam) {
      userStoppedRef.current = false;
      abortControllerRef.current?.abort();
      abortControllerRef.current = undefined;
      const reader = streamReaderRef.current;
      streamReaderRef.current = undefined;
      if (reader) {
        void reader.cancel().catch((error: unknown) => {
          console.error("Kyorah response stream cancellation failed", error);
        });
      }
      setBusy(false);
      setCanCancelGeneration(false);
      setChatActivities([]);
      setRestoring(false);
      setConversationId(undefined);
      setConversationMessages([]);
      setMessageBranches({});
      setBranchesHydratedFor("new");
      setVotes({});
      setEditingMessageId(undefined);
      setShowScrollToBottom(false);
      setAttachments((current) => {
        revokeAttachmentPreviews(current);
        return [];
      });
      attachmentCountRef.current = 0;
      promptRef.current = "";
      setGenerationState("idle");
      setThinkingPhase(null);
      setNotice("");
      if (newChatRequested) {
        setPrompt(initialPrompt || "");
        pendingNewChatRef.current = true;
        router.replace("/app", { scroll: false });
      } else {
        if (!pendingNewChatRef.current) setPrompt("");
        pendingNewChatRef.current = false;
      }
      return;
    }

    let active = true;
    userStoppedRef.current = false;
    abortControllerRef.current?.abort();
    abortControllerRef.current = undefined;
    const reader = streamReaderRef.current;
    streamReaderRef.current = undefined;
    if (reader) {
      void reader.cancel().catch((error: unknown) => {
        console.error("Kyorah response stream cancellation failed", error);
      });
    }
    setBusy(false);
    setCanCancelGeneration(false);
    setChatActivities([]);
    setConversationId(undefined);
    setConversationMessages([]);
    setMessageBranches({});
    setBranchesHydratedFor("");
    setVotes({});
    setEditingMessageId(undefined);
    setShowScrollToBottom(false);
    setAttachments((current) => {
      revokeAttachmentPreviews(current);
      return [];
    });
    attachmentCountRef.current = 0;
    promptRef.current = "";
    setGenerationState("idle");
    setThinkingPhase(null);
    setPrompt("");
    setRestoring(true);
    setNotice("");
    void fetch(`/api/chat?conversationId=${encodeURIComponent(conversationParam)}`, {
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json() as {
          error?: string;
          conversation?: { id: string; model_id: string };
          messages?: Array<{
            id: string;
            role: string;
            content: string;
            created_at: string;
            modelId?: string | null;
            providerModel?: string | null;
            providerUsage?: unknown;
          }>;
          attachments?: Array<{
            id: string;
            message_id: string | null;
            filename: string;
            content_type: string;
            byte_size: number;
            processing_status: string;
          }>;
        };
        if (!response.ok) throw new Error(data.error || "Não foi possível abrir esta conversa.");
        if (!active || !data.conversation) return;
        const history = (data.messages || []).filter(
          (message): message is ChatMessage =>
            (message.role === "user" || message.role === "assistant") &&
            typeof message.content === "string" &&
            typeof message.id === "string" &&
            typeof message.created_at === "string"
        ).map((message) => ({
          ...message,
          attachments: (data.attachments || [])
            .filter((attachment) => attachment.message_id === message.id)
            .map((attachment) => ({
              id: attachment.id,
              filename: attachment.filename,
              contentType: attachment.content_type,
              byteSize: attachment.byte_size,
              processingStatus: attachment.processing_status,
              contentUrl: `/api/attachments/content?attachmentId=${encodeURIComponent(attachment.id)}`,
            })),
        }));
        let branches: Record<string, MessageBranch> = {};
        try {
          const storedBranches = window.localStorage.getItem(`kyorah:branches:${data.conversation.id}`);
          if (storedBranches) {
            branches = parseMessageBranches(JSON.parse(storedBranches) as unknown, history);
          }
        } catch (error) {
          setNotice(error instanceof Error ? error.message : "Não foi possível restaurar as ramificações.");
        }
        setConversationId(data.conversation.id);
        setMessageBranches(branches);
        setBranchesHydratedFor(data.conversation.id);
        setConversationMessages(restoreMessagesWithBranches(history, branches));
        const availableConversationModel = models.find(
          (item) => item.id === data.conversation?.model_id && item.available,
        );
        if (availableConversationModel) {
          setModel(availableConversationModel.id);
          window.dispatchEvent(new CustomEvent("kyorah:model-changed", {
            detail: availableConversationModel.id,
          }));
        } else {
          const fallbackModel = models.find((item) => item.id === primaryModel && item.available) ??
            models.find((item) => item.available);
          if (fallbackModel) {
            setModel(fallbackModel.id);
            window.dispatchEvent(new CustomEvent("kyorah:model-changed", { detail: fallbackModel.id }));
            setNotice("O modelo desta conversa não está disponível no seu plano atual. Selecione outro modelo para continuar.");
          }
        }
      })
      .catch((error: unknown) => {
        if (active) setNotice(error instanceof Error ? error.message : "Não foi possível abrir esta conversa.");
      })
      .finally(() => {
        if (active) setRestoring(false);
      });
    return () => {
      active = false;
    };
  }, [conversationParam, initialPrompt, models, newChatRequested, primaryModel, router]);

  useEffect(() => {
    if (!conversationId || branchesHydratedFor !== conversationId) return;
    try {
      window.localStorage.setItem(
        `kyorah:branches:${conversationId}`,
        JSON.stringify(messageBranches)
      );
    } catch {
      setNotice("Não foi possível salvar as ramificações neste navegador.");
    }
  }, [branchesHydratedFor, conversationId, messageBranches]);

  useEffect(() => () => {
    window.speechSynthesis?.cancel();
  }, []);

  useEffect(() => {
    try {
      const savedDraft = window.localStorage.getItem(draftKey);
      if (savedDraft) setPrompt(savedDraft);
    } catch {
      setNotice("Não foi possível restaurar o rascunho salvo neste navegador.");
    }
    setDraftHydratedKey(draftKey);
  }, [draftKey]);

  useEffect(() => {
    if (draftHydratedKey !== draftKey) return;
    try {
      if (prompt) {
        window.localStorage.setItem(draftKey, prompt);
      } else {
        window.localStorage.removeItem(draftKey);
      }
    } catch {
      setNotice("Não foi possível salvar o rascunho neste navegador.");
    }
  }, [draftHydratedKey, draftKey, prompt]);

  useEffect(() => {
    if (!busy) {
      setGenerationElapsedSeconds(0);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setGenerationElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [busy]);

  useEffect(() => {
    const handleImageGenerationState = (event: Event) => {
      const status = (event as CustomEvent<unknown>).detail;
      if (status === "generating") {
        setImageGenerating(true);
      } else if (status === "idle" || status === "complete" || status === "error") {
        setImageGenerating(false);
      }
    };
    window.addEventListener("kyorah:image-generation-state", handleImageGenerationState);
    return () => window.removeEventListener("kyorah:image-generation-state", handleImageGenerationState);
  }, []);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    if (shouldAutoScrollRef.current) {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: generationState === "streaming" ? "auto" : "smooth",
      });
      setShowScrollToBottom(false);
    } else {
      setShowScrollToBottom(true);
    }
  }, [conversationMessages, generationState]);

  useEffect(() => {
    promptRef.current = prompt;
  }, [prompt]);

  useEffect(() => {
    const textarea = composerRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 72), 220)}px`;
    textarea.style.overflowY = textarea.scrollHeight > 220 ? "auto" : "hidden";
  }, [prompt]);

  const promptMenuOptions: PromptMenuOption[] = (
    promptMenu === "command"
      ? promptCommands.filter((option) =>
          option.action !== "web-search" || toolAccess.web_research
        )
      : [
          {
            label: "Modo agente",
            description: "Ativa o modo agente para esta solicitação.",
            insert: "",
            action: "agent" as const,
          },
          ...(toolAccess.web_research ? [{
            label: "Pesquisa na web",
            description: "Busca contexto na web antes de enviar.",
            insert: "",
            action: "web-search" as const,
          }] : []),
          ...(toolAccess.files ? attachments.map((attachment) => ({
            label: attachment.filename,
            description: "Usar o arquivo já anexado no contexto.",
            insert: `${attachment.filename} `,
          })) : []),
        ]
  ).filter((option) =>
    option.label.toLocaleLowerCase().includes(menuQuery.toLocaleLowerCase())
  );

  function updatePrompt(value: string, cursor: number) {
    promptRef.current = value;
    setPrompt(value);
    const token = /(^|\s)([@/])([^\s]*)$/.exec(value.slice(0, cursor));
    if (!token) {
      setPromptMenu(null);
      setMenuQuery("");
      return;
    }
    setPromptMenu(token[2] === "@" ? "mention" : "command");
    setMenuQuery(token[3]);
    setActiveMenuIndex(0);
  }

  function choosePromptOption(option: PromptMenuOption) {
    if (option.action === "web-search" && !toolAccess.web_research) return;
    const textarea = composerRef.current;
    const cursor = textarea?.selectionStart ?? prompt.length;
    const before = prompt.slice(0, cursor);
    const token = /(^|\s)([@/])([^\s]*)$/.exec(before);
    const prefix = token
      ? `${before.slice(0, token.index)}${token[1]}${option.insert}`
      : `${before}${option.insert}`;
    const nextPrompt = `${prefix}${prompt.slice(cursor)}`;
    promptRef.current = nextPrompt;
    setPrompt(nextPrompt);
    if (option.action === "agent") setAgentMode(true);
    if (option.action === "web-search") setWebSearchEnabled(true);
    setPromptMenu(null);
    setMenuQuery("");
    window.requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(prefix.length, prefix.length);
    });
  }

  async function attachFile(file: File | undefined) {
    if (!file) return;
    if (attachmentCountRef.current >= 5) {
      setNotice("É possível anexar até 5 arquivos por mensagem.");
      return;
    }
    if (file.size === 0 || file.size > 1_000_000) {
      setNotice("O arquivo deve ter até 1 MB.");
      return;
    }
    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    const inferredTypes: Record<string, string> = {
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
      ".gif": "image/gif",
      ".pdf": "application/pdf",
      ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ".txt": "text/plain",
      ".md": "text/markdown",
      ".rtf": "application/rtf",
      ".json": "application/json",
      ".xml": "application/xml",
      ".yaml": "application/yaml",
      ".yml": "application/yaml",
      ".csv": "text/csv",
      ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      ".mp3": "audio/mpeg",
      ".wav": "audio/wav",
      ".m4a": "audio/mp4",
      ".mp4": "video/mp4",
      ".mov": "video/quicktime",
    };
    if (!(extension in inferredTypes)) {
      setNotice("Este formato não é suportado para anexos.");
      return;
    }
    const totalBytes = attachments.reduce((total, attachment) => total + attachment.byteSize, 0);
    if (totalBytes + file.size > 4_000_000) {
      setNotice("O tamanho total dos anexos deve ser de até 4 MB.");
      return;
    }
    const contentType = inferredTypes[extension];
    const previewUrl = extension.match(/^\.(jpg|jpeg|png|webp|gif)$/)
      ? URL.createObjectURL(file)
      : undefined;
    attachmentCountRef.current += 1;
    setAttachments((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        filename: file.name,
        contentType,
        byteSize: file.size,
        file,
        previewUrl,
      },
    ]);
    setNotice("");
  }

  async function attachFiles(files: File[]) {
    for (const file of files) {
      if (attachmentCountRef.current >= 5) {
        setNotice("É possível anexar até 5 arquivos por mensagem.");
        return;
      }
      await attachFile(file);
    }
  }

  function startVoiceDictation() {
    const speechWindow = window as typeof window & {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setNotice("O recurso de voz deste navegador não está disponível.");
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "pt-BR";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) {
        const current = promptRef.current;
        const nextPrompt = `${current}${current ? " " : ""}${transcript}`;
        promptRef.current = nextPrompt;
        setPrompt(nextPrompt);
      }
    };
    recognition.onerror = (event) => {
      setListening(false);
      setNotice(
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Permita o acesso ao microfone para usar o ditado por voz."
          : "Não foi possível iniciar o ditado por voz."
      );
    };
    recognition.onend = () => setListening(false);
    setListening(true);
    setNotice("");
    try {
      recognition.start();
    } catch {
      setListening(false);
      setNotice("Não foi possível iniciar o ditado por voz.");
    }
  }

  function navigateToConversation(id: string) {
    if (conversationParam === id) return;
    preserveConversationRef.current = id;
    router.replace(`/app?conversation=${id}`, { scroll: false });
  }

  function branchKeyForMessage(messageId: string): string | undefined {
    return Object.entries(messageBranches).find(([, branch]) =>
      branch.versions.some((version) =>
        version.user.id === messageId || version.assistant.id === messageId
      )
    )?.[0];
  }

  function seedMessageBranch(anchorId: string, version: MessageBranchVersion) {
    setMessageBranches((current) => current[anchorId]
      ? current
      : { ...current, [anchorId]: { versions: [version], activeIndex: 0 } }
    );
  }

  function appendMessageBranch(anchorId: string, version: MessageBranchVersion) {
    setMessageBranches((current) => {
      const branch = current[anchorId] ?? { versions: [], activeIndex: 0 };
      const existingIndex = branch.versions.findIndex((item) =>
        item.user.id === version.user.id && item.assistant.id === version.assistant.id
      );
      if (existingIndex >= 0) {
        return {
          ...current,
          [anchorId]: { ...branch, activeIndex: existingIndex },
        };
      }
      const versions = [...branch.versions, version];
      return {
        ...current,
        [anchorId]: { versions, activeIndex: versions.length - 1 },
      };
    });
  }

  function handleEditMessage(message: ChatMessage) {
    const userIndex = conversationMessages.findIndex((item) => item.id === message.id);
    const assistant = conversationMessages[userIndex + 1];
    if (userIndex < 0 || !assistant || assistant.role !== "assistant") {
      setNotice("Só é possível editar uma pergunta que já tenha resposta.");
      return;
    }
    const anchorId = branchKeyForMessage(message.id) ?? message.id;
    seedMessageBranch(anchorId, { user: message, assistant });
    setEditingMessageId(message.id);
    promptRef.current = message.content;
    setPrompt(message.content);
    composerRef.current?.focus();
    setNotice("");
  }

  function handleRegenerate(message: ChatMessage) {
    const assistantIndex = conversationMessages.findIndex((item) => item.id === message.id);
    const user = [...conversationMessages.slice(0, assistantIndex)]
      .reverse()
      .find((item) => item.role === "user");
    if (!user || assistantIndex < 0 || busy) return;

    const userIndex = conversationMessages.findIndex((item) => item.id === user.id);
    const anchorId = branchKeyForMessage(user.id) ?? user.id;
    seedMessageBranch(anchorId, { user, assistant: message });
    const history = conversationMessages.slice(0, userIndex + 1);
    const branch = messageBranches[anchorId];
    const restoreVersion = branch?.versions[branch.activeIndex] ?? { user, assistant: message };
    setConversationMessages(history);
    setEditingMessageId(undefined);
    shouldAutoScrollRef.current = true;
    setShowScrollToBottom(false);
    void send({
      content: user.content,
      history,
      regenerate: true,
      branchKey: anchorId,
      restoreVersion,
    });
  }

  function selectMessageBranch(messageId: string, activeIndex: number) {
    const anchorId = branchKeyForMessage(messageId);
    if (!anchorId) return;
    const branch = messageBranches[anchorId];
    const version = branch?.versions[activeIndex];
    if (!branch || !version) return;
    const branchIds = new Set(branch.versions.flatMap((item) => [item.user.id, item.assistant.id]));
    setConversationMessages((current) => {
      const indexes = current.flatMap((item, index) => branchIds.has(item.id) ? [index] : []);
      if (!indexes.length) return current;
      const firstIndex = Math.min(...indexes);
      const lastIndex = Math.max(...indexes);
      return [
        ...current.slice(0, firstIndex),
        version.user,
        version.assistant,
        ...current.slice(lastIndex + 1),
      ];
    });
    setMessageBranches((current) => ({
      ...current,
      [anchorId]: { ...branch, activeIndex },
    }));
    shouldAutoScrollRef.current = true;
  }

  async function copyMessage(message: ChatMessage) {
    try {
      await navigator.clipboard.writeText(message.content);
      setNotice("Conteúdo copiado.");
    } catch {
      setNotice("Não foi possível copiar o conteúdo.");
    }
  }

  function voteOnMessage(messageId: string, vote: ChatMessageVote) {
    setVotes((current) => {
      if (current[messageId] === vote) {
        const next = { ...current };
        delete next[messageId];
        return next;
      }
      return { ...current, [messageId]: vote };
    });
  }

  function toggleSpeech(message: ChatMessage) {
    if (!("speechSynthesis" in window)) {
      setNotice("A leitura em voz alta não está disponível neste navegador.");
      return;
    }
    if (speakingMessageId === message.id) {
      window.speechSynthesis.cancel();
      speechUtteranceRef.current = null;
      setSpeakingMessageId("");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message.content);
    utterance.lang = "pt-BR";
    utterance.onend = () => {
      speechUtteranceRef.current = null;
      setSpeakingMessageId("");
    };
    utterance.onerror = () => {
      speechUtteranceRef.current = null;
      setSpeakingMessageId("");
      setNotice("Não foi possível reproduzir a leitura em voz alta.");
    };
    speechUtteranceRef.current = utterance;
    setSpeakingMessageId(message.id);
    setNotice("");
    window.speechSynthesis.speak(utterance);
  }

  async function send(options?: SendOptions) {
    const content = (options?.content ?? (promptRef.current || prompt)).trim();
    const editingUser = editingMessageId
      ? conversationMessages.find((item) => item.id === editingMessageId)
      : undefined;
    const editingIndex = editingUser
      ? conversationMessages.findIndex((item) => item.id === editingUser.id)
      : -1;
    const editingBranchKey = editingUser
      ? branchKeyForMessage(editingUser.id) ?? editingUser.id
      : undefined;
    const history = options?.history ??
      (editingUser && editingIndex >= 0
        ? conversationMessages.slice(0, editingIndex)
        : conversationMessages);
    const branchKey = options?.branchKey ?? editingBranchKey;
    const regenerate = options?.regenerate ?? false;

    if (!content || busy) return;

    const newMessage: ChatMessage | undefined = regenerate
      ? undefined
      : {
          id: crypto.randomUUID(),
          role: "user",
          content,
          created_at: new Date().toISOString(),
          attachments: attachments.map((attachment) => ({
            id: attachment.id,
            filename: attachment.filename,
            contentType: attachment.contentType,
            byteSize: attachment.byteSize,
            previewUrl: attachment.previewUrl,
          })),
        };
    let requestMessages = regenerate
      ? history
      : newMessage
        ? [...history, newMessage]
        : history;
    const branchUserMessage = requestMessages.at(-1);
    if (regenerate && branchUserMessage?.role !== "user") {
      setNotice("Não foi possível localizar a pergunta a regenerar.");
      setBusy(false);
      return;
    }
    const apiMessages = requestMessages.map(({ role, content: messageContent }) => ({
      role,
      content: messageContent,
    }));
    const controller = new AbortController();
    let responseConversationId: string | undefined;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let streamedAnswer = "";
    let receivedFirstFragment = false;
    let responseModelId: string | undefined;
    let responseProviderModel: string | undefined;
    let responseUsage: ProviderUsage | undefined;
    const assistantCreatedAt = new Date().toISOString();
    const branchPrefix = regenerate ? history.slice(0, -1) : history;
    const restoreBranch = () => {
      const branch = branchKey ? messageBranches[branchKey] : undefined;
      const activeVersion = options?.restoreVersion ?? branch?.versions[branch.activeIndex];
      if (activeVersion) {
        setConversationMessages([...branchPrefix, activeVersion.user, activeVersion.assistant]);
      }
    };
    const markCancelled = () => {
      if (!userStoppedRef.current) return;
      setGenerationState("cancelled");
      setThinkingPhase("cancelled");
      setChatActivities(cancelActiveActivities);
      setNotice("Geração interrompida. A resposta parcial foi preservada.");
      restoreBranch();
      window.dispatchEvent(new Event("kyorah:conversation-updated"));
      if (responseConversationId) navigateToConversation(responseConversationId);
    };
    userStoppedRef.current = false;
    abortControllerRef.current = controller;
    setConversationMessages(requestMessages);
    setEditingMessageId(undefined);
    promptRef.current = "";
    setPrompt("");
    setBusy(true);
    setCanCancelGeneration(true);
    setGenerationState("thinking");
    setThinkingPhase("preparing");
    setChatActivities([]);
    setNotice("");

    try {
      const payload = {
        model,
        conversationId,
        regenerateMessageId: regenerate ? branchUserMessage?.id : undefined,
        stream: true,
        agentMode,
        useWebSearch: webSearchEnabled,
        useDataAnalysis: !regenerate && dataAnalysisEnabled &&
          attachments.some((attachment) => attachment.contentType === "text/csv"),
        regenerate,
        messages: apiMessages,
      };
      const formData = new FormData();
      formData.set("payload", JSON.stringify(payload));
      for (const attachment of attachments) {
        formData.append("files", attachment.file, attachment.filename);
      }
      const response = await fetch("/api/chat", {
        method: "POST",
        signal: controller.signal,
        body: formData,
      });

      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        if (data && typeof data === "object" && "modelAvailability" in data) {
          if (data.modelAvailability === "temporarily_unavailable") {
            window.dispatchEvent(new CustomEvent("kyorah:model-temporarily-unavailable", { detail: model }));
          } else if (data.modelAvailability === "invalid") {
            window.dispatchEvent(new CustomEvent("kyorah:model-invalid", { detail: model }));
          }
        }
        const message =
          data &&
          typeof data === "object" &&
          "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Não foi possível concluir sua solicitação.";

        throw new Error(message);
      }

      setThinkingPhase("processing");

      responseConversationId = response.headers.get("X-Conversation-Id") || undefined;
      if (attachments.length && newMessage) {
        const stored = JSON.parse(
          response.headers.get("X-Conversation-Attachments") || "[]",
        ) as Array<{
          id: string;
          filename: string;
          contentType: string;
          byteSize: number;
          processingStatus: string;
        }>;
        if (
          stored.length !== attachments.length ||
          stored.some((item) => !/^[0-9a-f-]{36}$/i.test(item.id))
        ) {
          throw new Error("Os anexos não puderam ser confirmados no histórico.");
        }
        const savedMessage = {
          ...newMessage,
          attachments: stored.map((attachment) => ({
            ...attachment,
            contentUrl: `/api/attachments/content?attachmentId=${encodeURIComponent(attachment.id)}`,
            processingStatus: attachment.processingStatus,
          })),
        };
        requestMessages = requestMessages.map((message) =>
          message.id === newMessage.id ? savedMessage : message
        );
        setConversationMessages(requestMessages);
      }
      setCanCancelGeneration(Boolean(responseConversationId || conversationId));
      if (responseConversationId) {
        setConversationId(responseConversationId);
        if (!conversationId) setBranchesHydratedFor(responseConversationId);
      }
      setAttachments((current) => {
        revokeAttachmentPreviews(current);
        return [];
      });
      attachmentCountRef.current = 0;

      if (response.headers.get("content-type")?.includes("text/event-stream")) {
        reader = response.body?.getReader();
        if (!reader) throw new Error("Não foi possível iniciar a resposta. Tente novamente.");
        streamReaderRef.current = reader;
        const decoder = new TextDecoder();
        const sseDecoder = new SseDecoder();
        let providerFinished = false;
        const assistantId = crypto.randomUUID();

        const processEvents = (events: string[]) => {
          for (const event of events) {
            const payload = getSseEventData(event);
            if (!payload) continue;
            if (payload === "[DONE]") {
              providerFinished = true;
              setThinkingPhase("completing");
              break;
            }

            let chunk: unknown;
            try {
              chunk = JSON.parse(payload);
            } catch {
              throw new Error("A resposta chegou em um formato inválido. Tente novamente.");
            }
            if (!chunk || typeof chunk !== "object") {
              throw new Error("A resposta chegou em um formato inválido. Tente novamente.");
            }
            if (
              "type" in chunk &&
              chunk.type === "activity" &&
              "activity" in chunk
            ) {
              const activity = parseChatActivity(chunk.activity);
              if (!activity) {
                throw new Error("O stream retornou um evento de atividade inválido.");
              }
              setChatActivities((current) => upsertActivity(current, activity));
              if (activity.toolId === "web_research") {
                if (activity.status === "running") setThinkingPhase("searching");
              } else if (activity.toolId === "model" && activity.id === "model-connection") {
                if (activity.status === "running") setThinkingPhase("processing");
                if (activity.status === "failed") setThinkingPhase("failed");
              } else if (activity.toolId === "model" && activity.id === "model-generation") {
                if (activity.status === "running") setThinkingPhase("generating");
                if (activity.status === "completed") setThinkingPhase("completing");
                if (activity.status === "failed") setThinkingPhase("failed");
              }
              continue;
            }
            if ("type" in chunk && chunk.type === "generation.completed") {
              responseModelId = model;
              responseProviderModel = undefined;
              responseUsage =
                "usage" in chunk && isProviderUsage(chunk.usage) ? chunk.usage : undefined;
              setThinkingPhase("completing");
              continue;
            }
            if ("error" in chunk && typeof chunk.error === "string") {
              if ("category" in chunk && chunk.category === "temporary_provider") {
                window.dispatchEvent(new CustomEvent("kyorah:model-temporarily-unavailable", { detail: model }));
              } else if ("category" in chunk && chunk.category === "invalid_model") {
                window.dispatchEvent(new CustomEvent("kyorah:model-invalid", { detail: model }));
              }
              throw new Error(chunk.error);
            }
            if (!("content" in chunk) || typeof chunk.content !== "string" || !chunk.content) {
              continue;
            }

            if (!receivedFirstFragment) {
              receivedFirstFragment = true;
              setGenerationState("streaming");
              setThinkingPhase("generating");
            }
            streamedAnswer += chunk.content;
            setConversationMessages([
              ...requestMessages,
              {
                id: assistantId,
                role: "assistant",
                content: streamedAnswer,
                created_at: assistantCreatedAt,
                modelId: model,
              },
            ]);
          }
        };

        while (!providerFinished) {
          const { done, value } = await reader.read();
          if (controller.signal.aborted) {
            break;
          }
          if (done) {
            const remaining = decoder.decode();
            processEvents(sseDecoder.push(remaining));
            if (!providerFinished) processEvents(sseDecoder.finish());
            break;
          }
          processEvents(sseDecoder.push(decoder.decode(value, { stream: true })));
        }

        if (controller.signal.aborted) {
          markCancelled();
          return;
        }
        if (!providerFinished) {
          throw new Error("A resposta foi interrompida antes da conclusão. Tente novamente.");
        }
        if (!streamedAnswer) {
          throw new Error("Não foi possível concluir a resposta. Tente novamente.");
        }
        const assistantMessage: ChatMessage = {
          id: assistantId,
          role: "assistant",
          content: streamedAnswer,
          created_at: assistantCreatedAt,
          modelId: responseModelId ?? model,
          providerModel: responseProviderModel ?? null,
          providerUsage: responseUsage ?? null,
        };
        setConversationMessages([...requestMessages, assistantMessage]);
        if (branchKey && branchUserMessage?.role === "user") {
          appendMessageBranch(branchKey, { user: branchUserMessage, assistant: assistantMessage });
        }
        setGenerationState("completed");
        setThinkingPhase(null);
        if (responseConversationId) navigateToConversation(responseConversationId);
        window.dispatchEvent(new Event("kyorah:conversation-updated"));
        return;
      }

      const data: unknown = await response.json().catch(() => null);
      if (
        !data ||
        typeof data !== "object" ||
        !("content" in data) ||
        typeof data.content !== "string"
      ) {
        throw new Error("A resposta chegou em um formato inválido. Tente novamente.");
      }

      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.content,
        created_at: new Date().toISOString(),
        modelId: model,
        providerModel: null,
        providerUsage: "usage" in data && isProviderUsage(data.usage) ? data.usage : null,
      };
      setConversationMessages([...requestMessages, assistantMessage]);
      if (branchKey && branchUserMessage?.role === "user") {
        appendMessageBranch(branchKey, { user: branchUserMessage, assistant: assistantMessage });
      }
      setGenerationState("completed");
      setThinkingPhase(null);
      if ("conversationId" in data && typeof data.conversationId === "string") {
        responseConversationId = data.conversationId;
        setConversationId(data.conversationId);
        navigateToConversation(data.conversationId);
      }
      window.dispatchEvent(new Event("kyorah:conversation-updated"));
    } catch (error) {
      if (controller.signal.aborted) {
        markCancelled();
        return;
      }
      setGenerationState("error");
      setThinkingPhase("failed");
      if (reader) {
        void reader.cancel().catch((cancelError: unknown) => {
          console.error("Kyorah response stream cancellation failed", cancelError);
        });
      }
      setNotice(
        error instanceof Error
          ? error.message
          : "Não foi possível conectar ao modelo."
      );
      if (responseConversationId) window.dispatchEvent(new Event("kyorah:conversation-updated"));
      restoreBranch();
    } finally {
      if (abortControllerRef.current === controller) {
        setCanCancelGeneration(false);
        setBusy(false);
        abortControllerRef.current = undefined;
      }
      if (streamReaderRef.current === reader) streamReaderRef.current = undefined;
      if (reader) {
        try {
          reader.releaseLock();
        } catch (error) {
          if (!controller.signal.aborted) {
            console.error("Kyorah response reader cleanup failed", error);
          }
        }
      }
    }
  }

  function stopGeneration() {
    if (!canCancelGeneration && !conversationId) return;
    userStoppedRef.current = true;
    abortControllerRef.current?.abort();
    const reader = streamReaderRef.current;
    streamReaderRef.current = undefined;
    if (reader) {
      void reader.cancel().catch((error: unknown) => {
        console.error("Kyorah response stream cancellation failed", error);
      });
    }
  }

  const lastUserMessage = [...conversationMessages].reverse().find((message) => message.role === "user");
  const lastAssistantMessage = [...conversationMessages].reverse().find((message) => message.role === "assistant");

  return (
    <section
      className="kyorah-workspace relative flex min-h-0 flex-1 flex-col overflow-hidden"
      aria-busy={busy}
    >
      {/* Ambient background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute left-1/2 top-[15%] h-[360px] w-[360px] -translate-x-1/2 rounded-full bg-violet-600/[0.07] blur-[120px]" />
        <div className="absolute left-[10%] top-[55%] h-[220px] w-[220px] rounded-full bg-cyan-500/[0.035] blur-[100px]" />
        <div className="absolute right-[8%] top-[25%] h-[240px] w-[240px] rounded-full bg-blue-500/[0.035] blur-[110px]" />
      </div>

      <div
        className={`kyorah-workspace-content relative z-10 mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col px-1 ${
          conversationMessages.length ? "" : "items-center justify-center py-6"
        }`}
      >
        {!conversationMessages.length && !restoring && (
          <ChatWelcome />
        )}

        {restoring && (
          <div className="mb-6 flex w-full items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] p-4 text-xs text-zinc-400">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Recuperando conversa...
          </div>
        )}

        {!!conversationMessages.length && (
          <div
            ref={messagesContainerRef}
            onScroll={(event) => {
              const container = event.currentTarget;
              const isAtBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 80;
              shouldAutoScrollRef.current = isAtBottom;
              setShowScrollToBottom(!isAtBottom);
            }}
            className="kyorah-message-feed mb-4 flex min-h-0 w-full flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-1 pb-3 pr-2"
            aria-live="off"
          >
            {conversationMessages.map((message, index) => {
              const branchEntry = message.role === "assistant"
                ? Object.entries(messageBranches).find(([, branch]) =>
                    branch.versions.some((version) => version.assistant.id === message.id)
                  )
                : undefined;
              const isStreamingMessage =
                message.role === "assistant" &&
                generationState === "streaming" &&
                index === conversationMessages.length - 1;
              const canEdit =
                message.role === "user" &&
                message.id === lastUserMessage?.id &&
                Boolean(lastAssistantMessage) &&
                !busy;

              return (
                <ChatMessageView
                  key={message.id}
                  message={message}
                  modelName={
                    MODELS.find((item) => item.id === message.modelId)?.name ??
                    MODELS.find((item) => item.id === model)?.name ??
                    model
                  }
                  isStreaming={isStreamingMessage}
                  isSpeaking={speakingMessageId === message.id}
                  canEdit={canEdit}
                  canRegenerate={
                    message.role === "assistant" &&
                    message.id === lastAssistantMessage?.id &&
                    !busy
                  }
                  vote={votes[message.id]}
                  branchIndex={branchEntry?.[1].activeIndex}
                  branchCount={branchEntry?.[1].versions.length}
                  onCopy={(item) => void copyMessage(item)}
                  onEdit={handleEditMessage}
                  onRegenerate={handleRegenerate}
                  onVote={voteOnMessage}
                  onSpeak={toggleSpeech}
                  onSelectBranch={selectMessageBranch}
                />
              );
            })}
            {thinkingPhase && (busy || chatActivities.some((activity) =>
              activity.status === "failed" || activity.status === "cancelled"
            )) && (
              <div className="flex w-full justify-start py-1">
                <ThinkingIndicator
                  phase={thinkingPhase}
                  activities={chatActivities}
                  elapsedSeconds={generationElapsedSeconds}
                />
              </div>
            )}
          </div>
        )}

        {showScrollToBottom && conversationMessages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              shouldAutoScrollRef.current = true;
              messagesContainerRef.current?.scrollTo({
                top: messagesContainerRef.current.scrollHeight,
                behavior: "smooth",
              });
              setShowScrollToBottom(false);
            }}
            className="absolute bottom-28 right-2 z-20 inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-[#171923]/95 px-3.5 py-2.5 text-[10px] text-zinc-200 shadow-[0_8px_30px_rgba(0,0,0,0.42)] backdrop-blur-xl transition hover:border-violet-300/30 hover:text-white sm:right-4"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            Rolar para o final
          </button>
        )}

        {thinkingPhase && !conversationMessages.length && (busy || chatActivities.some((activity) =>
          activity.status === "failed" || activity.status === "cancelled"
        )) && (
          <div className="mb-5">
            <ThinkingIndicator
              phase={thinkingPhase}
              activities={chatActivities}
              elapsedSeconds={generationElapsedSeconds}
            />
          </div>
        )}

        {imageGenerating && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 flex w-full items-center justify-center gap-3 rounded-2xl border border-violet-300/[0.12] bg-violet-300/[0.025] p-3"
          >
            <GeneratingOrb
              renderer="css"
              size={104}
              depth={1}
              speed={2}
              duration={2000}
              stagger={100}
              pop={1.15}
              restOpacity={0.4}
              textSize={1.2}
              tracking={0}
              text="Criando"
              showText
              highlightColor="#ffffff"
              haloColor="#78a7ff"
              coreColor="#365fd0"
              haloColorAlt="#67d4e3"
              coreColorAlt="#30216f"
            />
            <span className="text-xs text-zinc-400">Gerando imagem...</span>
          </div>
        )}

        {editingMessageId && (
          <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-violet-300/[0.12] bg-violet-300/[0.04] px-3.5 py-2.5 text-[10px] text-violet-100/80">
            <span>Editando pergunta. O envio criará uma nova ramificação.</span>
            <button
              type="button"
              onClick={() => {
                setEditingMessageId(undefined);
                promptRef.current = "";
                setPrompt("");
              }}
              aria-label="Cancelar edição"
              className="rounded-md p-1 text-violet-100/60 hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {notice && (
          <InlineNotice tone={getNoticeTone(notice)} className="kyorah-chat-notice mb-3">
            {notice}
          </InlineNotice>
        )}

        <ChatComposer
          prompt={prompt}
          onPromptChange={updatePrompt}
          composerRef={composerRef}
          busy={busy}
          attachments={attachments}
          onRemoveAttachment={(attachment) => {
            attachmentCountRef.current = Math.max(0, attachmentCountRef.current - 1);
            revokeAttachmentPreviews([attachment]);
            setAttachments((current) => current.filter((item) => item.id !== attachment.id));
            if (
              attachment.contentType === "text/csv" &&
              !attachments.some((item) => item.id !== attachment.id && item.contentType === "text/csv")
            ) {
              setDataAnalysisEnabled(false);
            }
          }}
          onAttachFiles={(files) => void attachFiles(files)}
          promptMenu={promptMenu}
          onClosePromptMenu={() => setPromptMenu(null)}
          promptMenuOptions={promptMenuOptions}
          activeMenuIndex={activeMenuIndex}
          onActiveMenuIndexChange={setActiveMenuIndex}
          onChoosePromptOption={choosePromptOption}
          agentMode={agentMode}
          onToggleAgentMode={() => setAgentMode((enabled) => !enabled)}
          webSearchEnabled={webSearchEnabled}
          onToggleWebSearch={() => setWebSearchEnabled((enabled) => !enabled)}
          dataAnalysisEnabled={dataAnalysisEnabled}
          onToggleDataAnalysis={() => setDataAnalysisEnabled((enabled) => !enabled)}
          listening={listening}
          onStartVoiceDictation={startVoiceDictation}
          generationState={generationState}
          canCancelGeneration={canCancelGeneration}
          hasConversation={Boolean(conversationId)}
          hasMessages={conversationMessages.length > 0}
          canSend={Boolean(prompt.trim())}
          onSend={() => void send()}
          onStop={stopGeneration}
          onChooseStarterPrompt={(starterPrompt) => {
            setPrompt(starterPrompt);
            composerRef.current?.focus();
          }}
        />

      </div>
    </section>
  );
}
