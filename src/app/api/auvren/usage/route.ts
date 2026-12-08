import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { verifyVoiceUsageReceipt } from "@/lib/auvren/usage-receipt.mjs";
import { isSameOrigin } from "@/lib/request-origin";
import { settleUsage } from "@/lib/usage";

const bodySchema = z.object({
  usageReceipt: z.string().min(1).max(512),
}).strict();

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Origem da solicitação inválida." }, { status: 403 });
  }

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Dados de uso de voz inválidos." }, { status: 400 });
  }
  const signingSecret = process.env.AUTH_SECRET?.trim();
  if (!signingSecret) {
    return NextResponse.json({ error: "A validação da sessão de voz não está configurada." }, { status: 503 });
  }

  const now = Date.now();
  const receipt = verifyVoiceUsageReceipt(
    body.data.usageReceipt,
    session.user.id,
    signingSecret,
    now,
    60 * 60 * 1000,
  );
  if (!receipt) {
    return NextResponse.json({ error: "A sessão de voz é inválida ou expirou." }, { status: 400 });
  }

  const elapsedSeconds = Math.max(1, Math.min(30 * 60, Math.floor((now - receipt.issuedAt) / 1000)));
  const minutes = Math.ceil(elapsedSeconds / 60);
  try {
    const charge = await settleUsage(session.user.id, receipt.requestId, minutes);
    if (!charge.allowed) {
      return NextResponse.json({
        error: "A reserva de uso desta sessão de voz expirou ou não está mais disponível.",
      }, { status: 409 });
    }
    return NextResponse.json({ chargedMinutes: minutes });
  } catch {
    console.error("Auvren usage accounting failed");
    return NextResponse.json({ error: "Não foi possível registrar o uso de voz." }, { status: 503 });
  }
}
