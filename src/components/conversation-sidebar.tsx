"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Box,
  CircleHelp,
  ChevronDown,
  ChevronLeft,
  Code2,
  Compass,
  CreditCard,
  Folder,
  Gauge,
  LogOut,
  Mic2,
  MessageSquare,
  MoreHorizontal,
  PanelLeft,
  Palette,
  Plus,
  Search,
  Settings2,
  Trash2,
  UserRound,
} from "lucide-react";
import { signOut } from "next-auth/react";
import { Brand } from "@/components/brand";

type Conversation = {
  id: string;
  title: string;
  model_id: string;
  created_at: string;
  updated_at: string;
};

function sameConversationList(left: Conversation[], right: Conversation[]) {
  return left.length === right.length && left.every((item, index) => {
    const next = right[index];
    return item.id === next.id && item.title === next.title && item.model_id === next.model_id &&
      item.created_at === next.created_at && item.updated_at === next.updated_at;
  });
}

const groups = [
  { title: "Workspace", links: [
    { href: "/app", label: "Chat", icon: MessageSquare },
    { href: "/app/auvren", label: "Auvren Live", icon: Mic2 },
    { href: "/app/wimi", label: "WIMI", icon: Palette },
    { href: "/app/history", label: "Histórico de chats", icon: MessageSquare },
    { href: "/app/library", label: "Biblioteca", icon: Folder },
    { href: "/app/explore", label: "Explorar", icon: Compass },
  ] },
  { title: "OMNIA Intelligence", links: [
    { href: "/app/models", label: "Modelos", icon: Box },
    { href: "/app/developer", label: "Integrações", icon: Code2 },
  ] },
  { title: "", links: [
    { href: "/app/settings", label: "Configurações", icon: Settings2 },
    { href: "/app/plans", label: "Plano e uso", icon: CreditCard },
    { href: "/app/settings?tab=account", label: "Conta", icon: UserRound },
  ] },
];

function historyGroup(updatedAt: string): string {
  const date = new Date(updatedAt);
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.floor((startOfDay.getTime() - start.getTime()) / 86_400_000);
  if (days <= 0) return "Hoje";
  if (days === 1) return "Ontem";
  if (days < 7) return "Últimos 7 dias";
  if (days < 30) return "Últimos 30 dias";
  return "Anteriores";
}

