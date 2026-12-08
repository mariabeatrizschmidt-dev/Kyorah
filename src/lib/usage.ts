import { getDb } from "@/lib/db";
import { getPlan, isModelAllowed, type PlanId } from "@/lib/entitlements";
import { resolveEntitledPlanId } from "@/lib/subscription-entitlement.mjs";
import { createUserNotification } from "@/lib/notifications";

export type UsageSummary = {
  planId: PlanId;
  periodStart: string;
  periodEnd: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  normal: { used: number; limit: number; remaining: number };
  models: Record<string, { used: number; limit: number; remaining: number }>;
  tools: Record<string, { used: number; limit: number; remaining: number }>;
};

export async function ensureSubscription(userId: string) {
  const db = getDb();
  await db`
    WITH previous AS MATERIALIZED (
      SELECT id, plan_id, status, current_period_start, current_period_end
      FROM subscriptions
      WHERE user_id = ${userId}
      FOR UPDATE
    ),
    stored AS (
      INSERT INTO subscriptions (
        user_id, plan_id, status, current_period_start, current_period_end
      )
      VALUES (
        ${userId}, 'origin', 'active',
        DATE_TRUNC('month', NOW()),
        DATE_TRUNC('month', NOW()) + INTERVAL '1 month'
      )
      ON CONFLICT (user_id) DO UPDATE SET
        status = CASE
          WHEN subscriptions.current_period_end <= NOW()
            AND subscriptions.plan_id <> 'origin'
            THEN 'expired'
          ELSE subscriptions.status
        END,
        current_period_start = CASE
          WHEN subscriptions.current_period_end <= NOW() THEN DATE_TRUNC('month', NOW())
          ELSE subscriptions.current_period_start
        END,
        current_period_end = CASE
          WHEN subscriptions.current_period_end <= NOW()
            THEN DATE_TRUNC('month', NOW()) + INTERVAL '1 month'
          ELSE subscriptions.current_period_end
        END,
        updated_at = NOW()
      RETURNING id, user_id, plan_id, status, current_period_start, current_period_end,
                cancel_at_period_end
    ),
    history AS (
      INSERT INTO subscription_history (
        user_id, subscription_id, event_key, event_type,
        previous_plan_id, plan_id, previous_status, status, source, effective_at
      )
      SELECT
        stored.user_id,
        stored.id,
        stored.id::text || ':' || stored.current_period_start::text,
        CASE
          WHEN previous.id IS NULL THEN 'created'
          WHEN previous.plan_id <> 'origin' THEN 'expired'
          ELSE 'renewed'
        END,
        previous.plan_id,
        stored.plan_id,
        previous.status,
        stored.status,
        'system',
        stored.current_period_start
      FROM stored
      LEFT JOIN previous ON previous.id = stored.id
      WHERE previous.id IS NULL OR previous.current_period_end <= NOW()
      ON CONFLICT (event_key) DO NOTHING
      RETURNING id
    )
    SELECT stored.id FROM stored
  `;

  const rows = await db`
    SELECT id, plan_id, status, current_period_start, current_period_end,
           cancel_at_period_end, NOW() AS server_now
    FROM subscriptions
    WHERE user_id = ${userId}
    LIMIT 1
  `;
  if (!rows[0]) throw new Error("SUBSCRIPTION_NOT_FOUND");
  const subscription = rows[0] as {
    id: string;
    plan_id: PlanId;
    status: string;
    current_period_start: string;
    current_period_end: string;
    cancel_at_period_end: boolean;
    server_now: string;
  };

  await db.transaction((transaction) => [
    transaction`SELECT pg_advisory_xact_lock(hashtext(${userId}))`,
    transaction`
    WITH expired AS (
      UPDATE usage_events
      SET reservation_status = 'released', success = FALSE, reservation_expires_at = NULL
      WHERE user_id = ${userId}
        AND reservation_status = 'reserved'
        AND reservation_expires_at <= NOW()
      RETURNING user_id, resource_type, resource_id, quantity, billing_period_start
    ),
    adjusted AS (
      UPDATE usage_balances AS balance
      SET quantity = GREATEST(0, balance.quantity - expired.quantity),
          updated_at = NOW()
      FROM expired
      WHERE balance.user_id = expired.user_id
        AND balance.billing_period_start = expired.billing_period_start
        AND (
          (balance.resource_type = expired.resource_type AND balance.resource_id = expired.resource_id)
          OR (
            expired.resource_type = 'model'
            AND balance.resource_type = 'normal'
            AND balance.resource_id = 'shared'
          )
        )
      RETURNING balance.id
    )
    SELECT COUNT(*) FROM adjusted
  `,
  ]);
  return subscription;
}

