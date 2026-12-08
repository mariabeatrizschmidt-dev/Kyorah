import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { PLAN_IDS, PLAN_ENTITLEMENTS, getPlan } from "@/lib/entitlements";
import { ensureSubscription, getUsageSummary } from "@/lib/usage";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }
  try {
    const subscription = await ensureSubscription(session.user.id);
    const usage = await getUsageSummary(session.user.id);
    return NextResponse.json({
      subscription,
      usage,
      plans: PLAN_IDS.map((id) => PLAN_ENTITLEMENTS[id]),
      checkoutAvailable: false,
    });
  } catch (error) {
    console.error("Kyorah subscription query failed", error);
    return NextResponse.json({ error: "Não foi possível carregar o plano." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }
  const body = z.object({
    planId: z.enum(["origin", "ascend", "elite", "sommet"]),
    action: z.enum(["change", "cancel"]).optional(),
  }).strict().safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Solicitação de plano inválida." }, { status: 400 });
  }

  if (body.data.action === "cancel") {
    return NextResponse.json({
      error: "O cancelamento automático ainda não está disponível.",
      checkoutAvailable: false,
    }, { status: 409 });
  }

  if (body.data.planId !== "origin") {
    return NextResponse.json({
      error: "A contratação de planos pagos ainda não está disponível.",
      checkoutAvailable: false,
    }, { status: 409 });
  }

  const subscription = await ensureSubscription(session.user.id);
  const plan = getPlan(subscription.plan_id);
  return NextResponse.json({
    subscription,
    usage: await getUsageSummary(session.user.id),
    currentPlan: plan,
    checkoutAvailable: false,
  });
}
