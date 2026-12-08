import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { resolveEntitledPlanId } from "../src/lib/subscription-entitlement.mjs";

const source = await readFile(new URL("../src/lib/entitlements.ts", import.meta.url), "utf8");
const compiled = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 });
const module = { exports: {} };
runInNewContext(compiled, { exports: module.exports, module });
const plans = module.exports.PLAN_ENTITLEMENTS;
const isModelAllowed = module.exports.isModelAllowed;

assert.match(source, /origin/);
assert.match(source, /ascend/);
assert.match(source, /elite/);
assert.match(source, /sommet/);
assert.match(source, /normalCredits: 300/);
assert.match(source, /normalCredits: 1200/);
assert.match(source, /normalCredits: 3000/);
assert.match(source, /normalCredits: 8000/);
assert.match(source, /"hakar-exodum": 1/);
assert.match(source, /"teko-origin": 1/);
assert.match(source, /"jykre-insight": 3/);
assert.match(source, /"ijehegui-horyzon": 12/);
assert.match(source, /maenaRequests: 0/);
assert.match(source, /wimiGenerations: 2/);
assert.match(source, /const CORE_MODEL_ACCESS = \["teko-origin", "jykre-insight"\]/);
assert.match(source, /const ASCEND_MODEL_ADDITIONS = \["maena-vision"\]/);
assert.match(source, /const ELITE_MODEL_ADDITIONS = \["ijehegui-horyzon"\]/);
assert.match(source, /const SOMMET_MODEL_ADDITIONS = \["hakar-exodum"\]/);
const expectedModels = {
  origin: ["teko-origin", "jykre-insight"],
  ascend: ["teko-origin", "jykre-insight", "maena-vision"],
  elite: ["teko-origin", "jykre-insight", "ijehegui-horyzon", "maena-vision"],
  sommet: ["teko-origin", "jykre-insight", "ijehegui-horyzon", "hakar-exodum", "maena-vision"],
};
for (const [planId, expected] of Object.entries(expectedModels)) {
  assert.deepEqual(Array.from(plans[planId].allowedModels), expected, `${planId} entitlement matrix`);
}

const allModelIds = ["teko-origin", "jykre-insight", "ijehegui-horyzon", "hakar-exodum", "maena-vision"];
for (const [planId, expected] of Object.entries(expectedModels)) {
  for (const modelId of allModelIds) {
    assert.equal(isModelAllowed(planId, modelId), expected.includes(modelId), `${planId} -> ${modelId}`);
  }
}
assert.equal(isModelAllowed("unknown-plan", "teko-origin"), true);
assert.equal(isModelAllowed("unknown-plan", "maena-vision"), false);
assert.equal(plans.origin.maenaRequests, 0);
assert.equal(plans.ascend.maenaRequests, 100);
assert.equal(plans.elite.maenaRequests, 300);
assert.equal(plans.sommet.maenaRequests, 800);
assert.match(source, /maenaRequests: 0/);
assert.match(source, /maenaRequests: 100/);
assert.match(source, /maenaRequests: 300/);
assert.match(source, /maenaRequests: 800/);
assert.match(source, /tools: \{ web_research: true, files: true, data_analysis: false, wimi: true, auvren: false \}/);
assert.match(source, /maenaRequests: 100/);
assert.match(source, /maenaRequests: 800/);
assert.match(source, /auvrenMinutes: 30/);
assert.match(source, /auvrenMinutes: 300/);

const plansPage = await readFile(new URL("../src/app/app/plans/page.tsx", import.meta.url), "utf8");
const fileTypes = await readFile(new URL("../src/lib/files/types.ts", import.meta.url), "utf8");
assert.match(plansPage, /limite do plano \{plan\.fileSizeMb\} MB; limite técnico atual: 1 MB por arquivo/);
assert.match(fileTypes, /MAX_FILE_BYTES = 1_000_000/);

const chatRoute = await readFile(new URL("../src/app/api/chat/route.ts", import.meta.url), "utf8");
const usageSource = await readFile(new URL("../src/lib/usage.ts", import.meta.url), "utf8");
const appLayout = await readFile(new URL("../src/app/app/layout.tsx", import.meta.url), "utf8");
const modelsApi = await readFile(new URL("../src/app/api/models/route.ts", import.meta.url), "utf8");
const appShell = await readFile(new URL("../src/components/app-shell.tsx", import.meta.url), "utf8");
const modelPage = await readFile(new URL("../src/app/app/models/page.tsx", import.meta.url), "utf8");
assert.match(chatRoute, /if \(!isModelAllowed\(plan\.id, modelId\)\)/);
assert.match(chatRoute, /Seu plano não inclui este modelo\.[\s\S]*?status: 403/);
assert.match(chatRoute, /modelId === "maena-vision"[\s\S]*?checkToolAllowance/);
assert.match(chatRoute, /reserveToolUsage[\s\S]*?reserveModelUsage/);
assert.match(usageSource, /isModelAllowed\(plan\.id, modelId\)/);
assert.match(appLayout, /isModelAllowed\(plan\.id, model\.id\)/);
assert.match(modelsApi, /isModelAllowed\(plan\.id, model\.id\)/);
assert.match(appShell, /model\.planAvailable && availability === "available"/);
assert.match(appShell, /candidate\.id === modelId && candidate\.available/);
assert.match(modelPage, /isModelAllowed\(plan\.id, model\.id\)/);
assert.ok(chatRoute.indexOf("if (!isModelAllowed(plan.id, modelId))") < chatRoute.indexOf("getModelSystemPrompt(modelId)"));
assert.ok(chatRoute.indexOf("if (!isModelAllowed(plan.id, modelId))") < chatRoute.indexOf("providerStarted = true;"));

const beforeRenewal = "2099-01-15T00:00:00.000Z";
const afterRenewal = "2099-02-01T00:00:00.000Z";
assert.equal(resolveEntitledPlanId("origin", "active", "2099-02-01T00:00:00.000Z", beforeRenewal), "origin");
assert.equal(resolveEntitledPlanId("ascend", "active", "2099-02-01T00:00:00.000Z", beforeRenewal), "ascend");
assert.equal(resolveEntitledPlanId("sommet", "trialing", "2099-02-01T00:00:00.000Z", beforeRenewal), "sommet");
assert.equal(resolveEntitledPlanId("elite", "past_due", "2099-02-01T00:00:00.000Z", beforeRenewal), "origin");
assert.equal(resolveEntitledPlanId("ascend", "canceled", "2099-02-01T00:00:00.000Z", beforeRenewal), "origin");
assert.equal(resolveEntitledPlanId("elite", "active", "2099-01-14T23:59:59.999Z", beforeRenewal), "origin");
assert.equal(resolveEntitledPlanId("elite", "active", "not-a-date", beforeRenewal), "origin");
assert.equal(resolveEntitledPlanId("elite", "active", "2099-02-01T00:00:00.000Z", afterRenewal), "origin");

console.log("PASS: planos, pesos e cotas centrais estão presentes.");