export async function getUsageSummary(userId: string): Promise<UsageSummary> {
  const subscription = await ensureSubscription(userId);
  const plan = getPlan(resolveEntitledPlanId(
    subscription.plan_id,
    subscription.status,
    subscription.current_period_end,
    subscription.server_now,
  ));
  const db = getDb();
  const balances = await db`
    SELECT resource_type, resource_id, quantity
    FROM usage_balances
    WHERE user_id = ${userId}
      AND billing_period_start = ${subscription.current_period_start}
  `;

  const values = new Map<string, number>();
  for (const row of balances) {
    values.set(`${row.resource_type}:${row.resource_id}`, Number(row.quantity));
  }
  const totalNormal = values.get("normal:shared") ?? 0;
  const modelIds = ["teko-origin", "hakar-exodum", "jykre-insight", "ijehegui-horyzon"];
  const models = Object.fromEntries(modelIds.map((modelId) => {
    const used = values.get(`model:${modelId}`) ?? 0;
    const limit = isModelAllowed(plan.id, modelId)
      ? plan.modelCeilings[modelId as keyof typeof plan.modelCeilings]
      : 0;
    return [modelId, { used, limit, remaining: Math.max(0, limit - used) }];
  }));
  const toolIds = [
    ["maena", "maenaRequests"], ["web_research", "webResearch"],
    ["files", "files"], ["data_analysis", "dataAnalyses"],
    ["wimi", "wimiGenerations"], ["auvren", "auvrenMinutes"],
  ] as const;
  const tools = Object.fromEntries(toolIds.map(([resourceId, planKey]) => {
    const used = values.get(`tool:${resourceId}`) ?? 0;
    const limit = plan[planKey] as number;
    return [resourceId, { used, limit, remaining: Math.max(0, limit - used) }];
  }));

  return {
    planId: plan.id,
    periodStart: subscription.current_period_start,
    periodEnd: subscription.current_period_end,
    status: subscription.status,
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    normal: {
      used: totalNormal,
      limit: plan.normalCredits,
      remaining: Math.max(0, plan.normalCredits - totalNormal),
    },
    models,
    tools,
  };
}

export async function getBillingHistory(userId: string) {
  const db = getDb();
  const [changes, payments] = await Promise.all([
    db`
      SELECT event_type AS "eventType",
             previous_plan_id AS "previousPlanId",
             plan_id AS "planId",
             previous_status AS "previousStatus",
             status,
             source,
             effective_at AS "effectiveAt"
      FROM subscription_history
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT 30
    `,
    db`
      SELECT provider, provider_payment_id AS "providerPaymentId",
             status, amount_minor AS "amountMinor", currency,
             paid_at AS "paidAt", created_at AS "createdAt"
      FROM payment_records
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT 30
    `,
  ]);
  return { changes, payments };
}

export async function checkNormalModel(userId: string, modelId: string) {
  if (!["teko-origin", "hakar-exodum", "jykre-insight", "ijehegui-horyzon"].includes(modelId)) {
    return { allowed: false, reason: "Selecione um modelo normal disponível." };
  }
  const summary = await getUsageSummary(userId);
  const plan = getPlan(summary.planId);
  const model = summary.models[modelId];
  if (!isModelAllowed(plan.id, modelId)) {
    return { allowed: false, reason: "Seu plano não inclui este modelo." };
  }
  if (summary.normal.remaining <= 0) {
    return { allowed: false, reason: "Você atingiu a cota mensal dos modelos normais.", renewalDate: summary.periodEnd };
  }
  if (model.remaining <= 0) {
    return { allowed: false, reason: `Você atingiu o limite mensal deste modelo.`, renewalDate: summary.periodEnd };
  }
  return { allowed: true, weight: plan.modelWeights[modelId as keyof typeof plan.modelWeights] };
}

