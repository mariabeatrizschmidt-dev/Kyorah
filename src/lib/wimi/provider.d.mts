export function createWimiFormData(prompt: string): FormData;

export function parseWimiProviderResponse(response: Response): Promise<
  | { ok: true; bytes: Uint8Array; contentType: "image/png" | "image/jpeg" | "image/webp" }
  | { ok: false; status: number; retryAfterSeconds: number | null }
>;
