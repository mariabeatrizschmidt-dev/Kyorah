"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Check,
  ChevronDown,
  Moon,
  PanelLeft,
  Settings2,
  Share2,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { ConversationSidebar } from "@/components/conversation-sidebar";
import { NotificationCenter } from "@/components/notification-center";
import { KyorahWordmark } from "@/components/brand";
import { MODELS, type ModelAvailability, type ModelId } from "@/lib/models";
import { ModelCatalogContext, type PublicModel } from "@/components/model-catalog-context";
import "@/components/app-shell.css";

type Theme = "dark" | "light";

export function AppShell({
  children,
  email,
  planName,
  remainingCredits,
  models,
  primaryModel,
  toolAccess,
}: {
  children: React.ReactNode;
  email?: string | null;
  planName?: string | null;
  remainingCredits?: number | null;
  models: PublicModel[];
  primaryModel: ModelId;
  toolAccess: {
    web_research: boolean;
    files: boolean;
    data_analysis: boolean;
  };
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const [preferenceLoaded, setPreferenceLoaded] = useState(false);
  const [selectedModel, setSelectedModel] = useState<ModelId>(primaryModel);
  const [temporarilyUnavailableModels, setTemporarilyUnavailableModels] = useState<Partial<Record<ModelId, number>>>({});
  const [invalidModels, setInvalidModels] = useState<Partial<Record<ModelId, true>>>({});
  const pathname = usePathname();
  const [modelNotice, setModelNotice] = useState(models.length ? "" : "Nenhum modelo está disponível para esta conta.");
  const [theme, setTheme] = useState<Theme>("dark");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareNotice, setShareNotice] = useState("");
  const [settingsNotice, setSettingsNotice] = useState("");
  const settingsDialogRef = useRef<HTMLElement>(null);
  const settingsCloseButtonRef = useRef<HTMLButtonElement>(null);
  const settingsTriggerRef = useRef<HTMLElement | null>(null);
  const catalogModels = useMemo(() => models.map((model) => {
    let availability: ModelAvailability = model.availability;
    if (invalidModels[model.id]) {
      availability = "invalid";
    } else if ((temporarilyUnavailableModels[model.id] ?? 0) > Date.now()) {
      availability = "temporarily_unavailable";
    }
    return {
      ...model,
      availability,
      available: model.planAvailable && availability === "available",
    };
  }), [invalidModels, models, temporarilyUnavailableModels]);

  useEffect(() => {
    try {
      setSidebarCollapsed(window.localStorage.getItem("kyorah:sidebar-collapsed") === "true");
      setTheme(window.localStorage.getItem("kyorah:theme") === "light" ? "light" : "dark");
    } catch {
      setSettingsNotice("Não foi possível carregar as preferências salvas neste navegador.");
    } finally {
      setPreferenceLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!preferenceLoaded) return;
    try {
      window.localStorage.setItem("kyorah:sidebar-collapsed", String(sidebarCollapsed));
    } catch {
      setSettingsNotice("Não foi possível salvar a preferência da barra lateral.");
    }
  }, [preferenceLoaded, sidebarCollapsed]);

  useEffect(() => {
    if (!preferenceLoaded) return;
    try {
      window.localStorage.setItem("kyorah:theme", theme);
    } catch {
      setSettingsNotice("Não foi possível salvar o tema neste navegador.");
    }
  }, [preferenceLoaded, theme]);

  useEffect(() => {
    if (!models.length) return;
    let nextModel = models.find((model) => model.id === primaryModel && model.available) ??
      models.find((model) => model.available) ??
      models[0];
    try {
      const storedModel = window.localStorage.getItem("kyorah:selected-model");
      nextModel = models.find((model) => model.id === storedModel && model.available) ?? nextModel;
    } catch {
      setModelNotice("Não foi possível ler o modelo preferido salvo neste navegador.");
    }
    setSelectedModel(nextModel.id);
    setModelNotice("");
  }, [models, primaryModel]);

  useEffect(() => {
    const handleModelChange = (event: Event) => {
      const modelId = (event as CustomEvent<unknown>).detail;
      const model = catalogModels.find((candidate) => candidate.id === modelId && candidate.available);
      if (!model) return;
      setSelectedModel(model.id);
      try {
        window.localStorage.setItem("kyorah:selected-model", model.id);
      } catch {
        setModelNotice("Não foi possível salvar a preferência de modelo.");
      }
    };
    window.addEventListener("kyorah:model-changed", handleModelChange);
    return () => window.removeEventListener("kyorah:model-changed", handleModelChange);
  }, [catalogModels]);

  useEffect(() => {
    const handleTemporarilyUnavailable = (event: Event) => {
      const modelId = (event as CustomEvent<unknown>).detail;
      if (typeof modelId !== "string" || !MODELS.some((model) => model.id === modelId)) return;
      const id = modelId as ModelId;
      const expiresAt = Date.now() + 60_000;
      setTemporarilyUnavailableModels((current) => ({ ...current, [id]: expiresAt }));
      window.setTimeout(() => {
        setTemporarilyUnavailableModels((current) => {
          if (current[id] !== expiresAt) return current;
          const next = { ...current };
          delete next[id];
          return next;
        });
      }, 60_000);
    };
    const handleInvalidModel = (event: Event) => {
      const modelId = (event as CustomEvent<unknown>).detail;
      if (typeof modelId !== "string" || !MODELS.some((model) => model.id === modelId)) return;
      setInvalidModels((current) => ({ ...current, [modelId as ModelId]: true }));
    };
    window.addEventListener("kyorah:model-temporarily-unavailable", handleTemporarilyUnavailable);
    window.addEventListener("kyorah:model-invalid", handleInvalidModel);
    return () => {
      window.removeEventListener("kyorah:model-temporarily-unavailable", handleTemporarilyUnavailable);
      window.removeEventListener("kyorah:model-invalid", handleInvalidModel);
    };
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    settingsCloseButtonRef.current?.focus();
    const handleDialogKeys = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeSettings();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = settingsDialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleDialogKeys);
    return () => window.removeEventListener("keydown", handleDialogKeys);
  }, [settingsOpen]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileSidebarOpen(false);
        mobileMenuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileSidebarOpen]);

  function closeMobileSidebar() {
    setMobileSidebarOpen(false);
    mobileMenuButtonRef.current?.focus();
  }

  function changeModel(modelId: string) {
    const model = catalogModels.find((candidate) => candidate.id === modelId && candidate.available);
    if (!model) return;
    setSelectedModel(model.id);
    setModelNotice("");
    try {
      window.localStorage.setItem("kyorah:selected-model", model.id);
    } catch {
      setModelNotice("Não foi possível salvar a preferência de modelo.");
    }
    window.dispatchEvent(new CustomEvent("kyorah:model-changed", { detail: model.id }));
  }

  async function shareConversation() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShareNotice("Link copiado");
    } catch {
      setShareNotice("Não foi possível copiar o link");
    }
  }

  function changeTheme(nextTheme: Theme) {
    setTheme(nextTheme);
    setSettingsNotice("");
  }

  function openSettings() {
    settingsTriggerRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    setSettingsOpen(true);
  }

  function closeSettings() {
    setSettingsOpen(false);
    window.requestAnimationFrame(() => settingsTriggerRef.current?.focus());
  }

  return (
    <ModelCatalogContext.Provider value={{ models: catalogModels, primaryModel, selectedModel, toolAccess }}>
    <div
      data-theme={theme}
      className="kyorah-app-shell flex min-h-screen flex-col bg-[#080910] text-white md:flex-row"
    >
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-40 top-20 h-[400px] w-[400px] rounded-full bg-violet-600/[0.035] blur-[140px]" />
        <div className="absolute -right-40 bottom-0 h-[400px] w-[400px] rounded-full bg-cyan-500/[0.025] blur-[140px]" />
      </div>

      <ConversationSidebar
        email={email}
        planName={planName}
        remainingCredits={remainingCredits}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onToggle={() => setSidebarCollapsed((value) => !value)}
        onMobileClose={closeMobileSidebar}
        onOpenSettings={openSettings}
      />

      {mobileSidebarOpen && (
        <button
          type="button"
          aria-label="Fechar navegação"
          className="kyorah-mobile-sidebar-backdrop"
          onClick={closeMobileSidebar}
        />
      )}

      <div
        className={`kyorah-app-frame relative z-10 flex min-w-0 flex-1 flex-col md:min-h-screen ${
          sidebarCollapsed ? "md:ml-[76px]" : "md:ml-[256px]"
        }`}
      >
        <header className="kyorah-app-header sticky top-0 z-10 flex min-h-[58px] items-center justify-between gap-3 border-b border-white/[0.065] bg-[#090a11]/75 px-4 backdrop-blur-2xl sm:px-5 md:px-8">
          <div className="kyorah-topbar-identity flex min-w-0 items-center gap-3">
            <button
              ref={mobileMenuButtonRef}
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Abrir navegação"
              aria-controls="kyorah-navigation-drawer"
              aria-expanded={mobileSidebarOpen}
              title="Abrir navegação"
              className="kyorah-mobile-menu-button mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.025] text-zinc-400 transition hover:bg-white/[0.06] hover:text-white md:hidden"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <span className="kyorah-mobile-brand" aria-hidden="true">
              <KyorahWordmark className="kyorah-mobile-wordmark" />
              <span>EXODUM</span>
            </span>
            <label className="sr-only" htmlFor="app-model-select">Modelo de IA</label>
            <div className={`kyorah-topbar-model relative ${pathname === "/app" ? "hidden" : ""}`}>
              <span className="kyorah-topbar-model-label">Modelo</span>
              <select
                id="app-model-select"
                value={catalogModels.some((model) => model.id === selectedModel) ? selectedModel : ""}
                onChange={(event) => changeModel(event.target.value)}
                disabled={!catalogModels.some((model) => model.available)}
                title={modelNotice || "Selecionar modelo"}
                className="kyorah-topbar-model-select max-w-[210px] appearance-none rounded-full border border-white/[0.09] bg-white/[0.035] py-2 pl-3 pr-8 text-[10px] text-zinc-300 outline-none transition hover:border-white/[0.16] focus:border-violet-300/40 disabled:opacity-50 sm:max-w-[250px]"
              >
                {!catalogModels.length && (
                  <option value="">{modelNotice ? "Modelos indisponíveis" : "Carregando modelos..."}</option>
                )}
                {catalogModels.map((model) => (
                  <option key={model.id} value={model.id} disabled={!model.available}>
                    {model.name} {model.version} · {model.edition}{!model.planAvailable ? " · indisponível neste plano" : ""}
                  </option>
                ))}
              </select>
              <ChevronDown className="kyorah-topbar-model-chevron pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
            </div>
          </div>

          <div className="kyorah-topbar-actions flex shrink-0 items-center gap-2">
            <span className="kyorah-topbar-notice hidden text-[9px] text-zinc-600 lg:block">
              {modelNotice || shareNotice || "INTELLIGENCE. INNOVATION. HUMANITY."}
            </span>
            <NotificationCenter />
            <button
              type="button"
              onClick={() => void shareConversation()}
              aria-label="Compartilhar conversa copiando o link"
              title={shareNotice || "Copiar link da conversa"}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.025] text-zinc-500 transition hover:border-white/[0.12] hover:text-zinc-200"
            >
              <Share2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={openSettings}
              aria-label="Abrir configurações"
              title="Configurações"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.025] text-zinc-500 transition hover:border-white/[0.12] hover:text-zinc-200"
            >
              <Settings2 className="h-4 w-4" />
            </button>
          </div>
        </header>

        {modelNotice && (
          <p role="status" className="sr-only">{modelNotice}</p>
        )}

        <main className="kyorah-app-main mx-auto flex min-h-0 w-full max-w-[1500px] flex-1 flex-col px-4 py-5 sm:px-6 md:px-9 md:py-7">
          {children}
        </main>
      </div>

      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeSettings();
          }}
        >
          <section
            ref={settingsDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            tabIndex={-1}
            className="kyorah-glass max-h-[min(88dvh,680px)] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-[#10111a] p-5 shadow-[0_30px_100px_rgba(0,0,0,0.65)] sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Preferências
                </p>
                <h2 id="settings-title" className="mt-2 text-xl font-medium text-white">
                  Configurações
                </h2>
              </div>
              <button
                ref={settingsCloseButtonRef}
                type="button"
                onClick={closeSettings}
                aria-label="Fechar configurações"
                className="rounded-lg p-2 text-zinc-500 transition hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-6 space-y-6">
              <section>
                <p className="text-xs font-medium text-zinc-200">Tema</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => changeTheme("dark")}
                      aria-pressed={theme === "dark"}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition ${
                        theme === "dark"
                          ? "border-violet-300/35 bg-violet-300/[0.08] text-violet-100"
                          : "border-white/[0.08] text-zinc-500 hover:text-zinc-200"
                      }`}
                    >
                      <Moon className="h-3.5 w-3.5" />
                      Escuro
                      {theme === "dark" && <Check className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => changeTheme("light")}
                      aria-pressed={theme === "light"}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition ${
                        theme === "light"
                          ? "border-violet-300/35 bg-violet-300/[0.08] text-violet-100"
                          : "border-white/[0.08] text-zinc-500 hover:text-zinc-200"
                      }`}
                    >
                      <Sun className="h-3.5 w-3.5" />
                      Claro
                      {theme === "light" && <Check className="h-3 w-3" />}
                    </button>
                </div>
              </section>
              <Link
                href="/app/settings"
                onClick={closeSettings}
                className="inline-flex min-h-10 items-center text-xs text-zinc-400 transition hover:text-white"
              >
                Abrir configurações completas
              </Link>
            </div>

            {settingsNotice && (
              <p role="status" className="mt-4 text-[10px] text-amber-300">{settingsNotice}</p>
            )}
            <div className="mt-7 flex justify-end">
              <button
                type="button"
                onClick={closeSettings}
                className="rounded-xl border border-white/[0.1] bg-white/[0.06] px-4 py-2 text-xs text-zinc-200 transition hover:bg-white/[0.1]"
              >
                Concluir
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
    </ModelCatalogContext.Provider>
  );
}