export type UsageToolId = "maena" | "web_research" | "files" | "data_analysis" | "wimi" | "auvren";

type UsageReservationResult = {
  allowed: boolean;
  reservedQuantity: number;
};

function getToolLimit(
  plan: ReturnType<typeof getPlan>,
  toolId: UsageToolId,
) {
  const limits: Record<UsageToolId, number> = {
    maena: plan.maenaRequests,
    web_research: plan.tools.web_research ? plan.webResearch : 0,
    files: plan.tools.files ? plan.files : 0,
    data_analysis: plan.tools.data_analysis ? plan.dataAnalyses : 0,
    wimi: plan.tools.wimi ? plan.wimiGenerations : 0,
    auvren: plan.tools.auvren ? plan.auvrenMinutes : 0,
  };
  return limits[toolId];
}

function getEntitledPlan(subscription: Awaited<ReturnType<typeof ensureSubscription>>) {
  return getPlan(resolveEntitledPlanId(
    subscription.plan_id,
    subscription.status,
    subscription.current_period_end,
    subscription.server_now,
  ));
}

export async function checkToolAllowance(userId: string, toolId: UsageToolId) {
  const summary = await getUsageSummary(userId);
  const allowance = summary.tools[toolId];
  if (allowance && allowance.limit > 0 && allowance.remaining <= 0) {
    const toolName: Record<UsageToolId, string> = {
      maena: "Maena",
      web_research: "pesquisa na web",
      files: "arquivos",
      data_analysis: "análise de dados",
      wimi: "Wimi",
      auvren: "Auvren",
    };
    try {
      await createUserNotification({
        userId,
        eventKey: `usage-limit:${toolId}:${summary.periodStart}`,
        category: "credits_plans",
        title: "Limite mensal atingido",
        body: `A cota mensal de ${toolName[toolId]} foi utilizada. O limite será renovado no próximo período.`,
      });
    } catch (error) {
      console.error("Usage limit notification could not be recorded", {
        error: error instanceof Error ? error.message : "UNKNOWN_ERROR",
      });
    }
  }
  if (!allowance || allowance.remaining <= 0) {
    return { allowed: false, reason: "Você atingiu a cota mensal desta ferramenta.", renewalDate: summary.periodEnd };
  }
  return { allowed: true, remaining: allowance.remaining };
}

export async function getReservedToolUsage(
  userId: string,
  toolId: UsageToolId,
  requestId: string,
) {
  if (!requestId.trim()) throw new Error("INVALID_REQUEST_ID");
  const db = getDb();
  const rows = await db`
    SELECT quantity
    FROM usage_events
    WHERE user_id = ${userId}
      AND resource_type = 'tool'
      AND resource_id = ${toolId}
      AND request_id = ${requestId}
      AND reservation_status = 'reserved'
      AND reservation_expires_at > NOW()
    LIMIT 1
  `;
  const quantity = Number(rows[0]?.quantity);
  return Number.isFinite(quantity) && quantity > 0 ? quantity : null;
}

