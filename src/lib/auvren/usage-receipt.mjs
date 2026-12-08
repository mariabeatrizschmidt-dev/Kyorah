import { createHmac, timingSafeEqual } from "node:crypto";

const MAX_SESSION_MS = 6 * 60 * 60 * 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sign(userId, payload, secret) {
  return createHmac("sha256", secret)
    .update(`${userId}.${payload}`)
    .digest("base64url");
}

export function createVoiceUsageReceipt(userId, requestId, issuedAt, secret) {
  if (!userId || !secret || !UUID_PATTERN.test(requestId) || !Number.isSafeInteger(issuedAt)) {
    throw new Error("INVALID_VOICE_USAGE_RECEIPT_INPUT");
  }

  const payload = Buffer.from(JSON.stringify({
    requestId,
    issuedAt,
    expiresAt: issuedAt + MAX_SESSION_MS,
  })).toString("base64url");

  return `${payload}.${sign(userId, payload, secret)}`;
}

export function verifyVoiceUsageReceipt(receipt, userId, secret, now = Date.now(), graceMs = 0) {
  if (
    !receipt ||
    !userId ||
    !secret ||
    !Number.isSafeInteger(now) ||
    !Number.isSafeInteger(graceMs) ||
    graceMs < 0
  ) return null;
  const parts = receipt.split(".");
  if (parts.length !== 2) return null;

  const [payload, signature] = parts;
  const expected = sign(userId, payload, secret);
  const providedBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);
  if (
    providedBytes.length !== expectedBytes.length ||
    !timingSafeEqual(providedBytes, expectedBytes)
  ) {
    return null;
  }

  let claims;
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (
    !claims ||
    typeof claims !== "object" ||
    typeof claims.requestId !== "string" ||
    !UUID_PATTERN.test(claims.requestId) ||
    !Number.isSafeInteger(claims.issuedAt) ||
    !Number.isSafeInteger(claims.expiresAt) ||
    claims.expiresAt !== claims.issuedAt + MAX_SESSION_MS ||
    claims.issuedAt > now ||
    claims.expiresAt + graceMs < now
  ) {
    return null;
  }

  return {
    requestId: claims.requestId,
    issuedAt: claims.issuedAt,
    expiresAt: claims.expiresAt,
  };
}
