import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { isSameOrigin } from "@/lib/request-origin";
import { checkToolAllowance, releaseUsage, reserveToolUsage, settleUsage } from "@/lib/usage";
import { createWimiFormData, parseWimiProviderResponse } from "@/lib/wimi/provider.mjs";
import { deleteOwnedAttachment, persistAttachment } from "@/lib/files/storage";
import { processUpload } from "@/lib/files/processing";
import { validateUpload } from "@/lib/files/validation";
import { createUserNotification } from "@/lib/notifications";

export const runtime = "nodejs";
const MAX_WIMI_IMAGE_BYTES = 20 * 1024 * 1024;

const requestSchema = z.object({
  prompt: z.string().trim().min(3).max(2_000),
}).strict();

function isWorkersAiModel(value: string) {
  const segments = value.split("/");
  return segments.length >= 3 &&
    segments[0] === "@cf" &&
    segments.slice(1).every((segment) => /^[a-z0-9][a-z0-9._-]*$/i.test(segment));
}

async function updateGeneration(
  userId: string,
  requestId: string,
  status: "completed" | "failed",
  providerStatus: number | null,
  attachmentId: string | null = null,
) {
  try {
    const db = getDb();
    const rows = await db`
      WITH updated_generation AS (
        UPDATE wimi_generations
        SET status = ${status}, provider_status = ${providerStatus},
            attachment_id = ${attachmentId},
            image_persisted = ${attachmentId !== null}, updated_at = NOW()
        WHERE user_id = ${userId} AND request_id = ${requestId}
        RETURNING user_id, attachment_id
      ),
      unexpire_attachment AS (
        UPDATE conversation_attachments a
        SET expires_at = NULL
        FROM updated_generation g
        WHERE g.attachment_id = a.id AND g.user_id = a.user_id
        RETURNING a.id
      )
      SELECT user_id FROM updated_generation
    `;
    return Boolean(rows[0]);
  } catch (error) {
    console.error("WIMI generation history update failed", {
      error: error instanceof Error ? error.message : "UNKNOWN_ERROR",
    });
    return false;
  }
}