export async function reserveToolUsage(
  userId: string,
  toolId: UsageToolId,
  requestId: string,
  quantity: number,
) : Promise<UsageReservationResult> {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("INVALID_USAGE_QUANTITY");
  if (!requestId.trim()) throw new Error("INVALID_REQUEST_ID");

  const subscription = await ensureSubscription(userId);
  const plan = getEntitledPlan(subscription);
  const limit = getToolLimit(plan, toolId);
  if (quantity > limit) return { allowed: false, reservedQuantity: 0 };

  const db = getDb();
  const [, rows] = await db.transaction((transaction) => [
    transaction`SELECT pg_advisory_xact_lock(hashtext(${userId}))`,
    transaction`
    WITH existing AS MATERIALIZED (
      SELECT resource_type, resource_id, quantity, reservation_status
      FROM usage_events
      WHERE user_id = ${userId} AND request_id = ${requestId}
      LIMIT 1
    ),
    current_usage AS MATERIALIZED (
      SELECT COALESCE((
        SELECT quantity
        FROM usage_balances
        WHERE user_id = ${userId}
          AND resource_type = 'tool'
          AND resource_id = ${toolId}
          AND billing_period_start = ${subscription.current_period_start}
      ), 0)::NUMERIC AS quantity
    ),
    eligible AS MATERIALIZED (
      SELECT 1
      FROM current_usage
      WHERE current_usage.quantity + ${quantity} <= ${limit}
        AND NOT EXISTS (SELECT 1 FROM existing)
    ),
    reserved_event AS (
      INSERT INTO usage_events (
        user_id, subscription_id, resource_type, resource_id, request_id,
        quantity, weight, billing_period_start, billing_period_end, success,
        reservation_status, reservation_expires_at
      )
      SELECT
        ${userId}, ${subscription.id}, 'tool', ${toolId}, ${requestId},
        ${quantity}, 1, ${subscription.current_period_start},
        ${subscription.current_period_end}, FALSE, 'reserved',
        NOW() + INTERVAL '1 hour'
      FROM eligible
      ON CONFLICT (user_id, request_id) DO NOTHING
      RETURNING id, quantity
    ),
    credited AS (
      INSERT INTO usage_balances (
        user_id, subscription_id, resource_type, resource_id, quantity,
        billing_period_start, billing_period_end
      )
      SELECT
        ${userId}, ${subscription.id}, 'tool', ${toolId}, reserved_event.quantity,
        ${subscription.current_period_start}, ${subscription.current_period_end}
      FROM reserved_event
      ON CONFLICT (user_id, resource_type, resource_id, billing_period_start)
      DO UPDATE SET
        quantity = usage_balances.quantity + EXCLUDED.quantity,
        updated_at = NOW()
      WHERE usage_balances.quantity + ${quantity} <= ${limit}
      RETURNING id
    )
    SELECT
      (SELECT COUNT(*) FROM credited) AS credited_count,
      (SELECT quantity FROM existing
       WHERE resource_type = 'tool' AND resource_id = ${toolId}
         AND reservation_status = 'reserved') AS prior_quantity,
      (SELECT reservation_status FROM existing
       WHERE resource_type = 'tool' AND resource_id = ${toolId}) AS prior_status
  `,
  ]);
  const credited = Number(rows[0]?.credited_count ?? 0) > 0;
  const priorQuantity = Number(rows[0]?.prior_quantity ?? 0);
  return {
    allowed: credited || priorQuantity > 0,
    reservedQuantity: credited ? quantity : priorQuantity,
  };
}