export function ConversationSidebar({
  email,
  planName,
  remainingCredits,
  collapsed,
  onToggle,
  mobileOpen,
  onMobileClose,
  onOpenSettings,
}: {
  email?: string | null;
  planName?: string | null;
  remainingCredits?: number | null;
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
  onOpenSettings: () => void;
}) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [accountMenuPosition, setAccountMenuPosition] = useState({ left: 12, top: 12 });
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeConversationId = searchParams.get("conversation");

  const positionAccountMenu = useCallback(() => {
    const anchor = accountButtonRef.current?.getBoundingClientRect();
    if (!anchor) return;
    const menuWidth = Math.min(256, window.innerWidth - 24);
    const menuHeight = Math.min(372, window.innerHeight - 24);
    const sidePlacement = collapsed && window.matchMedia("(min-width: 768px)").matches;
    const preferredLeft = sidePlacement ? anchor.right + 8 : anchor.left;
    const left = Math.max(12, Math.min(preferredLeft, window.innerWidth - menuWidth - 12));
    const preferredTop = sidePlacement ? anchor.bottom - menuHeight : anchor.top - menuHeight - 8;
    const top = Math.max(12, Math.min(preferredTop, window.innerHeight - menuHeight - 12));
    setAccountMenuPosition({ left, top });
  }, [collapsed]);

  function toggleAccountMenu() {
    if (accountMenuOpen) {
      setAccountMenuOpen(false);
      return;
    }
    positionAccountMenu();
    setAccountMenuOpen(true);
  }

  useEffect(() => {
    if (!accountMenuOpen) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !accountMenuRef.current?.contains(target) && !accountButtonRef.current?.contains(target)) {
        setAccountMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
        accountButtonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", positionAccountMenu);
    document.addEventListener("scroll", positionAccountMenu, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", positionAccountMenu);
      document.removeEventListener("scroll", positionAccountMenu, true);
    };
  }, [accountMenuOpen, positionAccountMenu]);

  const refreshHistory = useCallback(async (search = query) => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      const queryString = params.toString();
      const response = await fetch(`/api/chat${queryString ? `?${queryString}` : ""}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Não foi possível carregar o histórico.");
      const data = await response.json() as { conversations?: Conversation[] };
      const nextConversations = data.conversations || [];
      setConversations((current) => sameConversationList(current, nextConversations) ? current : nextConversations);
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Histórico indisponível.");
    }
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refreshHistory(query), 250);
    return () => window.clearTimeout(timer);
  }, [query, refreshHistory]);

  useEffect(() => {
    const update = () => void refreshHistory(query);
    window.addEventListener("kyorah:conversation-updated", update);
    return () => window.removeEventListener("kyorah:conversation-updated", update);
  }, [query, refreshHistory]);

  const grouped = ["Hoje", "Ontem", "Últimos 7 dias", "Últimos 30 dias", "Anteriores"]
    .map((title) => ({
      title,
      items: conversations.filter((conversation) => historyGroup(conversation.updated_at) === title),
    }))
    .filter((group) => group.items.length > 0);

  function closeDrawerOnMobile() {
    if (window.matchMedia("(max-width: 767px)").matches) onMobileClose();
  }

  async function renameConversation(conversation: Conversation) {
    const title = window.prompt("Novo título da conversa:", conversation.title)?.trim();
    if (!title || title === conversation.title) return;
    try {
      const response = await fetch(`/api/chat?conversationId=${conversation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!response.ok) throw new Error("Não foi possível renomear a conversa.");
      await refreshHistory();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível renomear.");
    }
  }

  async function deleteConversation(conversation: Conversation) {
    if (!window.confirm(`Excluir “${conversation.title}” e suas mensagens?`)) return;
    try {
      const response = await fetch(`/api/chat?conversationId=${conversation.id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Não foi possível excluir a conversa.");
      await refreshHistory();
      window.dispatchEvent(new Event("kyorah:conversation-updated"));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível excluir.");
    }
  }

  return (
    <aside
      id="kyorah-navigation-drawer"
      aria-label="Navegação e conversas"
      data-collapsed={collapsed}
      className={`kyorah-sidebar relative z-20 flex w-full flex-col border-b border-white/[0.08] bg-[#0a0b12]/95 p-4 backdrop-blur-2xl md:fixed md:inset-y-0 md:border-b-0 md:border-r md:border-white/[0.07] md:px-4 md:py-5 ${collapsed ? "md:w-[76px]" : "md:w-[256px]"} ${mobileOpen ? "kyorah-sidebar-mobile-open" : ""}`}
    >
      <div className="kyorah-sidebar-top">
      <div className={`mb-5 flex shrink-0 items-center ${collapsed ? "justify-center" : "justify-between"}`}>
        <Link href="/app" aria-label="Kyorah Exodum — Início" onClick={closeDrawerOnMobile} className="kyorah-sidebar-brand-link">
          <Brand compact={collapsed} />
          {!collapsed && <span className="kyorah-sidebar-brand-edition"><strong>EXODUM</strong><small>OMNIA · APEIRONlabs</small></span>}
        </Link>
        <button
          type="button"
          onClick={() => {
            if (window.matchMedia("(max-width: 767px)").matches) {
              onMobileClose();
              return;
            }
            onToggle();
          }}
          aria-label={mobileOpen ? "Fechar navegação" : collapsed ? "Expandir sidebar" : "Recolher sidebar"}
          title={mobileOpen ? "Fechar navegação" : collapsed ? "Expandir sidebar" : "Recolher sidebar"}
          className="hidden h-8 w-8 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.025] text-zinc-500 hover:text-zinc-200 md:flex"
        >
          {collapsed ? <PanelLeft className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <Link
        href="/app?new=1"
        onClick={closeDrawerOnMobile}
        title="Novo chat"
        className={`mb-3 flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/[0.14] bg-white/[0.08] px-3 py-2.5 text-xs font-medium text-zinc-100 transition hover:bg-white/[0.13] ${collapsed ? "md:px-0" : ""}`}
      >
        <Plus className="h-4 w-4 shrink-0" />
        {!collapsed && <span className="hidden md:inline">Novo Chat</span>}
        <span className="md:hidden">Novo Chat</span>
      </Link>

      <label className={`mb-1 flex h-9 shrink-0 items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 ${collapsed ? "md:hidden" : ""}`}>
          <Search className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Pesquisar conversas"
            aria-label="Pesquisar conversas"
            className="min-w-0 flex-1 bg-transparent text-[11px] text-zinc-200 outline-none placeholder:text-zinc-600"
          />
      </label>
      </div>

      <div className="kyorah-sidebar-middle">
      <nav aria-label="Navegação principal" className="kyorah-sidebar-nav flex gap-1 md:flex-col">
        {groups.map((group) => (
          <div key={group.title} className="flex gap-1 md:mb-5 md:flex-col">
            {!collapsed && <p className="hidden px-2 pb-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-zinc-600 md:block">{group.title}</p>}
            {group.links.map(({ href, label, icon: Icon }) => (
              <Link
                key={`${group.title}-${label}`}
                href={href}
                onClick={closeDrawerOnMobile}
                aria-current={pathname === href.split("?")[0] ? "page" : undefined}
                aria-label={label}
                title={collapsed ? label : undefined}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-[11px] transition hover:bg-white/[0.045] hover:text-zinc-200 ${pathname === href.split("?")[0] ? "bg-white/[0.06] text-zinc-200" : "text-zinc-500"}`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className={collapsed ? "md:hidden" : "md:inline"}>{label}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>

      <section className={`kyorah-sidebar-history mt-2 flex min-h-0 flex-1 flex-col ${collapsed ? "md:hidden" : ""}`}>
        <div className="kyorah-sidebar-history-heading mb-2 flex shrink-0 items-center justify-between px-2">
          <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-zinc-600">Histórico recente</p>
          <ChevronDown className="h-3 w-3 text-zinc-700" />
        </div>
        <div className="kyorah-sidebar-history-list">
        {notice && <p role="status" className="px-2 py-2 text-[10px] text-amber-300">{notice}</p>}
        {grouped.length ? grouped.map((group) => (
          <div key={group.title} className="mb-3">
            <p className="px-2 py-1 text-[9px] text-zinc-700">{group.title}</p>
            {group.items.map((conversation) => (
              <div key={conversation.id} className="group flex items-center gap-1 rounded-lg hover:bg-white/[0.04]">
                <Link
                  href={`/app?conversation=${conversation.id}`}
                  onClick={closeDrawerOnMobile}
                  aria-current={activeConversationId === conversation.id ? "page" : undefined}
                  title={`${conversation.title} · ${new Date(conversation.updated_at).toLocaleString("pt-BR")}`}
                  className={`min-w-0 flex-1 truncate rounded px-2 py-2 text-[10px] hover:text-zinc-100 ${activeConversationId === conversation.id ? "bg-white/[0.07] text-zinc-100" : "text-zinc-400"}`}
                >
                  {conversation.title}
                </Link>
                <details className="relative">
                  <summary aria-label={`Ações de ${conversation.title}`} className="list-none cursor-pointer p-1 text-zinc-700 hover:text-zinc-300">
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </summary>
                  <div className="absolute right-0 top-full z-30 min-w-32 rounded-lg border border-white/10 bg-[#151620] p-1 shadow-xl">
                    <button type="button" onClick={() => void renameConversation(conversation)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[10px] text-zinc-300 hover:bg-white/5">Renomear</button>
                    <button type="button" onClick={() => void deleteConversation(conversation)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[10px] text-red-300 hover:bg-red-400/10"><Trash2 className="h-3 w-3" /> Excluir</button>
                  </div>
                </details>
              </div>
            ))}
          </div>
        )) : !notice && <p className="px-2 py-2 text-[10px] text-zinc-700">Nenhuma conversa recente</p>}
        </div>
      </section>
      </div>

      <div className={`kyorah-sidebar-account mt-auto shrink-0 border-t border-white/[0.07] pt-3 ${collapsed ? "md:flex md:justify-center" : ""}`}>
        <button
          ref={accountButtonRef}
          type="button"
          onClick={toggleAccountMenu}
          aria-label="Abrir menu da conta"
          aria-haspopup="menu"
          aria-controls="kyorah-account-menu"
          aria-expanded={accountMenuOpen}
          title="Conta Kyorah"
          className={`flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left transition hover:bg-white/[0.055] ${collapsed ? "md:w-10 md:justify-center md:p-1" : ""}`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-cyan-300/20 bg-cyan-300/[0.08] text-[11px] font-medium text-cyan-100">{email?.charAt(0).toUpperCase() || "K"}</span>
          <span className={`min-w-0 flex-1 ${collapsed ? "md:hidden" : ""}`}>
            <span className="block truncate text-[11px] text-zinc-300">Conta Kyorah</span>
            <span className="block truncate text-[9px] text-zinc-600">{email || "Conta conectada"}</span>
          </span>
          {!collapsed && <Settings2 className="h-4 w-4 shrink-0 text-zinc-600" aria-hidden="true" />}
        </button>
      </div>

      {accountMenuOpen && typeof document !== "undefined" && createPortal(
        <div
          ref={accountMenuRef}
          id="kyorah-account-menu"
          role="menu"
          aria-label="Menu da conta"
          className="kyorah-account-menu"
          style={{ left: accountMenuPosition.left, top: accountMenuPosition.top }}
        >
          <div className="kyorah-account-menu-summary">
            <span className="kyorah-account-avatar">{email?.charAt(0).toUpperCase() || "K"}</span>
            <div className="min-w-0">
              <strong>Conta Kyorah</strong>
              <span title={email || undefined}>{email || "Conta conectada"}</span>
            </div>
          </div>
          <div className="kyorah-account-status" aria-label="Informações do plano e uso">
            <span><CreditCard aria-hidden="true" /> {planName || "Plano indisponível"}</span>
            <span><Gauge aria-hidden="true" /> {remainingCredits === null || remainingCredits === undefined ? "Uso indisponível" : `${remainingCredits.toLocaleString("pt-BR")} créditos restantes`}</span>
          </div>
          <div className="kyorah-account-menu-divider" />
          <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); onOpenSettings(); }}><Palette aria-hidden="true" /> Personalização</button>
          <Link href="/app/settings?tab=account" role="menuitem" onClick={() => { setAccountMenuOpen(false); closeDrawerOnMobile(); }}><UserRound aria-hidden="true" /> Perfil</Link>
          <Link href="/app/settings" role="menuitem" onClick={() => { setAccountMenuOpen(false); closeDrawerOnMobile(); }}><Settings2 aria-hidden="true" /> Configurações</Link>
          <Link href="/app/explore" role="menuitem" onClick={() => { setAccountMenuOpen(false); closeDrawerOnMobile(); }}><CircleHelp aria-hidden="true" /> Ajuda e recursos</Link>
          <div className="kyorah-account-menu-divider" />
          <button type="button" role="menuitem" className="kyorah-account-signout" onClick={() => void signOut({ redirectTo: "/" })}><LogOut aria-hidden="true" /> Sair</button>
        </div>,
        document.body,
      )}
    </aside>
  );
}
