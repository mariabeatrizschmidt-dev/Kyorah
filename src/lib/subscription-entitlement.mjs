/**
 * @param {string} planId
 * @param {string} status
 * @param {string} periodEnd
 * @param {string} serverNow
 * @returns {string}
 */
export function resolveEntitledPlanId(planId, status, periodEnd, serverNow) {
  if (status !== "active" && status !== "trialing") return "origin";
  const endTime = Date.parse(periodEnd);
  const nowTime = Date.parse(serverNow);
  if (!Number.isFinite(endTime) || !Number.isFinite(nowTime) || endTime <= nowTime) {
    return "origin";
  }
  return planId;
}
