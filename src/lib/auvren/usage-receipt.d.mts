export type VoiceUsageReceiptClaims = {
  requestId: string;
  issuedAt: number;
  expiresAt: number;
};

export function createVoiceUsageReceipt(
  userId: string,
  requestId: string,
  issuedAt: number,
  secret: string,
): string;

export function verifyVoiceUsageReceipt(
  receipt: string,
  userId: string,
  secret: string,
  now?: number,
  graceMs?: number,
): VoiceUsageReceiptClaims | null;