export async function reserveModelUsage(
  userId: string,
  modelId: "teko-origin" | "hakar-exodum" | "jykre-insight" | "ijehegui-horyzon",
  requestId: string,
  quantity: number,
  weight: number,
): Promise<UsageReservationResult> {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("INVALID_USAGE_QUANTITY");
  if (!Number.isFinite(weight) || weight <= 0) throw new Error("INVALID_USAGE_WEIGHT");
  if (!requestId.trim()) throw new Error("INVALID_REQUEST_ID");

  const subscription = await ensureSubscription(userId);
  const plan = getEntitledPlan(subscription);
  const modelLimit = isModelAllowed(plan.id, modelId)
    ? plan.modelCeilings[modelId]
    : 0;
  if (modelLimit <= 0 || quantity > modelLimit) {
    return { allowed: false, reservedQuantity: 0 };
  }

  const db = getDb();
  const [, rows] = await db.transaction((transaction) => [
    transaction`SELECT pg_advisory_xact_lock(hashtext(${userId}))`,
    transaction`
    WITH existing AS MATERIALIZED (
      SELECT resource_type, resource_id, quantity, reservation_status
      FROM usage_events
      WHERE user_id = ${userId} AND request_id = ${requestId}
      LIMIT 1
    ),
    current_usage AS MATERIALIZED (
      SELECT
        COALESCE((
          SELECT quantity FROM usage_balances
          WHERE user_id = ${userId} AND resource_type = 'model'
            AND resource_id = ${modelId}
            AND billing_period_start = ${subscription.current_period_start}
        ), 0)::NUMERIC AS model_quantity,
        COALESCE((
          SELECT quantity FROM usage_balances
          WHERE user_id = ${userId} AND resource_type = 'normal'
            AND resource_id = 'shared'
            AND billing_period_start = ${subscription.current_period_start}
        ), 0)::NUMERIC AS shared_quantity
    ),
    eligible AS MATERIALIZED (
      SELECT 1
      FROM current_usage
      WHERE current_usage.model_quantity + ${quantity} <= ${modelLimit}
        AND current_usage.shared_quantity + ${quantity} <= ${plan.normalCredits}
        AND NOT EXISTS (SELECT 1 FROM existing)
    ),
    reserved_event AS (
      INSERT INTO usage_events (
        user_id, subscription_id, resource_type, resource_id, request_id,
        quantity, weight, billing_period_start, billing_period_end, success,
        reservation_status, reservation_expires_at
      )
      SELECT
        ${userId}, ${subscription.id}, 'model', ${modelId}, ${requestId},
        ${quantity}, ${weight}, ${subscription.current_period_start},
        ${subscription.current_period_end}, FALSE, 'reserved',
        NOW() + INTERVAL '1 hour'
      FROM eligible
      ON CONFLICT (user_id, request_id) DO NOTHING
      RETURNING id, quantity
    ),
    model_balance AS (
      INSERT INTO usage_balances (
        user_id, subscription_id, resource_type, resource_id, quantity,
        billing_period_start, billing_period_end
      )
      SELECT
        ${userId}, ${subscription.id}, 'model', ${modelId}, reserved_event.quantity,
        ${subscription.current_period_start}, ${subscription.current_period_end}
      FROM reserved_event
      ON CONFLICT (user_id, resource_type, resource_id, billing_period_start)
      DO UPDATE SET
        quantity = usage_balances.quantity + EXCLUDED.quantity,
        updated_at = NOW()
      WHERE usage_balances.quantity + ${quantity} <= ${modelLimit}
      RETURNING id
    ),
    shared_balance AS (
      INSERT INTO usage_balances (
        user_id, subscription_id, resource_type, resource_id, quantity,
        billing_period_start, billing_period_end
      )
      SELECT
        ${userId}, ${subscription.id}, 'normal', 'shared', reserved_event.quantity,
        ${subscription.current_period_start}, ${subscription.current_period_end}
      FROM reserved_event
      WHERE EXISTS (SELECT 1 FROM model_balance)
      ON CONFLICT (user_id, resource_type, resource_id, billing_period_start)
      DO UPDATE SET
        quantity = usage_balances.quantity + EXCLUDED.quantity,
        updated_at = NOW()
      WHERE usage_balances.quantity + ${quantity} <= ${plan.normalCredits}
      RETURNING id
    )
    SELECT
      (SELECT COUNT(*) FROM model_balance) AS model_credited,
      (SELECT COUNT(*) FROM shared_balance) AS shared_credited,
      (SELECT quantity FROM existing
       WHERE resource_type = 'model' AND resource_id = ${modelId}
         AND reservation_status = 'reserved') AS prior_quantity
  `,
  ]);
  const modelCredited = Number(rows[0]?.model_credited ?? 0) > 0;
  const sharedCredited = Number(rows[0]?.shared_credited ?? 0) > 0;
  const priorQuantity = Number(rows[0]?.prior_quantity ?? 0);
  return {
    allowed: (modelCredited && sharedCredited) || priorQuantity > 0,
    reservedQuantity: modelCredited && sharedCredited ? quantity : priorQuantity,
  };
}

