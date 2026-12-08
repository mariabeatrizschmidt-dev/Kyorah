const MAX_ACTIVE_SECONDS = 30 * 60;

export function getAuvrenReservedSeconds(issuedAt, now, reservedMinutes) {
  if (
    !Number.isSafeInteger(issuedAt) ||
    !Number.isSafeInteger(now) ||
    now < issuedAt ||
    !Number.isFinite(reservedMinutes) ||
    reservedMinutes <= 0
  ) {
    return 0;
  }

  const elapsedSeconds = Math.floor((now - issuedAt) / 1000);
  return Math.max(0, Math.min(MAX_ACTIVE_SECONDS, reservedMinutes * 60 - elapsedSeconds));
}
