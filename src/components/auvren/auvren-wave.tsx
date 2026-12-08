"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { VoiceState } from "@/lib/auvren/voice-state.mjs";

type AudioLevels = {
  microphone: number;
  speaker: number;
};

const vertexShaderSource = "attribute vec2 aPos; void main(){ gl_Position=vec4(aPos,0.0,1.0); }";

const waveShaderSource = `
precision highp float;
uniform vec2 iResolution;
uniform float iTime;
uniform float uAudioLevel;
uniform float uState;
const float PI = 3.14159265359;
const float AMPLITUDE = 0.32;
const float FREQ = 1.1;
const float ABER_FREQ = 1.0;
const float SPEED = 2.4;
const float WAVE_SCALE = 0.6;
const float ABERRATION = 2.6;
const float THICKNESS = 3.0;
const float INTENSITY = 2.0;
const float FALLOFF = 1.7;
const float EDGE_MASK = 0.4;
const float BAND_FILL = 30000.0;
const float BAND_THICK = 0.08;
const float SOFTNESS = 2.5;

vec3 spectral4(int index) {
  if (index == 0) return vec3(0.17, 0.78, 0.96);
  if (index == 1) return vec3(0.29, 0.48, 1.0);
  if (index == 2) return vec3(0.52, 0.34, 1.0);
  return vec3(0.77, 0.39, 0.91);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 resolution = iResolution.xy;
  float aspect = resolution.x / resolution.y;
  vec2 p = (fragCoord + 0.5) * 2.0 / resolution - 1.0;
  p.x *= aspect;
  float yScreen = p.y;
  p /= max(WAVE_SCALE, 0.1);

  float audio = clamp(uAudioLevel, 0.0, 1.0);
  float idlePulse = 0.018 + 0.018 * sin(iTime * 0.7) * sin(iTime * 0.31 + 1.0);
  float low = clamp(idlePulse + audio * 1.1, 0.0, 1.0);
  float mid = clamp(idlePulse * 0.7 + audio * 0.85, 0.0, 1.0);
  float high = clamp(idlePulse * 0.5 + audio * 0.65, 0.0, 1.0);
  float drift = mod(iTime, 20.0 * PI) * SPEED;

  float xN = p.x / max(aspect, 1.0);
  float env = cos(PI * 0.5 * min(abs(0.9 * xN), 1.0));
  env *= env;

  float amplitude = AMPLITUDE * (0.16 + audio * 2.0);
  float aberration = ABERRATION + mid * 0.8 + high * 0.5;
  float thickness = 0.01 * THICKNESS;
  float intensity = 0.01 * (INTENSITY + low * 1.5);
  float softness = 0.01 * max(0.0, SOFTNESS + mid * 0.4);
  float yMain = amplitude * env * sin(p.x * FREQ + drift);

  float bandFillThickness = max(BAND_THICK, 1e-4);
  float bandAmount = 1e-4 * BAND_FILL * intensity;
  vec3 numerator = vec3(0.0);
  vec3 denominator = vec3(0.0);
  for (int index = 0; index < 4; index++) {
    vec3 hue = spectral4(index);
    denominator += hue;
    float aberrationOffset = mix(-aberration, aberration, float(index) / 3.0);
    float yLine = amplitude * (1.0 + mid * 0.05 + high * 0.06) * env
      * sin(p.x * ABER_FREQ + drift + aberrationOffset);
    float distance = abs(p.y - yLine);
    float line = intensity / (sqrt(distance * distance + softness * softness) + thickness);
    float lowY = min(yMain, yLine);
    float highY = max(yMain, yLine);
    float bandDistance = max(0.0, max(p.y - highY, lowY - p.y));
    float band = bandAmount / (bandDistance + bandFillThickness);
    numerator += hue * (line + band);
  }

  vec3 color = numerator / denominator;
  float mainDistance = abs(p.y - yMain);
  color += 0.5 * intensity / (sqrt(mainDistance * mainDistance + softness * softness) + thickness);
  color = pow(max(color, 0.0), vec3(1.5));
  float edge = clamp((abs(yScreen) - 1.0) / (-max(EDGE_MASK, 1e-4)), 0.0, 1.0);
  edge = edge * edge * (3.0 - 2.0 * edge);
  float gaussian = exp(-pow(xN * FALLOFF, 2.0));
  color *= edge * gaussian;

  float processing = 1.0 - 0.42 * step(2.5, uState) * (1.0 - step(3.5, uState));
  color *= processing;
  fragColor = vec4(color, clamp(max(max(color.r, color.g), color.b), 0.0, 1.0));
}

void main() { mainImage(gl_FragColor, gl_FragCoord.xy); }`;

