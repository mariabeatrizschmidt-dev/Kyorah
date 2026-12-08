import type { ReactNode } from "react";

export function AppPageHeader({
  eyebrow,
  title,
  description,
  actions,
  centered = false,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  centered?: boolean;
}) {
  return (
    <header className={`ke-page-header${centered ? " ke-page-header--centered" : ""}`}>
      <div className="min-w-0">
        <p className="ke-page-eyebrow">{eyebrow}</p>
        <h1 className="ke-page-title">{title}</h1>
        {description && <p className="ke-page-description">{description}</p>}
      </div>
      {actions && <div className="ke-page-actions">{actions}</div>}
    </header>
  );
}
