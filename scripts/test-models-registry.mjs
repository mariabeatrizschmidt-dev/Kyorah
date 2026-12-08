import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getModelConfigurationStatus, resolveModelEndpoint, resolveProviderModel } from "../src/lib/ai/provider-config.mjs";
import { readModelIdentityFile } from "../src/lib/model-identity-loader.mjs";

const modelsSource = await readFile(new URL("../src/lib/models.ts", import.meta.url), "utf8");
const providerSource = await readFile(new URL("../src/lib/ai/provider-config.mjs", import.meta.url), "utf8");

const hierarchy = [
  "teko-origin",
  "ijehegui-horyzon",
  "jykre-insight",
  "hakar-exodum",
  "maena-vision",
];
let previousPosition = -1;
for (const modelId of hierarchy) {
  const position = modelsSource.indexOf(`id: "${modelId}"`);
  assert.ok(position > previousPosition, `${modelId} should follow the declared hierarchy order`);
  previousPosition = position;
}

for (const model of ["teko-origin", "jykre-insight", "ijehegui-horyzon", "hakar-exodum", "maena-vision"]) {
  assert.match(modelsSource, new RegExp(`id: "${model}"`));
}

assert.match(modelsSource, /name: "Teko"/);
assert.match(modelsSource, /version: "1\.2"/);
assert.match(modelsSource, /name: "Jykre"/);
assert.match(modelsSource, /name: "Ijehegui"/);
assert.match(modelsSource, /name: "HáKar"/);
assert.match(modelsSource, /name: "Maena"/);
assert.match(providerSource, /"teko-origin": "MODEL_TEKO"/);
assert.match(providerSource, /"jykre-insight": "MODEL_JYKRE"/);
assert.match(providerSource, /"ijehegui-horyzon": "MODEL_IJEHEGUI"/);
assert.match(providerSource, /"hakar-exodum": "MODEL_HAKAR"/);
assert.match(providerSource, /"maena-vision": "MODEL_MAENA"/);
for (const [model, envKey, identityFile] of [
  ["teko-origin", "MODEL_TEKO", "teko.origin.md"],
  ["jykre-insight", "MODEL_JYKRE", "jykre.insight.md"],
  ["ijehegui-horyzon", "MODEL_IJEHEGUI", "ijehegui.horyzon.md"],
  ["hakar-exodum", "MODEL_HAKAR", "hakar.exodum.md"],
  ["maena-vision", "MODEL_MAENA", "maena.syntax.md"],
]) {
  assert.match(modelsSource, new RegExp(`id: "${model}"[\\s\\S]*?identityFile: "models/${identityFile}"[\\s\\S]*?provider: "groq"[\\s\\S]*?technicalModelEnv: "${envKey}"`));
}
const modelConfigurations = [
  ["teko-origin", "MODEL_TEKO", "allam-2-7b", "KYORAH_TEKO_ENDPOINT"],
  ["ijehegui-horyzon", "MODEL_IJEHEGUI", "moonshotai/kimi-k2-instruct-0905", "KYORAH_IJEHEGUI_ENDPOINT"],
  ["jykre-insight", "MODEL_JYKRE", "llama-3.3-70b-versatile", "KYORAH_JYKRE_ENDPOINT"],
  ["hakar-exodum", "MODEL_HAKAR", "openai/gpt-oss-120b", "KYORAH_HAKAR_ENDPOINT"],
  ["maena-vision", "MODEL_MAENA", "qwen/qwen3.8-27b", "KYORAH_MAENA_ENDPOINT"],
];
const environment = {
  GROQ_API_KEY: "configured-test-key",
  ...Object.fromEntries(modelConfigurations.map(([, key, value]) => [key, value])),
  ...Object.fromEntries(modelConfigurations.map(([modelId, , , endpointKey]) => [
    endpointKey,
    `https://stub.example.test/${modelId}/chat/completions`,
  ])),
};
for (const [modelId, modelKey, providerModel, endpointKey] of modelConfigurations) {
  assert.equal(resolveProviderModel(modelId, environment), providerModel);
  assert.equal(
    resolveModelEndpoint(modelId, environment),
    environment[endpointKey],
  );
  assert.equal(getModelConfigurationStatus(modelId, environment), "available");
}

for (const identityFile of [
  "models/teko.origin.md",
  "models/jykre.insight.md",
  "models/ijehegui.horyzon.md",
  "models/hakar.exodum.md",
  "models/maena.syntax.md",
]) {
  const identity = await readModelIdentityFile(identityFile);
  assert.ok(identity.length > 100, `${identityFile} should contain the model identity`);
}

await assert.rejects(readModelIdentityFile("src/lib/models.ts"), /MODEL_IDENTITY_PATH_INVALID/);

const routeSource = await readFile(new URL("../src/app/api/chat/route.ts", import.meta.url), "utf8");
assert.match(routeSource, /await getModelSystemPrompt\(modelId\)/);
assert.match(routeSource, /isModelAllowed\(plan\.id, modelId\)/);
assert.match(modelsSource, /export function createModelCatalogItem/);
assert.doesNotMatch(modelsSource, /return \{\s*\.\.\.model/);

console.log("PASS: five server-loaded identities, Groq mapping, and backend plan gate are present.");
