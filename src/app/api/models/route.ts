import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { createModelCatalogItem, getPrimaryModel, getPublicModels, MODELS } from "@/lib/models";
import { getUsageSummary } from "@/lib/usage";
import { getPlan, isModelAllowed } from "@/lib/entitlements";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }

  try {
    const usage = await getUsageSummary(session.user.id);
    const plan = getPlan(usage.planId);
    const publicIds = getPublicModels();
    const models = MODELS
      .filter((model) => publicIds.includes(model.id))
      .map((model) => createModelCatalogItem(model, isModelAllowed(plan.id, model.id)));
    const configuredPrimary = getPrimaryModel();
    const primary = models.some((model) => model.id === configuredPrimary && model.available)
      ? configuredPrimary
      : models.find((model) => model.available)?.id ?? models[0]?.id;

    return NextResponse.json({
      models,
      primary: primary ?? null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Kyorah model catalog could not resolve plan entitlements", error);
    return NextResponse.json({ error: "Não foi possível carregar os modelos autorizados." }, { status: 503 });
  }
}