const fluidDotsShaderSource = `
precision highp float;
uniform vec2 iResolution;
uniform float iTime;
uniform float uAudioLevel;
uniform float uState;
const float TAU = 6.28318530718;
const int N = 6;
const float SMOOTH_K = 0.08;
const float FALLOFF_P = 1.35;
const float FADE_START = 0.02;
const float FADE_END = 0.56;
const float MERGE_PERIOD = 6.0;
const float T_MOVE = 1.25;
const float STAGGER = 0.33;
const float W = 4.6;
const float L = 3.2;
const float PIERCE = 0.12;
const float RECOIL = 0.035;
const float REC_LAG = 0.11;
const float GATHER_PERIOD = 12.0;
const float GATHER_START = 9.2;
const float GATHER_HOLD = 0.8;
const float GATHER_R = 0.008;
const float GATHER_DIM = 0.85;
const float GATHER_IN = 1.8;
const float GATHER_IN_L = 7.5;
const float BURST_W = 6.5;
const float BURST_L = 4.0;
const float CHARGE_T = 0.30;
const float CHARGE_SHRK = 0.18;
const float CHARGE_GLOW = 0.35;
const float FLASH_GAIN = 1.2;
const float FLASH_DECAY = 7.0;

float hash11(float value) { return fract(sin(value * 127.1 + 311.7) * 43758.5453); }
float settleWL(float tau, float w, float l) {
  if (tau <= 0.0) return 0.0;
  return 1.0 - exp(-l * tau) * cos(w * tau);
}
float settle(float tau) { return settleWL(tau, W, L); }
float settleCrit(float tau, float l) {
  if (tau <= 0.0) return 0.0;
  return 1.0 - exp(-l * tau) * (1.0 + l * tau);
}
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
vec3 kyorahHue(float hue) {
  vec3 blue = vec3(0.20, 0.67, 0.98);
  vec3 violet = vec3(0.61, 0.34, 0.98);
  vec3 cyan = vec3(0.25, 0.91, 0.91);
  return mix(mix(blue, violet, smoothstep(0.0, 0.55, hue)), cyan, smoothstep(0.66, 1.0, hue));
}
float dotRadius(float fi, float seed, float time) {
  return 0.036 + 0.010 * sin(time * 1.3 + seed * TAU)
    + 0.005 * sin(time * 2.4 + fi * 1.3) + uAudioLevel * 0.025;
}
float dotDistance(vec2 p, vec2 position, float radius, float time, float fi, float shapeDamp) {
  vec2 delta = p - position;
  float squash = 0.075 * (0.5 + 0.5 * sin(time * 0.9 + fi * 2.0)) * shapeDamp;
  float cosine = cos(time * 0.35 + fi);
  float sine = sin(time * 0.35 + fi);
  delta = mat2(cosine, -sine, sine, cosine) * delta;
  delta *= vec2(1.0 + squash, 1.0 - squash);
  return length(delta) - radius;
}
vec3 scene(vec2 p, float time) {
  float keyframe = floor(time / MERGE_PERIOD);
  float phase = fract(time / MERGE_PERIOD);
  float elapsed = phase * MERGE_PERIOD;
  float gatherTime = mod(time, GATHER_PERIOD);
  float gather = settleCrit((gatherTime - GATHER_START) * GATHER_IN, GATHER_IN_L)
    - settleWL(gatherTime - GATHER_START - GATHER_HOLD, BURST_W, BURST_L);
  float connecting = max(step(abs(uState - 1.0), 0.25), step(abs(uState - 6.0), 0.25));
  gather = max(clamp(gather, 0.0, 1.0), connecting);
  float gatherClamped = clamp(gather, 0.0, 1.0);
  float burstTime = gatherTime - (GATHER_START + GATHER_HOLD);
  float charge = smoothstep(-CHARGE_T, 0.0, min(burstTime, 0.0)) * gatherClamped;
  float flash = burstTime > 0.0 ? exp(-burstTime * FLASH_DECAY) : 0.0;
  float brightness = mix(1.0, GATHER_DIM, gatherClamped)
    * (1.0 + CHARGE_GLOW * charge + FLASH_GAIN * flash);
  vec3 total = vec3(1e5);
  vec3 colorAccumulation = vec3(0.0);
  float weightAccumulation = 1e-6;

  for (int index = 0; index < N; index++) {
    float fi = float(index);
    float seed = hash11(fi);
    float angle = fi / float(N) * TAU + time * (0.35 + uAudioLevel * 0.55);
    vec2 direction = vec2(cos(angle), sin(angle));
    float orbit = 0.17 + 0.010 * sin(time) + 0.007 * sin(time * 1.3 + seed * TAU)
      + uAudioLevel * 0.10;
    float pairId = mod(fi, 3.0);
    float moverLow = mod(keyframe + pairId, 2.0);
    float isMover = (fi < 2.5) ? step(moverLow, 0.5) : step(0.5, moverLow);
    float goStart = pairId * STAGGER;
    float returnStart = 3.0 * STAGGER + pairId * STAGGER;
    float moving = (settle(elapsed - goStart) - settle(elapsed - returnStart)) * isMover;
    float returning = (settle(elapsed - goStart - REC_LAG) - settle(elapsed - returnStart - REC_LAG)) * (1.0 - isMover);
    float selfRadius = dotRadius(fi, seed, time);
    selfRadius = mix(selfRadius, 0.036 + uAudioLevel * 0.01, gatherClamped);
    selfRadius *= 1.0 - CHARGE_SHRK * charge;
    float paired = mod(fi + 3.0, 6.0);
    float pairedRadius = dotRadius(paired, hash11(paired), time);
    float deep = -(orbit + RECOIL) - PIERCE * pairedRadius;
    float radial = mix(orbit, deep, moving) + RECOIL * returning;
    radial = mix(radial, GATHER_R, gather);
    vec2 position = radial * direction;
    float redDistance = dotDistance(p - vec2(0.004, 0.0) * direction, position, selfRadius, time, fi, 1.0 - gatherClamped);
    float greenDistance = dotDistance(p, position, selfRadius, time, fi, 1.0 - gatherClamped);
    float blueDistance = dotDistance(p + vec2(0.004, 0.0) * direction, position, selfRadius, time, fi, 1.0 - gatherClamped);
    total = vec3(
      smin(total.r, redDistance, SMOOTH_K),
      smin(total.g, greenDistance, SMOOTH_K),
      smin(total.b, blueDistance, SMOOTH_K)
    );
    float hue = fract(fi / float(N) + time * 0.06) * 0.667;
    vec3 dotColor = kyorahHue(hue);
    float weight = exp(-greenDistance * 0.5);
    colorAccumulation += weight * dotColor;
    weightAccumulation += weight;
  }

  vec3 distance = max(total, vec3(0.0)) + 1e-4;
  vec3 core = clamp(0.0025 / pow(distance, vec3(FALLOFF_P)), 0.0, 1.0);
  vec3 edge = 1.0 - smoothstep(vec3(FADE_START), vec3(FADE_END), distance);
  return core * edge * brightness * (colorAccumulation / weightAccumulation);
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 resolution = iResolution.xy;
  vec2 point = (2.0 * fragCoord - resolution) / min(resolution.x, resolution.y);
  float time = iTime * (0.16 + uAudioLevel * 1.4);
  point /= 1.0 + 0.03 * sin(time);
  vec3 color = scene(point, time);
  color *= 1.0 + 0.05 * sin(time + 1.0);
  color = pow(color, vec3(1.0 / 1.2));
  color = min(color, 1.0);
  fragColor = vec4(color, clamp(max(max(color.r, color.g), color.b), 0.0, 1.0));
}
void main() { mainImage(gl_FragColor, gl_FragCoord.xy); }`;

