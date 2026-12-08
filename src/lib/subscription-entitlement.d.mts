import type { PlanId } from "./entitlements";

export function resolveEntitledPlanId(
  planId: PlanId,
  status: string,
  periodEnd: string,
  serverNow: string,
): PlanId;