async function notifyGeneration(
  userId: string,
  requestId: string,
  succeeded: boolean,
  historyStored = false,
) {
  try {
    let title: string;
    let body: string;
    if (!succeeded) {
      title = "Geração Wimi não concluída";
      body = "A solicitação de imagem não foi concluída. Consulte o histórico do Wimi para verificar o resultado.";
    } else if (historyStored) {
      title = "Imagem Wimi pronta";
      body = "Sua imagem foi gerada e salva no histórico do Wimi.";
    } else {
      title = "Imagem Wimi gerada";
      body = "Sua imagem foi gerada, mas o histórico não pôde ser atualizado.";
    }
    await createUserNotification({
      userId,
      eventKey: `wimi:${requestId}:${succeeded ? "completed" : "failed"}`,
      category: "ai_processing",
      title,
      body,
    });
  } catch (error) {
    console.error("WIMI notification could not be recorded", {
      error: error instanceof Error ? error.message : "UNKNOWN_ERROR",
    });
  }
}

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }

  try {
    const db = getDb();
    const generations = await db`
      SELECT request_id AS "requestId", prompt, model_id AS "modelId",
             status, image_persisted AS "imagePersisted",
             attachment_id AS "attachmentId", created_at AS "createdAt"
      FROM wimi_generations
      WHERE user_id = ${session.user.id}
      ORDER BY created_at DESC
      LIMIT 20
    `;
    return NextResponse.json({
      generations: generations.map((generation) => ({
        ...generation,
        imageUrl: typeof generation.attachmentId === "string"
          ? `/api/attachments/content?attachmentId=${encodeURIComponent(generation.attachmentId)}`
          : null,
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("WIMI generation history query failed");
    return NextResponse.json({ error: "Não foi possível acessar o histórico do WIMI." }, { status: 503 });
  }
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
    return NextResponse.json({ error: "Informe uma descrição válida para a imagem." }, { status: 400 });
  }

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const model = process.env.MODEL_WIMI?.trim();
  if (!accountId || !apiToken || !model) {
    const missingConfiguration = [
      !accountId ? "CLOUDFLARE_ACCOUNT_ID" : null,
      !apiToken ? "CLOUDFLARE_API_TOKEN" : null,
      !model ? "MODEL_WIMI" : null,
    ].filter((name): name is string => name !== null);
    console.error("WIMI generation configuration is incomplete", { missingConfiguration });
    return NextResponse.json({
      error: "O serviço de geração de imagens está temporariamente indisponível.",
    }, { status: 503 });
  }
  if (!isWorkersAiModel(model)) {
    return NextResponse.json({
      error: "O serviço de geração de imagens está temporariamente indisponível.",
    }, { status: 503 });
  }

  const allowance = await checkToolAllowance(session.user.id, "wimi");
  if (!allowance.allowed) {
    return NextResponse.json({
      error: allowance.reason,
      renewalDate: allowance.renewalDate,
    }, { status: 429 });
  }

  const requestId = crypto.randomUUID();
  const reservation = await reserveToolUsage(session.user.id, "wimi", requestId, 1);
  if (!reservation.allowed) {
    return NextResponse.json({
      error: "A cota disponível do WIMI foi consumida por outra solicitação.",
    }, { status: 429 });
  }

  let db;
  try {
    db = getDb();
    await db`
      INSERT INTO wimi_generations (user_id, request_id, prompt, model_id, status)
      VALUES (${session.user.id}, ${requestId}, ${body.data.prompt}, ${model}, 'started')
    `;
  } catch {
    try {
      await releaseUsage(session.user.id, requestId);
    } catch (releaseError) {
      console.error("WIMI usage reservation cleanup failed", releaseError);
    }
    console.error("WIMI generation could not be recorded before provider execution");
    return NextResponse.json({ error: "Não foi possível preparar o registro da geração." }, { status: 503 });
  }

  let storedAttachmentId: string | undefined;
  try {
    const upstream = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${apiToken}` },
        body: createWimiFormData(body.data.prompt),
        cache: "no-store",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(120_000)]),
      },
    );
    const result = await parseWimiProviderResponse(upstream);
    if (!result.ok) {
      await releaseUsage(session.user.id, requestId);
      await updateGeneration(session.user.id, requestId, "failed", result.status);
      await notifyGeneration(session.user.id, requestId, false);
      if (result.status === 429) {
        return NextResponse.json({
          error: "O serviço de geração está limitando novas solicitações. Aguarde antes de tentar novamente.",
          ...(result.retryAfterSeconds ? { retryAfterSeconds: result.retryAfterSeconds } : {}),
        }, {
          status: 429,
          headers: result.retryAfterSeconds ? { "Retry-After": String(result.retryAfterSeconds) } : undefined,
        });
      }
      if (result.status === 408) {
        return NextResponse.json(        { error: "A geração demorou mais que o esperado. Tente novamente." }, { status: 504 });
      }
      return NextResponse.json(
        { error: "Não foi possível gerar uma imagem válida. Tente novamente." },
        { status: result.status >= 500 ? 503 : 502 },
      );
    }

    const extension = result.contentType === "image/jpeg"
      ? "jpg"
      : result.contentType === "image/webp"
        ? "webp"
        : "png";
    const upload = await processUpload(validateUpload(
      `kyorah-wimi-${requestId}.${extension}`,
      result.contentType,
      result.bytes,
      MAX_WIMI_IMAGE_BYTES,
    ));
    storedAttachmentId = await persistAttachment({
      userId: session.user.id,
      sourceType: "wimi",
    }, upload);

    const charge = await settleUsage(session.user.id, requestId, 1);
    if (!charge.allowed) {
      await deleteOwnedAttachment(session.user.id, storedAttachmentId);
      storedAttachmentId = undefined;
      await updateGeneration(session.user.id, requestId, "failed", null);
      return NextResponse.json({
        error: "Não foi possível confirmar a contabilização da geração.",
      }, { status: 503 });
    }

    const historyStored = await updateGeneration(
      session.user.id,
      requestId,
      "completed",
      null,
      storedAttachmentId,
    );
    await notifyGeneration(session.user.id, requestId, true, historyStored);
    return NextResponse.json({
      imageUrl: `/api/attachments/content?attachmentId=${encodeURIComponent(storedAttachmentId)}`,
      requestId,
      modelId: model,
      historyStored,
    });
  } catch (error) {
    if (storedAttachmentId) {
      try {
        await deleteOwnedAttachment(session.user.id, storedAttachmentId);
      } catch (cleanupError) {
        console.error("WIMI stored image cleanup failed", {
          error: cleanupError instanceof Error ? cleanupError.message : "UNKNOWN_ERROR",
        });
      }
    }
    try {
      await releaseUsage(session.user.id, requestId);
    } catch (releaseError) {
      console.error("WIMI usage reservation cleanup failed", releaseError);
    }
    const wasCancelled = request.signal.aborted;
    const timedOut = error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    await updateGeneration(session.user.id, requestId, "failed", null);
    await notifyGeneration(session.user.id, requestId, false);
    if (wasCancelled) return new Response(null, { status: 499 });
    if (timedOut) {
      return NextResponse.json({ error: "A geração excedeu o tempo limite." }, { status: 504 });
    }
    console.error("Kyorah WIMI generation failed", {
      error: error instanceof Error ? error.name : "UNKNOWN_ERROR",
    });
    return NextResponse.json({ error: "Não foi possível concluir a geração." }, { status: 502 });
  }
}
