import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { disposeVoiceResources } from "../src/lib/auvren/dispose-voice-resources.mjs";
import { getAuvrenReservedSeconds } from "../src/lib/auvren/usage-window.mjs";
import { transitionVoiceState } from "../src/lib/auvren/voice-state.mjs";

test("voice session only becomes live after a connection is established", () => {
  assert.equal(transitionVoiceState("idle", { type: "START" }), "connecting");
  assert.equal(transitionVoiceState("connecting", { type: "CONNECTED" }), "listening");
  assert.equal(transitionVoiceState("idle", { type: "CONNECTED" }), "idle");
});

test("unexpected disconnect moves an active session to reconnecting", () => {
  assert.equal(transitionVoiceState("listening", { type: "DISCONNECTED" }), "reconnecting");
  assert.equal(transitionVoiceState("reconnecting", { type: "CONNECTED" }), "listening");
  assert.equal(transitionVoiceState("speaking", { type: "DISCONNECTED" }), "reconnecting");
});

test("user speech interrupts playback and the next response returns to speaking", () => {
  assert.equal(transitionVoiceState("speaking", { type: "USER_SPEECH" }), "interrupted");
  assert.equal(transitionVoiceState("interrupted", { type: "PROCESSING" }), "processing");
  assert.equal(transitionVoiceState("processing", { type: "MODEL_AUDIO" }), "speaking");
});

test("ending a session resets every active voice state to idle", () => {
  for (const state of ["connecting", "listening", "processing", "speaking", "interrupted", "reconnecting", "error"]) {
    assert.equal(transitionVoiceState(state, { type: "STOP" }), "idle");
  }
});

test("Auvren mute toggles the actual microphone and end waits for resource disposal", () => {
  const source = readFileSync(new URL("../src/components/auvren/auvren-experience.tsx", import.meta.url), "utf8");
  assert.match(source, /for \(const track of graph\.stream\.getAudioTracks\(\)\) track\.enabled = !nextMuted/);
  assert.match(source, /if \(endingRef\.current\) return/);
  const ending = source.indexOf("const endSession =");
  const resourceCleanup = source.indexOf("await releaseResources()", ending);
  const idleTransition = source.indexOf('dispatch({ type: "STOP" })', ending);
  assert.ok(resourceCleanup > ending);
  assert.ok(idleTransition > resourceCleanup);
  assert.match(source, /disabled=\{ending\}/);
});

test("resource disposal closes the session, stops media and playback, and is idempotent", async () => {
  const calls = [];
  const source = {
    onended: () => undefined,
    stop: () => calls.push("playback-stop"),
    disconnect: () => calls.push("playback-disconnect"),
  };
  const graph = {
    worklet: { port: { onmessage: () => undefined }, disconnect: () => calls.push("worklet-disconnect") },
    stream: {
      getTracks: () => [{
        onended: () => undefined,
        removeEventListener: () => calls.push("track-listener-remove"),
        stop: () => calls.push("track-stop"),
      }],
    },
    playbackSources: new Set([source]),
    microphoneSource: { disconnect: () => calls.push("microphone-disconnect") },
    silentGain: { disconnect: () => calls.push("gain-disconnect") },
    speakerAnalyser: { disconnect: () => calls.push("analyser-disconnect") },
    context: { state: "running", close: async () => calls.push("context-close") },
    microphoneTrackEnded: () => undefined,
  };
  const resources = {
    session: { close: () => calls.push("session-close") },
    connectAbortController: { abort: () => calls.push("connect-abort") },
    audioGraph: graph,
    disposed: false,
  };

  await disposeVoiceResources(resources);
  await disposeVoiceResources(resources);

  assert.deepEqual(calls, [
    "connect-abort",
    "session-close",
    "track-listener-remove",
    "track-stop",
    "playback-stop",
    "playback-disconnect",
    "microphone-disconnect",
    "worklet-disconnect",
    "gain-disconnect",
    "analyser-disconnect",
    "context-close",
  ]);
  assert.equal(graph.playbackSources.size, 0);
  assert.equal(graph.worklet.port.onmessage, null);
});

test("microphone worklet converts real samples to 16 kHz little-endian PCM", () => {
  const messages = [];
  let Processor;
  class WorkletBase {
    constructor() {
      this.port = {
        postMessage: (message) => messages.push(message),
      };
    }
  }
  runInNewContext(
    readFileSync(new URL("../public/auvren-pcm-processor.js", import.meta.url), "utf8"),
    {
      AudioWorkletProcessor: WorkletBase,
      sampleRate: 48000,
      registerProcessor: (name, constructor) => {
        assert.equal(name, "auvren-pcm-processor");
        Processor = constructor;
      },
    },
  );

  const processor = new Processor();
  const frame = new Float32Array(128).fill(0.5);
  for (let index = 0; index < 8; index += 1) processor.process([[frame]]);

  assert.equal(messages.length, 1);
  assert.equal(messages[0].pcm.byteLength, 640);
  assert.equal(messages[0].level, 0.5);
  assert.equal(new DataView(messages[0].pcm).getInt16(0, true), 16383);
});

test("Auvren reconnect time uses the existing reservation instead of reduced available quota", () => {
  const issuedAt = 1_000_000;
  assert.equal(getAuvrenReservedSeconds(issuedAt, issuedAt, 10), 600);
  assert.equal(getAuvrenReservedSeconds(issuedAt, issuedAt + 5 * 60_000, 10), 300);
  assert.equal(getAuvrenReservedSeconds(issuedAt, issuedAt, 90), 1_800);
  assert.equal(getAuvrenReservedSeconds(issuedAt, issuedAt + 10 * 60_000, 10), 0);
  assert.equal(getAuvrenReservedSeconds(issuedAt + 1, issuedAt, 10), 0);
});
