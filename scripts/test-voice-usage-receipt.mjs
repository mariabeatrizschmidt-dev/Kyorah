import assert from "node:assert/strict";
import test from "node:test";
import {
  createVoiceUsageReceipt,
  verifyVoiceUsageReceipt,
} from "../src/lib/auvren/usage-receipt.mjs";

const userId = "e9fa8c17-8a01-4d63-80a1-f86455e86ea8";
const requestId = "54966e6a-4388-4d5e-a5a2-fd10c482f394";
const issuedAt = 1_800_000_000_000;
const secret = "test-only-signing-secret";

test("usage receipt is bound to the authenticated user and expires after one session window", () => {
  const receipt = createVoiceUsageReceipt(userId, requestId, issuedAt, secret);

  assert.deepEqual(
    verifyVoiceUsageReceipt(receipt, userId, secret, issuedAt + 1_000),
    { requestId, issuedAt, expiresAt: issuedAt + 21_600_000 },
  );
  assert.equal(verifyVoiceUsageReceipt(receipt, `${userId}-other`, secret, issuedAt + 1_000), null);
  assert.equal(verifyVoiceUsageReceipt(receipt, userId, secret, issuedAt + 21_600_001), null);
});

test("tampered and malformed usage receipts are rejected", () => {
  const receipt = createVoiceUsageReceipt(userId, requestId, issuedAt, secret);
  const [payload, signature] = receipt.split(".");

  assert.equal(verifyVoiceUsageReceipt(`${payload}.${signature.slice(1)}`, userId, secret, issuedAt), null);
  assert.equal(verifyVoiceUsageReceipt("not-a-receipt", userId, secret, issuedAt), null);
});
