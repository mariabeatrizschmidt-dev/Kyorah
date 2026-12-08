import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getSession } from "@/lib/session";
import { createModelCatalogItem, getPrimaryModel, getPublicModels, MODELS } from "@/lib/models";
import { getUsageSummary } from "@/lib/usage";
import { getPlan, isModelAllowed } from "@/lib/entitlements";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session?.user?.id) redirect("/login");

  let plan = getPlan("origin");
  let usageSummary: Awaited<ReturnType<typeof getUsageSummary>> | null = null;
  try {
    usageSummary = await getUsageSummary(session.user.id);
    plan = getPlan(usageSummary.planId);
  } catch (error) {
    console.error("Kyorah protected layout could not resolve plan entitlements", error);
  }
  const allowedIds = getPublicModels();
  const models = MODELS
    .filter((model) => allowedIds.includes(model.id))
    .map((model) => createModelCatalogItem(model, isModelAllowed(plan.id, model.id)));
  const configuredPrimary = getPrimaryModel();
  const primaryModel = models.some((model) => model.id === configuredPrimary && model.available)
    ? configuredPrimary
    : models.find((model) => model.available)?.id ?? models[0]?.id ?? configuredPrimary;

  return (
    <AppShell
      email={session.user.email}
      planName={usageSummary ? plan.name : null}
      remainingCredits={usageSummary?.normal.remaining ?? null}
      models={models}
      primaryModel={primaryModel}
      toolAccess={plan.tools}
    >
      {children}
    </AppShell>
  );
}
