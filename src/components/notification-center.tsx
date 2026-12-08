"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Check, CheckCheck, LoaderCircle, X } from "lucide-react";

type NotificationCategory =
  | "account_security"
  | "credits_plans"
  | "platform"
  | "ai_processing"
  | "system";

type NotificationItem = {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  unread: boolean;
};

const categoryLabels: Record<NotificationCategory, string> = {
  account_security: "Conta e segurança",
  credits_plans: "Créditos e planos",
  platform: "Plataforma e novidades",
  ai_processing: "IA e processamento",
  system: "Sistema e funcionamento",
};

function isNotificationCategory(value: unknown): value is NotificationCategory {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(categoryLabels, value);
}

function parseNotifications(value: unknown): NotificationItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is NotificationItem => (
    Boolean(
      item &&
      typeof item === "object" &&
      "id" in item && typeof item.id === "string" &&
      "category" in item && isNotificationCategory(item.category) &&
      "title" in item && typeof item.title === "string" &&
      "body" in item && typeof item.body === "string" &&
      "createdAt" in item && typeof item.createdAt === "string" &&
      "unread" in item && typeof item.unread === "boolean"
    )
  ));
}

export function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  const refresh = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      const data = await response.json() as { error?: string; notifications?: unknown; unreadCount?: unknown };
      if (!response.ok) throw new Error(data.error || "Não foi possível carregar as notificações.");
      const notifications = parseNotifications(data.notifications);
      setItems(notifications);
      setUnreadCount(Number.isSafeInteger(data.unreadCount) ? Math.max(0, Number(data.unreadCount)) : 0);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível carregar as notificações.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh(true);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 60_000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !panelRef.current?.contains(event.target) &&
        !triggerRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  async function markRead(notificationId?: string) {
    setUpdating(true);
    setError("");
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(notificationId
          ? { action: "read", notificationId }
          : { action: "read-all" }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível atualizar as notificações.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível atualizar as notificações.");
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setOpen((current) => !current);
          if (!open) void refresh();
        }}
        aria-label={unreadCount ? `Notificações, ${unreadCount} não lidas` : "Notificações"}
        aria-expanded={open}
        aria-controls="kyorah-notification-panel"
        title="Notificações"
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.025] text-zinc-500 transition hover:border-white/[0.12] hover:text-zinc-200"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex min-h-4 min-w-4 items-center justify-center rounded-full border border-[#090a11] bg-cyan-300 px-1 text-[9px] font-semibold leading-none text-slate-950">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section
          ref={panelRef}
          id="kyorah-notification-panel"
          aria-label="Central de notificações"
          className="absolute right-0 top-[calc(100%+12px)] z-50 w-[min(380px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-white/[0.11] bg-[#10111a]/[0.98] shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
        >
          <header className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
            <div>
              <h2 className="text-sm font-medium text-zinc-100">Notificações</h2>
              <p className="mt-0.5 text-[10px] text-zinc-500">
                {unreadCount ? `${unreadCount} não lida${unreadCount === 1 ? "" : "s"}` : "Atualizações da sua conta"}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void markRead()}
                  className="flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-[10px] text-cyan-200/80 transition hover:bg-white/[0.05] hover:text-cyan-100 disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Marcar todas como lidas
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar notificações"
                className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {error && <p role="alert" className="px-4 py-3 text-xs text-amber-200">{error}</p>}
          {loading && !items.length ? (
            <div role="status" className="flex items-center justify-center gap-2 px-4 py-10 text-xs text-zinc-500">
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Carregando notificações
            </div>
          ) : items.length ? (
            <ul className="max-h-[min(65vh,520px)] overflow-y-auto">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={`border-b border-white/[0.045] px-4 py-3 last:border-0 ${item.unread ? "bg-cyan-300/[0.035]" : ""}`}
                >
                  <div className="flex items-start gap-3">
                    <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${item.unread ? "bg-cyan-300" : "bg-zinc-700"}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[9px] font-medium uppercase tracking-[0.12em] text-violet-200/70">
                        {categoryLabels[item.category]}
                      </p>
                      <p className={`mt-1 text-xs ${item.unread ? "font-medium text-zinc-100" : "text-zinc-300"}`}>
                        {item.title}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-[11px] leading-5 text-zinc-500">{item.body}</p>
                      <time dateTime={item.createdAt} className="mt-1.5 block text-[9px] text-zinc-600">
                        {new Date(item.createdAt).toLocaleString("pt-BR")}
                      </time>
                    </div>
                    {item.unread && (
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => void markRead(item.id)}
                        aria-label={`Marcar como lida: ${item.title}`}
                        title="Marcar como lida"
                        className="rounded-md p-1 text-zinc-600 transition hover:bg-white/[0.06] hover:text-cyan-200 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : !error ? (
            <div className="px-5 py-10 text-center">
              <Bell className="mx-auto h-5 w-5 text-zinc-700" aria-hidden="true" />
              <p className="mt-3 text-xs text-zinc-400">Você está em dia.</p>
              <p className="mt-1 text-[10px] text-zinc-600">Avisaremos aqui quando houver uma atualização relevante.</p>
            </div>
          ) : null}
        </section>
      )}
    </div>
  );
}
