import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { AUVREN_LIVE_CONFIG, AUVREN_LIVE_MODEL } from "@/lib/auvren/live-config";
import {
  createVoiceUsageReceipt,
  verifyVoiceUsageReceipt,
} from "@/lib/auvren/usage-receipt.mjs";
import { getAuvrenReservedSeconds } from "@/lib/auvren/usage-window.mjs";
import { isSameOrigin } from "@/lib/request-origin";
import {
  checkToolAllowance,
  getReservedToolUsage,
  releaseUsage,
  reserveToolUsage,
} from "@/lib/usage";

export const runtime = "nodejs";

const requestSchema = z.object({
  usageReceipt: z.string().min(1).max(512).optional(),
}).strict();

function providerStatus(error: unknown) {
  if (typeof error !== "object" || error === null || !("status" in error)) return null;
  return typeof error.status === "number" ? error.status : null;
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Origem da solicitação inválida." }, { status: 403 });
  }
  const body = requestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Dados de sessão de voz inválidos." }, { status: 400 });
  }

  const signingSecret = process.env.AUTH_SECRET?.trim();
  if (!signingSecret) {
    return NextResponse.json({ error: "A validação da sessão de voz ainda não está configurada." }, { status: 503 });
  }

  const now = Date.now();
  const usageReceipt = body.data.usageReceipt
    ? body.data.usageReceipt
    : createVoiceUsageReceipt(session.user.id, crypto.randomUUID(), now, signingSecret);
  const receiptClaims = verifyVoiceUsageReceipt(usageReceipt, session.user.id, signingSecret, now);
  if (!receiptClaims) {
    return NextResponse.json({ error: "A sessão de voz expirou. Inicie uma nova conversa." }, { status: 400 });
  }
  const existingReservation = await getReservedToolUsage(
    session.user.id,
    "auvren",
    receiptClaims.requestId,
  );
  let remainingMinutes: number | null = null;
  if (existingReservation === null) {
    const allowance = await checkToolAllowance(session.user.id, "auvren");
    if (!allowance.allowed) {
      return NextResponse.json({
        error: allowance.reason,
        renewalDate: allowance.renewalDate,
      }, { status: 429 });
    }
    remainingMinutes = allowance.remaining ?? 0;
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ error: "A integração de voz ainda não está configurada." }, { status: 503 });
  }

  let reservationCreated = false;
  let reservedMinutes = existingReservation;

  if (reservedMinutes === null) {
    const requestedMinutes = Math.min(remainingMinutes ?? 0, 30);
    if (getAuvrenReservedSeconds(receiptClaims.issuedAt, now, requestedMinutes) < 1) {
      return NextResponse.json({ error: "A sessão de voz atingiu o tempo reservado." }, { status: 429 });
    }
    const reservation = await reserveToolUsage(
      session.user.id,
      "auvren",
      receiptClaims.requestId,
      requestedMinutes,
    );
    if (!reservation.allowed) {
      return NextResponse.json({
        error: "A cota de voz disponível foi consumida por outra sessão.",
      }, { status: 429 });
    }
    reservationCreated = true;
    reservedMinutes = reservation.reservedQuantity;
  }

  const maxActiveSeconds = getAuvrenReservedSeconds(
    receiptClaims.issuedAt,
    now,
    reservedMinutes ?? 0,
  );
  if (maxActiveSeconds < 1) {
    if (reservationCreated || existingReservation !== null) {
      try {
        const released = await releaseUsage(session.user.id, receiptClaims.requestId);
        if (reservationCreated && !released) {
          throw new Error("AUVREN_USAGE_RESERVATION_RELEASE_FAILED");
        }
      } catch (error) {
        console.error("Auvren invalid reservation cleanup failed", {
          error: error instanceof Error ? error.message : "UNKNOWN_ERROR",
        });
        return NextResponse.json({ error: "Não foi possível liberar a reserva de voz." }, { status: 503 });
      }
    }
    return NextResponse.json({ error: "A sessão de voz atingiu o tempo reservado." }, { status: 429 });
  }

  try {
    const client = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1beta" },
    });
    const liveConfig = {
      ...AUVREN_LIVE_CONFIG,
      speechConfig: {
        languageCode: process.env.GEMINI_LIVE_LANGUAGE || "pt-BR",
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: process.env.GEMINI_LIVE_VOICE || "Charon",
          },
        },
      },
    };
    const token = await client.authTokens.create({
      config: {
        uses: 1,
        newSessionExpireTime: new Date(now + 60_000).toISOString(),
        expireTime: new Date(now + 30 * 60_000).toISOString(),
        liveConnectConstraints: {
          model: AUVREN_LIVE_MODEL,
          config: liveConfig,
        },
        lockAdditionalFields: [],
      },
    });

    if (!token.name) {
      console.error("Auvren ephemeral token response did not contain a token");
      if (reservationCreated) await releaseUsage(session.user.id, receiptClaims.requestId);
      return NextResponse.json({ error: "Não foi possível iniciar a sessão de voz." }, { status: 502 });
    }

    return NextResponse.json(
      { token: token.name, usageReceipt, maxActiveSeconds },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (reservationCreated) {
      try {
        await releaseUsage(session.user.id, receiptClaims.requestId);
      } catch (releaseError) {
        console.error("Auvren usage reservation cleanup failed", releaseError);
      }
    }
    const status = providerStatus(error);
    console.error("Auvren ephemeral token provisioning failed", { providerStatus: status });
    if (status === 429) {
      return NextResponse.json(
        { error: "O canal ao vivo está limitando novas sessões. Aguarde antes de tentar novamente." },
        { status: 429 },
      );
    }
    if (status === 401 || status === 403) {
      return NextResponse.json(
        { error: "Não foi possível autorizar esta sessão ao vivo." },
        { status: 502 },
      );
    }
    return NextResponse.json(
      { error: status && status >= 500
        ? "O canal ao vivo está temporariamente indisponível."
        : "Não foi possível autenticar a sessão de voz." },
      { status: status && status >= 500 ? 503 : 502 },
    );
  }
}