export async function settleUsage(userId: string, requestId: string, quantity: number) {
  if (!Number.isFinite(quantity) || quantity < 0) throw new Error("INVALID_USAGE_QUANTITY");
  if (!requestId.trim()) throw new Error("INVALID_REQUEST_ID");

  const db = getDb();
  const [, rows] = await db.transaction((transaction) => [
    transaction`SELECT pg_advisory_xact_lock(hashtext(${userId}))`,
    transaction`
    WITH existing AS MATERIALIZED (
      SELECT resource_type, resource_id, quantity, billing_period_start, reservation_status
      FROM usage_events
      WHERE user_id = ${userId} AND request_id = ${requestId}
      LIMIT 1
    ),
    settled AS (
      UPDATE usage_events AS event
      SET quantity = ${quantity},
          success = TRUE,
          reservation_status = 'settled',
          reservation_expires_at = NULL
      FROM existing
      WHERE event.user_id = ${userId}
        AND event.request_id = ${requestId}
        AND event.reservation_status = 'reserved'
        AND ${quantity} <= existing.quantity
      RETURNING event.id
    ),
    adjusted AS (
      UPDATE usage_balances AS balance
      SET quantity = GREATEST(0, balance.quantity - (existing.quantity - ${quantity})),
          updated_at = NOW()
      FROM existing, settled
      WHERE existing.quantity > ${quantity}
        AND balance.user_id = ${userId}
        AND balance.billing_period_start = existing.billing_period_start
        AND (
          (balance.resource_type = existing.resource_type AND balance.resource_id = existing.resource_id)
          OR (
            existing.resource_type = 'model'
            AND balance.resource_type = 'normal'
            AND balance.resource_id = 'shared'
          )
        )
      RETURNING balance.id
    )
    SELECT
      EXISTS (SELECT 1 FROM settled)
        OR EXISTS (
          SELECT 1 FROM existing
          WHERE reservation_status = 'settled' AND quantity = ${quantity}
        ) AS allowed
  `,
  ]);
  return {
    allowed: Boolean(rows[0]?.allowed),
    chargedQuantity: quantity,
  };
}

export async function releaseUsage(userId: string, requestId: string) {
  if (!requestId.trim()) throw new Error("INVALID_REQUEST_ID");

  const db = getDb();
  const [, rows] = await db.transaction((transaction) => [
    transaction`SELECT pg_advisory_xact_lock(hashtext(${userId}))`,
    transaction`
    WITH existing AS MATERIALIZED (
      SELECT resource_type, resource_id, quantity, billing_period_start, reservation_status
      FROM usage_events
      WHERE user_id = ${userId} AND request_id = ${requestId}
      LIMIT 1
    ),
    released AS (
      UPDATE usage_events AS event
      SET success = FALSE,
          reservation_status = 'released',
          reservation_expires_at = NULL
      FROM existing
      WHERE event.user_id = ${userId}
        AND event.request_id = ${requestId}
        AND event.reservation_status = 'reserved'
      RETURNING event.id
    ),
    adjusted AS (
      UPDATE usage_balances AS balance
      SET quantity = GREATEST(0, balance.quantity - existing.quantity),
          updated_at = NOW()
      FROM existing, released
      WHERE balance.user_id = ${userId}
        AND balance.billing_period_start = existing.billing_period_start
        AND (
          (balance.resource_type = existing.resource_type AND balance.resource_id = existing.resource_id)
          OR (
            existing.resource_type = 'model'
            AND balance.resource_type = 'normal'
            AND balance.resource_id = 'shared'
          )
        )
      RETURNING balance.id
    )
    SELECT EXISTS (SELECT 1 FROM released)
      OR EXISTS (SELECT 1 FROM existing WHERE reservation_status = 'released') AS released
  `,
  ]);
  return Boolean(rows[0]?.released);
}

export async function chargeUsage(
  userId: string,
  resourceType: "model" | "tool",
  resourceId: string,
  requestId: string,
  quantity: number,
  weight = 1,
  success = true,
) {
  const reservation = resourceType === "tool"
    ? await reserveToolUsage(userId, resourceId as UsageToolId, requestId, quantity)
    : await reserveModelUsage(
        userId,
        resourceId as "teko-origin" | "hakar-exodum" | "jykre-insight" | "ijehegui-horyzon",
        requestId,
        quantity,
        weight,
      );
  if (!reservation.allowed) return { allowed: false, chargedQuantity: 0 };
  if (!success) {
    await releaseUsage(userId, requestId);
    return { allowed: true, chargedQuantity: 0 };
  }
  return settleUsage(userId, requestId, quantity);
}

export async function chargeToolUsage(
  userId: string,
  toolId: UsageToolId,
  requestId: string,
  quantity: number,
) {
  const reservation = await reserveToolUsage(userId, toolId, requestId, quantity);
  if (!reservation.allowed) return { allowed: false, chargedQuantity: 0 };
  return settleUsage(userId, requestId, quantity);
}
