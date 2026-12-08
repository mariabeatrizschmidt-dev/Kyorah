
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { PLAN_IDS, type PlanId } from "@/lib/entitlements";
import { ensureSubscription } from "@/lib/usage";

type RouteContext = {
  params: Promise<{ userId: string }>;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: RouteContext
) {
  try {
    const admin = await getAdminSession();

    if (!admin) {
      return NextResponse.json(
        { error: "Não autorizado." },
        { status: 401 }
      );
    }

    const { userId } = await context.params;

    if (!UUID_REGEX.test(userId)) {
      return NextResponse.json(
        { error: "ID de usuário inválido." },
        { status: 400 }
      );
    }

    const subscription = await ensureSubscription(userId);

    return NextResponse.json(
      {
        subscription: {
          planId: subscription.plan_id,
          status: subscription.status,
          periodStart: subscription.current_period_start,
          periodEnd: subscription.current_period_end,
        },
      },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("[ADMIN_SUBSCRIPTION_GET]", error);

    return NextResponse.json(
      { error: "Não foi possível carregar a assinatura." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: RouteContext
) {
  try {
    const admin = await getAdminSession();

    if (!admin) {
      return NextResponse.json(
        { error: "Não autorizado." },
        { status: 401 }
      );
    }

    const { userId } = await context.params;

    if (!UUID_REGEX.test(userId)) {
      return NextResponse.json(
        { error: "ID de usuário inválido." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const planId = body?.planId;

    if (
      typeof planId !== "string" ||
      !PLAN_IDS.includes(planId as PlanId)
    ) {
      return NextResponse.json(
        { error: "Plano inválido." },
        { status: 400 }
      );
    }

    await ensureSubscription(userId);

    const db = getDb();

    const [rows] = await db.transaction((tx) => [
      tx`
        WITH previous AS MATERIALIZED (
          SELECT
            id,
            user_id,
            plan_id,
            status,
            current_period_start,
            current_period_end
          FROM subscriptions
          WHERE user_id = ${userId}::uuid
          FOR UPDATE
        ),
        updated AS (
          UPDATE subscriptions AS s
          SET
            plan_id = ${planId},
            updated_at = NOW()
          FROM previous AS p
          WHERE s.id = p.id
          RETURNING
            s.id,
            s.user_id,
            s.plan_id,
            s.status,
            s.current_period_start,
            s.current_period_end,
            p.plan_id AS previous_plan_id,
            p.status AS previous_status
        ),
        history AS (
          INSERT INTO subscription_history (
            user_id,
            subscription_id,
            event_key,
            event_type,
            previous_plan_id,
            plan_id,
            previous_status,
            status,
            source,
            effective_at
          )
          SELECT
            user_id,
            id,
            ${`admin:${randomUUID()}`},
            'plan_changed',
            previous_plan_id,
            plan_id,
            previous_status,
            status,
            'admin',
            NOW()
          FROM updated
          WHERE previous_plan_id <> plan_id
          RETURNING id
        )
        SELECT
          plan_id,
          status,
          current_period_start,
          current_period_end
        FROM updated
      `,
    ]);

    const result = rows[0];

    if (!result) {
      return NextResponse.json(
        { error: "Assinatura não encontrada." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      subscription: {
        planId: result.plan_id,
        status: result.status,
        periodStart: result.current_period_start,
        periodEnd: result.current_period_end,
      },
    });
  } catch (error) {
    console.error("[ADMIN_SUBSCRIPTION_PATCH]", error);

    return NextResponse.json(
      { error: "Não foi possível atualizar o plano." },
      { status: 500 }
    );
  }
}
