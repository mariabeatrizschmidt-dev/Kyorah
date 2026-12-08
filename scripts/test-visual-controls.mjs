import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getNoticeTone } from "../src/lib/ui/notice-tone.mjs";

test("user-facing notices use tones matching their meaning", () => {
  assert.equal(getNoticeTone("Conteúdo copiado."), "success");
  assert.equal(getNoticeTone("O arquivo deve ter até 1 MB."), "warning");
  assert.equal(getNoticeTone("O modelo desta conversa não está disponível no seu plano atual."), "blocked");
  assert.equal(getNoticeTone("Não foi possível abrir esta conversa."), "error");
  assert.equal(getNoticeTone("Geração concluída."), "info");
});

test("Next development indicator is disabled only through the supported config", async () => {
  const config = await readFile(new URL("../next.config.mjs", import.meta.url), "utf8");
  assert.match(config, /devIndicators:\s*false/);
});

test("auth pages preserve the existing server action and render safe OAuth errors", async () => {
  const card = await readFile(new URL("../src/components/auth/auth-card.tsx", import.meta.url), "utf8");
  const action = await readFile(new URL("../src/app/actions/auth.ts", import.meta.url), "utf8");
  assert.match(card, /action=\{signInWithGoogle\}/);
  assert.match(card, /authErrors\[error\] \?\? authErrors\.Default/);
  assert.match(action, /signIn\("google", \{ redirectTo: "\/app" \}\)/);
});

test("model selector keeps the existing ordered catalogue and selection event", async () => {
  const selector = await readFile(new URL("../src/components/chat-composer.tsx", import.meta.url), "utf8");
  const models = await readFile(new URL("../src/lib/models.ts", import.meta.url), "utf8");
  assert.match(selector, /<Brand compact \/>/);
  assert.match(selector, /kyorah:model-changed/);
  const ids = ["teko-origin", "ijehegui-horyzon", "jykre-insight", "hakar-exodum", "maena-vision"];
  let lastIndex = -1;
  for (const id of ids) {
    const index = models.indexOf(`id: "${id}"`);
    assert.ok(index > lastIndex, `${id} must retain its position in the catalogue`);
    lastIndex = index;
  }
});