const stateValues: Record<VoiceState, number> = {
  idle: 0,
  connecting: 1,
  listening: 2,
  processing: 3,
  speaking: 4,
  interrupted: 5,
  reconnecting: 6,
  error: 7,
};

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("WebGL shader allocation failed");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || "WebGL shader compilation failed";
    gl.deleteShader(shader);
    if (source.includes("precision highp float;")) {
      return compileShader(gl, type, source.replace("precision highp float;", "precision mediump float;"));
    }
    throw new Error(message);
  }
  return shader;
}

export function AuvrenWave({
  stateRef,
  levelsRef,
}: {
  stateRef: MutableRefObject<VoiceState>;
  levelsRef: MutableRefObject<AudioLevels>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const variant = stateRef.current === "connecting" || stateRef.current === "reconnecting"
    ? "fluid-dots"
    : "wave";

  useEffect(() => {
    const canvasElement = canvasRef.current;
    if (!canvasElement) return;
    const canvas: HTMLCanvasElement = canvasElement;

    let gl: WebGLRenderingContext | null = null;
    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let frameId = 0;
    let timerId = 0;
    let visible = true;
    let pageVisible = !document.hidden;
    let reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let failed = false;
    let resizeObserver: ResizeObserver | null = null;
    let visibilityObserver: IntersectionObserver | null = null;

    const fail = () => {
      if (failed) return;
      failed = true;
      setWebglFailed(true);
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      fail();
      if (frameId) cancelAnimationFrame(frameId);
      if (timerId) window.clearTimeout(timerId);
      frameId = 0;
      timerId = 0;
    };
    canvas.addEventListener("webglcontextlost", onContextLost);

    try {
      gl = canvas.getContext("webgl", {
        alpha: true,
        antialias: false,
        powerPreference: "low-power",
      });
      if (!gl) {
        fail();
        return () => canvas.removeEventListener("webglcontextlost", onContextLost);
      }

      const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
      let fragment: WebGLShader | null = null;
      try {
        const shaderSource = variant === "fluid-dots" ? fluidDotsShaderSource : waveShaderSource;
        fragment = compileShader(gl, gl.FRAGMENT_SHADER, shaderSource);
        program = gl.createProgram();
        if (!program) throw new Error("WebGL program allocation failed");
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(program) || "WebGL program linking failed");
        }
      } finally {
        gl.deleteShader(vertex);
        if (fragment) gl.deleteShader(fragment);
      }

      buffer = gl.createBuffer();
      if (!buffer) throw new Error("WebGL buffer allocation failed");
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.useProgram(program);

      const position = gl.getAttribLocation(program, "aPos");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

      const resolution = gl.getUniformLocation(program, "iResolution");
      const time = gl.getUniformLocation(program, "iTime");
      const level = gl.getUniformLocation(program, "uAudioLevel");
      const state = gl.getUniformLocation(program, "uState");
      const start = performance.now();

      const resize = () => {
        if (!gl || !canvas) return;
        const ratio = Math.min(window.devicePixelRatio || 1, window.innerWidth < 700 ? 1 : 1.5);
        const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
        const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          gl.viewport(0, 0, width, height);
        }
      };

      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(canvas);
      resize();

      visibilityObserver = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible && pageVisible && !frameId && !timerId) schedule();
        if (!visible || !pageVisible) {
          if (frameId) cancelAnimationFrame(frameId);
          if (timerId) window.clearTimeout(timerId);
          frameId = 0;
          timerId = 0;
        }
      });
      visibilityObserver.observe(canvas);

      const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
      const onMotionChange = (event: MediaQueryListEvent) => {
        reducedMotion = event.matches;
      };
      motionPreference.addEventListener("change", onMotionChange);

      const onVisibilityChange = () => {
        pageVisible = !document.hidden;
        if (pageVisible && visible && !frameId && !timerId) schedule();
        if (!pageVisible) {
          if (frameId) cancelAnimationFrame(frameId);
          if (timerId) window.clearTimeout(timerId);
          frameId = 0;
          timerId = 0;
        }
      };
      document.addEventListener("visibilitychange", onVisibilityChange);

      function schedule() {
        if (!visible || !pageVisible || failed) return;
        if (reducedMotion) {
          timerId = window.setTimeout(() => {
            timerId = 0;
            frameId = requestAnimationFrame(draw);
          }, 100);
        } else {
          frameId = requestAnimationFrame(draw);
        }
      }

      function draw(now: number) {
        frameId = 0;
        if (!gl || !program || !visible || !pageVisible || failed) return;
        const currentState = stateRef.current;
        const audio = currentState === "speaking"
          ? levelsRef.current.speaker
          : currentState === "listening" || currentState === "processing" || currentState === "interrupted"
            ? levelsRef.current.microphone
            : currentState === "connecting" || currentState === "reconnecting"
              ? 0.025
              : 0.012;

        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(resolution, canvas.width, canvas.height);
        gl.uniform1f(time, reducedMotion ? 0 : (now - start) / 1000);
        gl.uniform1f(level, Math.min(audio * 3.2, 1));
        gl.uniform1f(state, stateValues[currentState]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (visible) schedule();
      }

      schedule();

      return () => {
        if (frameId) cancelAnimationFrame(frameId);
        if (timerId) window.clearTimeout(timerId);
        resizeObserver?.disconnect();
        visibilityObserver?.disconnect();
        motionPreference.removeEventListener("change", onMotionChange);
        document.removeEventListener("visibilitychange", onVisibilityChange);
        canvas.removeEventListener("webglcontextlost", onContextLost);
        if (gl && buffer) gl.deleteBuffer(buffer);
        if (gl && program) gl.deleteProgram(program);
      };
    } catch (error) {
      console.error("Auvren WebGL renderer initialization failed", error);
      fail();
      return () => {
        if (frameId) cancelAnimationFrame(frameId);
        if (timerId) window.clearTimeout(timerId);
        resizeObserver?.disconnect();
        visibilityObserver?.disconnect();
        canvas.removeEventListener("webglcontextlost", onContextLost);
        if (gl && buffer) gl.deleteBuffer(buffer);
        if (gl && program) gl.deleteProgram(program);
      };
    }
  }, [levelsRef, stateRef, variant]);

  return (
    <div className="auvren-visual relative mx-auto w-full max-w-[780px]" aria-hidden="true">
      <canvas ref={canvasRef} className={webglFailed ? "hidden" : "auvren-canvas"} />
      {webglFailed && (
        <div className="auvren-fallback">
          <div className="auvren-fallback-core" />
          <span className="auvren-fallback-ring auvren-fallback-ring-one" />
          <span className="auvren-fallback-ring auvren-fallback-ring-two" />
        </div>
      )}
    </div>
  );
}
