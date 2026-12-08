import { getRetryAfterSeconds } from "../ai/retry-after.mjs";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function toImageBytes(base64, contentType = "image/png") {
  if (!IMAGE_TYPES.has(contentType) || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
    return null;
  }
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;
  return { bytes, contentType };
}

function parseJsonImage(payload) {
  if (!payload || typeof payload !== "object" || !("result" in payload)) return null;
  const result = payload.result;
  if (!result || typeof result !== "object") return null;
  if ("imageUrl" in result && typeof result.imageUrl === "string" && result.imageUrl.startsWith("data:")) {
    const dataUrlMatch = result.imageUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s);
    if (dataUrlMatch) return toImageBytes(dataUrlMatch[2], dataUrlMatch[1]);
  }
  if (typeof result.image !== "string") return null;
  const dataUrlMatch = result.image.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s);
  if (dataUrlMatch) return toImageBytes(dataUrlMatch[2], dataUrlMatch[1]);
  const contentType = "content_type" in result && typeof result.content_type === "string"
    ? result.content_type
    : "image/png";
  return toImageBytes(result.image, contentType);
}

async function readBoundedBody(response) {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_IMAGE_BYTES) return null;
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_IMAGE_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

export function createWimiFormData(prompt) {
  const formData = new FormData();
  formData.set("prompt", prompt);
  return formData;
}

export async function parseWimiProviderResponse(response) {
  if (!response.ok) {
    const seconds = getRetryAfterSeconds(response.headers.get("retry-after"));
    return {
      ok: false,
      status: response.status,
      retryAfterSeconds: Number.isSafeInteger(seconds) && seconds > 0 ? Math.min(seconds, 86_400) : null,
    };
  }

  const contentType = (response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (IMAGE_TYPES.has(contentType)) {
    const bytes = await readBoundedBody(response);
    if (!bytes?.length) {
      return { ok: false, status: 502, retryAfterSeconds: null };
    }
    return {
      ok: true,
      bytes: new Uint8Array(bytes),
      contentType,
    };
  }

  if (contentType !== "application/json" && !contentType.endsWith("+json")) {
    return { ok: false, status: 502, retryAfterSeconds: null };
  }
  const bytes = await readBoundedBody(response);
  if (!bytes?.length) {
    return { ok: false, status: 502, retryAfterSeconds: null };
  }
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return { ok: false, status: 502, retryAfterSeconds: null };
  }
  const imageUrl = parseJsonImage(payload);
  return imageUrl
    ? { ok: true, bytes: imageUrl.bytes, contentType: imageUrl.contentType }
    : { ok: false, status: 502, retryAfterSeconds: null };
}
