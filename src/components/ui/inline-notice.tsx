import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, LockKeyhole, XCircle } from "lucide-react";

type NoticeTone = "info" | "warning" | "error" | "success" | "blocked";

const toneDetails: Record<NoticeTone, { label: string; icon: typeof Info }> = {
  info: { label: "Informação", icon: Info },
  warning: { label: "Aviso", icon: AlertTriangle },
  error: { label: "Erro", icon: XCircle },
  success: { label: "Concluído", icon: CheckCircle2 },
  blocked: { label: "Acesso bloqueado", icon: LockKeyhole },
};

export function InlineNotice({
  tone,
  children,
  className = "",
}: {
  tone: NoticeTone;
  children: ReactNode;
  className?: string;
}) {
  const { label, icon: Icon } = toneDetails[tone];
  const urgent = tone === "error" || tone === "blocked";

  return (
    <div
      className={`kyorah-inline-notice ${className}`.trim()}
      data-tone={tone}
      role={urgent ? "alert" : "status"}
      aria-live={urgent ? "assertive" : "polite"}
    >
      <Icon className="kyorah-inline-notice__icon" size={16} aria-hidden="true" />
      <span className="kyorah-inline-notice__content">
        <strong>{label}</strong>
        <span>{children}</span>
      </span>
    </div>
  );
}
