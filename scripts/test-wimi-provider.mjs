import assert from "node:assert/strict";
import test from "node:test";
import { createWimiFormData, parseWimiProviderResponse } from "../src/lib/wimi/provider.mjs";

test("builds the multipart request without setting a content type manually", () => {
  const form = createWimiFormData("A calm landscape");
  assert.equal(form.get("prompt"), "A calm landscape");
  assert.equal(form.has("Content-Type"), false);
});

test("parses Cloudflare base64 image results and raw raster responses as bytes", async () => {
  const image = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const base64 = image.toString("base64");
  const jsonResponse = new Response(JSON.stringify({ result: { image: base64 } }), {
    headers: { "content-type": "application/json" },
  });
  const jsonResult = await parseWimiProviderResponse(jsonResponse);
  assert.equal(jsonResult.ok, true);
  assert.equal(jsonResult.contentType, "image/png");
  assert.deepEqual(Buffer.from(jsonResult.bytes), image);

  const imageResponse = new Response(image, {
    headers: { "content-type": "image/png" },
  });
  const imageResult = await parseWimiProviderResponse(imageResponse);
  assert.equal(imageResult.ok, true);
  assert.deepEqual(Buffer.from(imageResult.bytes), image);
});

test("rejects malformed image payloads and preserves provider rate limits", async () => {
  const invalid = await parseWimiProviderResponse(new Response(
    JSON.stringify({ result: { image: "not-base64!" } }),
    { headers: { "content-type": "application/json" } },
  ));
  assert.deepEqual(invalid, { ok: false, status: 502, retryAfterSeconds: null });
  const remoteOnly = await parseWimiProviderResponse(new Response(
    JSON.stringify({ result: { imageUrl: "https://images.example.test/generated.png" } }),
    { headers: { "content-type": "application/json" } },
  ));
  assert.deepEqual(remoteOnly, { ok: false, status: 502, retryAfterSeconds: null });

  const limited = await parseWimiProviderResponse(new Response("rate limited", {
    status: 429,
    headers: { "retry-after": "17" },
  }));
  assert.deepEqual(limited, { ok: false, status: 429, retryAfterSeconds: 17 });
});
