"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@google/genai";
import { Mic, MicOff, Phone, PhoneOff, VolumeX } from "lucide-react";
import { AuvrenWave } from "@/components/auvren/auvren-wave";
import { AUVREN_LIVE_CONFIG, AUVREN_LIVE_MODEL } from "@/lib/auvren/live-config";
import { disposeVoiceResources } from "@/lib/auvren/dispose-voice-resources.mjs";
import { InlineNotice } from "@/components/ui/inline-notice";
import {
  transitionVoiceState,
  type VoiceEvent,
  type VoiceState,
} from "@/lib/auvren/voice-state.mjs";

type AudioLevels = {
  microphone: number;
  speaker: number;
};

type AudioGraph = {
  context: AudioContext;
  stream: MediaStream;
  microphoneSource: MediaStreamAudioSourceNode;
  worklet: AudioWorkletNode;
  silentGain: GainNode;
  speakerAnalyser: AnalyserNode;
  playbackSources: Set<AudioBufferSourceNode>;
  nextPlaybackAt: number;
  microphoneTrackEnded: () => void;
  disposed: boolean;
};

type AudioWorkletMessage = {
  pcm: ArrayBuffer;
  level: number;
};

type ConnectFunction = (runId: number, isReconnect: boolean) => Promise<void>;

class VoiceConnectError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
    this.name = "VoiceConnectError";
  }
}

const statusLabels: Record<VoiceState, string> = {
  idle: "Pronta para ouvir",
  connecting: "Preparando canal seguro",
  listening: "Ouvindo você",
  processing: "Organizando sua resposta",
  speaking: "Auvren está falando",
  interrupted: "Fala interrompida",
  reconnecting: "Restabelecendo conexão",
  error: "Conexão indisponível",
};

function errorMessage(error: unknown) {
  if (error instanceof VoiceConnectError) return error.message;
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "Permita o acesso ao microfone nas configurações do navegador e tente novamente.";
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return "Nenhum microfone foi encontrado neste dispositivo.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "O microfone está sendo usado por outro aplicativo ou não pôde ser iniciado.";
    }
  }
  if (error instanceof Error) {
    const safePrefixes = [
      "Este navegador",
      "A integração",
      "Autenticação necessária",
      "Não foi possível",
      "A resposta de autenticação",
      "A conexão segura",
      "A conexão com o canal ao vivo",
      "O canal ao vivo demorou",
    ];
    if (safePrefixes.some((prefix) => error.message.startsWith(prefix))) return error.message;
  }
  return "Não foi possível iniciar a experiência de voz.";
}

function pcmToBase64(pcm: ArrayBuffer) {
  const bytes = new Uint8Array(pcm);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  return btoa(binary);
}

export function AuvrenExperience() {
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [muted, setMuted] = useState(false);
  const [ending, setEnding] = useState(false);
  const [notice, setNotice] = useState("");
  const stateRef = useRef<VoiceState>("idle");
  const sessionRef = useRef<Session | null>(null);
  const audioGraphRef = useRef<AudioGraph | null>(null);
  const connectRef = useRef<ConnectFunction>(async () => undefined);
  const connectAbortRef = useRef<AbortController | null>(null);
  const resumptionHandleRef = useRef<string | null>(null);
  const levelsRef = useRef<AudioLevels>({ microphone: 0, speaker: 0 });
  const sessionRunRef = useRef(0);
  const connectionAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const quotaTimerRef = useRef<number | null>(null);
  const quotaDeadlineRef = useRef<number | null>(null);
  const reconnectingRef = useRef(false);
  const reconnectCountRef = useRef(0);
  const startLockRef = useRef(false);
  const endingRef = useRef(false);
  const mutedRef = useRef(false);
  const inputSpeechRef = useRef(false);
  const blockedOutputRef = useRef(false);
  const turnCompleteRef = useRef(false);
  const silenceTimerRef = useRef<number | null>(null);
  const sessionStartedAtRef = useRef<number | null>(null);
  const usageReceiptRef = useRef<string | null>(null);

  const dispatch = useCallback((event: VoiceEvent) => {
    setVoiceState((current) => {
      const next = transitionVoiceState(current, event);
      stateRef.current = next;
      return next;
    });
  }, []);

  const stopPlayback = useCallback(() => {
    const graph = audioGraphRef.current;
    if (!graph) return;
    for (const source of graph.playbackSources) {
      source.onended = null;
      try {
        source.stop();
        source.disconnect();
      } catch (error) {
        console.error("Auvren playback node cleanup failed", error);
      }
    }
    graph.playbackSources.clear();
    graph.nextPlaybackAt = graph.context.currentTime;
    levelsRef.current.speaker = 0;
  }, []);

  const releaseResources = useCallback(async () => {
    const resources = {
      session: sessionRef.current,
      audioGraph: audioGraphRef.current,
      connectAbortController: connectAbortRef.current,
      disposed: false,
    };
    sessionRef.current = null;
    audioGraphRef.current = null;
    connectAbortRef.current = null;
    levelsRef.current = { microphone: 0, speaker: 0 };
    await disposeVoiceResources(resources);
  }, []);

  const endSession = useCallback(async (nextState: "idle" | "error", message = "") => {
    if (endingRef.current) return;
    endingRef.current = true;
    setEnding(true);
    const startedAt = sessionStartedAtRef.current;
    const usageReceipt = usageReceiptRef.current;
    let terminalState = nextState;
    let terminalMessage = message;
    sessionStartedAtRef.current = null;
    usageReceiptRef.current = null;
    quotaDeadlineRef.current = null;
    sessionRunRef.current += 1;
    connectionAttemptRef.current += 1;
    reconnectingRef.current = false;
    blockedOutputRef.current = false;
    inputSpeechRef.current = false;
    turnCompleteRef.current = false;
    resumptionHandleRef.current = null;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (quotaTimerRef.current !== null) {
      window.clearTimeout(quotaTimerRef.current);
      quotaTimerRef.current = null;
    }
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }

    setNotice(message);
    try {
      await releaseResources();
    } catch (error) {
      console.error("Auvren audio resource cleanup failed", error);
      terminalState = "error";
      terminalMessage = message || "Não foi possível liberar todos os recursos de áudio.";
      setNotice(terminalMessage);
    }

    setMuted(false);
    mutedRef.current = false;
    if (terminalState === "idle") dispatch({ type: "STOP" });
    else dispatch({ type: "ERROR" });

    try {
      if (startedAt && usageReceipt) {
        try {
          const response = await fetch("/api/auvren/usage", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ usageReceipt }),
            signal: AbortSignal.timeout(10_000),
          });
          if (!response.ok) {
            const payload: unknown = await response.json().catch(() => null);
            const usageError = payload && typeof payload === "object" &&
              "error" in payload && typeof payload.error === "string"
              ? payload.error
              : "Não foi possível registrar o uso de voz.";
            console.error("Auvren usage endpoint returned an error", { status: response.status });
            if (!terminalMessage) setNotice(usageError);
          }
        } catch {
          console.error("Auvren usage request failed");
          if (!terminalMessage) setNotice("Não foi possível confirmar o registro do uso de voz.");
        }
      }
    } finally {
      startLockRef.current = false;
      endingRef.current = false;
      setEnding(false);
    }
  }, [dispatch, releaseResources]);

  const reconnect = useCallback(async (runId: number) => {
    if (runId !== sessionRunRef.current || reconnectingRef.current) return;
    reconnectingRef.current = true;
    reconnectCountRef.current += 1;
    if (reconnectCountRef.current > 3) {
      reconnectingRef.current = false;
      await endSession("error", "A conexão foi perdida. Verifique sua rede e inicie uma nova sessão.");
      return;
    }

    const previousSession = sessionRef.current;
    sessionRef.current = null;
    connectAbortRef.current?.abort();
    connectAbortRef.current = null;
    if (previousSession) {
      try {
        previousSession.close();
      } catch (error) {
        console.error("Auvren could not close the interrupted connection", error);
      }
    }
    dispatch({ type: "DISCONNECTED" });
    stopPlayback();
    const delay = [700, 1600, 3200][reconnectCountRef.current - 1];
    reconnectTimerRef.current = window.setTimeout(() => {
      reconnectTimerRef.current = null;
      void connectRef.current(runId, true).catch(async (error: unknown) => {
        reconnectingRef.current = false;
        if (error instanceof VoiceConnectError && !error.retryable) {
          await endSession("error", error.message);
          return;
        }
        await reconnect(runId);
      });
    }, delay);
  }, [dispatch, endSession, stopPlayback]);

  const connect = useCallback(async (runId: number, isReconnect: boolean) => {
    if (runId !== sessionRunRef.current) return;
    const attempt = ++connectionAttemptRef.current;
    if (isReconnect) dispatch({ type: "DISCONNECTED" });

    const { GoogleGenAI } = await import("@google/genai");
    if (runId !== sessionRunRef.current || attempt !== connectionAttemptRef.current) return;
    const response = await fetch("/api/auvren/token", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(usageReceiptRef.current
        ? { usageReceipt: usageReceiptRef.current }
        : {}),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (runId !== sessionRunRef.current || attempt !== connectionAttemptRef.current) return;
    if (!response.ok) {
      const message = typeof payload === "object" && payload !== null &&
        "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "Não foi possível autenticar a sessão de voz.";
      throw new VoiceConnectError(message, ![400, 401, 403, 429].includes(response.status));
    }
    if (typeof payload !== "object" || payload === null ||
      !("token" in payload) || typeof payload.token !== "string" ||
      !("usageReceipt" in payload) || typeof payload.usageReceipt !== "string" ||
      !("maxActiveSeconds" in payload) || typeof payload.maxActiveSeconds !== "number" ||
      !Number.isSafeInteger(payload.maxActiveSeconds) || payload.maxActiveSeconds < 1) {
      throw new VoiceConnectError("A resposta de autenticação da sessão de voz é inválida.", false);
    }
    if (usageReceiptRef.current && payload.usageReceipt !== usageReceiptRef.current) {
      throw new VoiceConnectError("O identificador seguro da sessão de voz foi alterado.", false);
    }
    usageReceiptRef.current = payload.usageReceipt;
    quotaDeadlineRef.current ??= Date.now() + payload.maxActiveSeconds * 1000;
    if (runId !== sessionRunRef.current || attempt !== connectionAttemptRef.current) return;

    let setupComplete = false;
    let rejectSetup: (reason: Error) => void = () => undefined;
    let resolveSetup: () => void = () => undefined;
    const setup = new Promise<void>((resolve, reject) => {
      resolveSetup = resolve;
      rejectSetup = reject;
    });
    const client = new GoogleGenAI({
      apiKey: payload.token,
      httpOptions: { apiVersion: "v1beta" },
    });
    const abortController = new AbortController();
    connectAbortRef.current = abortController;
    const connectionConfig = {
      ...AUVREN_LIVE_CONFIG,
      sessionResumption: resumptionHandleRef.current
        ? { handle: resumptionHandleRef.current }
        : {},
      abortSignal: abortController.signal,
    };
    const session = await client.live.connect({
      model: AUVREN_LIVE_MODEL,
      config: connectionConfig,
      callbacks: {
        onmessage: (message) => {
          if (runId !== sessionRunRef.current || attempt !== connectionAttemptRef.current) return;
          if (message.sessionResumptionUpdate) {
            const update = message.sessionResumptionUpdate;
            resumptionHandleRef.current = update.resumable && update.newHandle
              ? update.newHandle
              : null;
          }
          if (message.setupComplete) {
            setupComplete = true;
            if (!sessionStartedAtRef.current) {
              sessionStartedAtRef.current = Date.now();
              const remainingQuotaMs = (quotaDeadlineRef.current ?? Date.now()) - Date.now();
              quotaTimerRef.current = window.setTimeout(() => {
                quotaTimerRef.current = null;
                void endSession("idle", "A cota mensal de voz foi atingida.");
              }, Math.max(0, remainingQuotaMs));
            }
            resolveSetup();
            dispatch({ type: "CONNECTED" });
            reconnectingRef.current = false;
            reconnectCountRef.current = 0;
            setNotice("");
          }

          const serverContent = message.serverContent;
          if (!serverContent) return;
          if (serverContent.interrupted) {
            blockedOutputRef.current = true;
            turnCompleteRef.current = false;
            stopPlayback();
            dispatch({ type: "INTERRUPTED" });
            if (!inputSpeechRef.current) {
              silenceTimerRef.current = window.setTimeout(() => {
                silenceTimerRef.current = null;
                if (stateRef.current === "interrupted") dispatch({ type: "LISTENING" });
              }, 700);
            }
          }

          const parts = serverContent.modelTurn?.parts ?? [];
          for (const part of parts) {
            const inlineData = part.inlineData;
            if (!inlineData?.data || !inlineData.mimeType?.startsWith("audio/pcm")) continue;
            if (blockedOutputRef.current) continue;

            const graph = audioGraphRef.current;
            if (!graph || graph.context.state === "closed") continue;
            const bytes = Uint8Array.from(atob(inlineData.data), (character) => character.charCodeAt(0));
            const sampleCount = Math.floor(bytes.byteLength / 2);
            if (!sampleCount) continue;
            const pcm = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
            const rate = Number(inlineData.mimeType.match(/rate=(\d+)/i)?.[1]) || 24000;
            const buffer = graph.context.createBuffer(1, sampleCount, rate);
            const channel = buffer.getChannelData(0);
            for (let index = 0; index < sampleCount; index += 1) {
              channel[index] = pcm.getInt16(index * 2, true) / 32768;
            }

            dispatch({ type: "MODEL_AUDIO" });
            turnCompleteRef.current = false;
            const source = graph.context.createBufferSource();
            source.buffer = buffer;
            source.connect(graph.speakerAnalyser);
            const startAt = Math.max(graph.context.currentTime + 0.025, graph.nextPlaybackAt);
            graph.nextPlaybackAt = startAt + buffer.duration;
            graph.playbackSources.add(source);
            source.onended = () => {
              graph.playbackSources.delete(source);
              source.disconnect();
              if (turnCompleteRef.current && graph.playbackSources.size === 0) {
                dispatch({ type: "LISTENING" });
              }
            };
            source.start(startAt);
          }

          if (serverContent.turnComplete) {
            blockedOutputRef.current = false;
            turnCompleteRef.current = true;
            if (audioGraphRef.current?.playbackSources.size === 0) {
              dispatch({ type: "LISTENING" });
            }
          }
        },
        onerror: () => {
          if (!setupComplete) {
            rejectSetup(new Error("A conexão segura com o canal ao vivo não foi concluída."));
            return;
          }
          void reconnect(runId);
        },
        onclose: () => {
          if (!setupComplete && runId === sessionRunRef.current && attempt === connectionAttemptRef.current) {
            rejectSetup(new Error("A conexão ao vivo foi encerrada durante a inicialização."));
            return;
          }
          if (runId === sessionRunRef.current && attempt === connectionAttemptRef.current) {
            void reconnect(runId);
          }
        },
      },
    });

    if (runId !== sessionRunRef.current || attempt !== connectionAttemptRef.current) {
      session.close();
      return;
    }
    sessionRef.current = session;
    const timeout = window.setTimeout(() => {
      rejectSetup(new Error("O canal ao vivo demorou para preparar a sessão."));
    }, 15_000);
    try {
      await setup;
    } catch (error) {
      connectionAttemptRef.current += 1;
      abortController.abort();
      session.close();
      throw error;
    } finally {
      if (connectAbortRef.current === abortController) connectAbortRef.current = null;
      window.clearTimeout(timeout);
    }
  }, [dispatch, endSession, reconnect, stopPlayback]);
  connectRef.current = connect;

  const startAudio = useCallback(async (runId: number) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Este navegador não oferece acesso ao microfone. Use uma conexão segura e um navegador atualizado.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (runId !== sessionRunRef.current) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    const context = new AudioContext();
    try {
      await context.audioWorklet.addModule("/auvren-pcm-processor.js");
      await context.resume();
      const microphoneSource = context.createMediaStreamSource(stream);
      const worklet = new AudioWorkletNode(context, "auvren-pcm-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
      });
      const silentGain = context.createGain();
      silentGain.gain.value = 0;
      const speakerAnalyser = context.createAnalyser();
      speakerAnalyser.fftSize = 1024;
      microphoneSource.connect(worklet);
      worklet.connect(silentGain);
      silentGain.connect(context.destination);
      speakerAnalyser.connect(context.destination);

      const graph: AudioGraph = {
        context,
        stream,
        microphoneSource,
        worklet,
        silentGain,
        speakerAnalyser,
        playbackSources: new Set(),
        nextPlaybackAt: 0,
        microphoneTrackEnded: () => {
          if (runId === sessionRunRef.current) {
            void endSession("error", "A conexão com o microfone foi encerrada. Inicie uma nova sessão.");
          }
        },
        disposed: false,
      };
      audioGraphRef.current = graph;
      for (const track of stream.getAudioTracks()) {
        track.addEventListener("ended", graph.microphoneTrackEnded);
      }
      worklet.port.onmessage = (event: MessageEvent<AudioWorkletMessage>) => {
        if (runId !== sessionRunRef.current || !audioGraphRef.current || mutedRef.current) return;
        const { pcm, level } = event.data;
        levelsRef.current.microphone = level;

        const isSpeech = level > 0.035;
        if (isSpeech) {
          if (silenceTimerRef.current !== null) {
            window.clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = null;
          }
          if (!inputSpeechRef.current) {
            inputSpeechRef.current = true;
            if (stateRef.current === "speaking") {
              blockedOutputRef.current = true;
              turnCompleteRef.current = false;
              stopPlayback();
              dispatch({ type: "INTERRUPTED" });
            } else if (stateRef.current === "listening") {
              dispatch({ type: "USER_SPEECH" });
            }
          }
        } else if (inputSpeechRef.current) {
          inputSpeechRef.current = false;
          silenceTimerRef.current = window.setTimeout(() => {
            silenceTimerRef.current = null;
            if (stateRef.current === "interrupted") dispatch({ type: "PROCESSING" });
          }, 550);
        }

        const session = sessionRef.current;
        if (session) {
          try {
            session.sendRealtimeInput({
              audio: {
                data: pcmToBase64(pcm),
                mimeType: "audio/pcm;rate=16000",
              },
            });
          } catch (error) {
            console.error("Auvren could not send microphone audio", error);
            void reconnect(runId);
          }
        }
      };

      return graph;
    } catch (error) {
      for (const track of stream.getTracks()) track.stop();
      if (context.state !== "closed") await context.close();
      throw error;
    }
  }, [dispatch, endSession, reconnect, stopPlayback]);

  const begin = useCallback(async () => {
    if (endingRef.current || startLockRef.current || voiceState === "connecting" || voiceState === "reconnecting") return;
    startLockRef.current = true;
    mutedRef.current = false;
    resumptionHandleRef.current = null;
    usageReceiptRef.current = null;
    setMuted(false);
    setNotice("");
    dispatch({ type: "START" });
    const runId = ++sessionRunRef.current;

    try {
      await startAudio(runId);
      if (runId !== sessionRunRef.current) return;
      await connect(runId, false);
    } catch (error) {
      if (runId !== sessionRunRef.current) return;
      await endSession("error", errorMessage(error));
    }
  }, [connect, dispatch, endSession, startAudio, voiceState]);

  const interrupt = useCallback(() => {
    const session = sessionRef.current;
    if (!session || stateRef.current !== "speaking") return;
    blockedOutputRef.current = true;
    turnCompleteRef.current = false;
    stopPlayback();
    dispatch({ type: "INTERRUPTED" });
    try {
      session.sendClientContent({ turnComplete: false });
      silenceTimerRef.current = window.setTimeout(() => {
        silenceTimerRef.current = null;
        if (stateRef.current === "interrupted" && !inputSpeechRef.current) {
          dispatch({ type: "LISTENING" });
        }
      }, 700);
    } catch (error) {
      console.error("Auvren could not send the interruption signal", error);
      void reconnect(sessionRunRef.current);
    }
  }, [dispatch, reconnect, stopPlayback]);

  const toggleMicrophone = useCallback(() => {
    if (endingRef.current) return;
    const graph = audioGraphRef.current;
    const session = sessionRef.current;
    if (!graph || !session) return;

    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    for (const track of graph.stream.getAudioTracks()) track.enabled = !nextMuted;
    if (nextMuted) {
      levelsRef.current.microphone = 0;
      try {
        session.sendRealtimeInput({ audioStreamEnd: true });
      } catch (error) {
        console.error("Auvren could not pause microphone input", error);
        void reconnect(sessionRunRef.current);
      }
    }
  }, [reconnect]);

  const stop = useCallback(() => {
    void endSession("idle");
  }, [endSession]);

  useEffect(() => {
    const graph = audioGraphRef.current;
    if (!graph) return;
    let frame = 0;
    const data = new Float32Array(graph.speakerAnalyser.fftSize);
    const sample = () => {
      if (graph.context.state === "closed") return;
      graph.speakerAnalyser.getFloatTimeDomainData(data);
      let energy = 0;
      for (const value of data) energy += value * value;
      levelsRef.current.speaker = Math.sqrt(energy / data.length);
      frame = requestAnimationFrame(sample);
    };
    frame = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(frame);
  }, [voiceState]);

  useEffect(() => () => {
    const startedAt = sessionStartedAtRef.current;
    const usageReceipt = usageReceiptRef.current;
    if (startedAt && usageReceipt) {
      void fetch("/api/auvren/usage", {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usageReceipt }),
      }).then((response) => {
        if (!response.ok) {
          console.error("Auvren usage endpoint returned an error during navigation", {
            status: response.status,
          });
        }
      }).catch(() => {
        console.error("Auvren usage could not be recorded during navigation");
      });
    }
    sessionRunRef.current += 1;
    if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
    if (quotaTimerRef.current !== null) window.clearTimeout(quotaTimerRef.current);
    if (silenceTimerRef.current !== null) window.clearTimeout(silenceTimerRef.current);
    void releaseResources().catch((error: unknown) => {
      console.error("Auvren resources could not be released after navigation", error);
    });
  }, [releaseResources]);

  const active = voiceState !== "idle" && voiceState !== "error";
  const connecting = voiceState === "connecting" || voiceState === "reconnecting";
  const liveConnection = active && sessionRef.current !== null && !ending;

  return (
    <section className="auvren-page">
      <div className="auvren-heading">
        <div>
          <p className="auvren-eyebrow">KYORAH EXODUM <span>/</span> VOICE</p>
          <h1>Auvren</h1>
          <p className="auvren-intro">Um espaço de presença, escuta e conversa em tempo real.</p>
        </div>
        <div className="auvren-heading-meta">
          <span className="auvren-beta">BETA</span>
          <span className={`auvren-connection ${liveConnection ? "is-connected" : ""}`}>
            <span />
            {ending ? "Encerrando sessão" : liveConnection ? "Canal ao vivo" : connecting ? "Conectando" : "Desconectada"}
          </span>
        </div>
      </div>

      <div className="auvren-stage">
        <div className="auvren-stage-glow" aria-hidden="true" />
        <div className="auvren-visual-wrap">
          <AuvrenWave stateRef={stateRef} levelsRef={levelsRef} />
          <div className="auvren-stage-copy">
            <span className={`auvren-status-dot state-${voiceState}`} />
            <p aria-live="polite" aria-atomic="true">{ending ? "Encerrando conversa" : statusLabels[voiceState]}</p>
            <span className="auvren-status-caption">
              {ending
                ? "Fechando o canal e liberando o áudio"
                : voiceState === "connecting" || voiceState === "reconnecting"
                ? "Canal de áudio criptografado"
                : voiceState === "speaking"
                  ? "Áudio gerado ao vivo"
                  : voiceState === "error"
                    ? "Sua conversa não foi iniciada"
                    : active
                      ? "Áudio transmitido sem armazenamento"
                      : "Nenhum áudio é salvo pela Kyorah"}
            </span>
          </div>
        </div>

        <div className="auvren-controls">
          {voiceState === "speaking" && !ending && (
            <button type="button" className="auvren-secondary-action" onClick={interrupt}>
              <VolumeX size={15} strokeWidth={1.7} />
              Interromper fala
            </button>
          )}
          {active && !connecting && !ending && (
            <button
              type="button"
              className="auvren-icon-action"
              onClick={toggleMicrophone}
              aria-label={muted ? "Ativar microfone" : "Silenciar microfone"}
              aria-pressed={muted}
              title={muted ? "Ativar microfone" : "Silenciar microfone"}
            >
              {muted ? <MicOff size={17} /> : <Mic size={17} />}
              <span>{muted ? "Microfone silenciado" : "Microfone ativo"}</span>
            </button>
          )}
          <button
            type="button"
            className={`auvren-main-action ${active ? "is-ending" : ""}`}
            onClick={active ? stop : begin}
            disabled={ending}
            aria-label={ending
              ? "Encerrando sessão de voz"
              : voiceState === "connecting"
                ? "Cancelar conexão"
                : voiceState === "reconnecting"
                  ? "Reconectando"
                  : active
                    ? "Encerrar conversa"
                    : "Iniciar conversa"}
          >
            {ending
              ? <span className="auvren-spinner" aria-hidden="true" />
              : connecting && !active
              ? <span className="auvren-spinner" aria-hidden="true" />
              : active
                ? <PhoneOff size={16} strokeWidth={1.8} />
                : <Phone size={16} strokeWidth={1.8} />}
            {ending
              ? "Encerrando..."
              : voiceState === "connecting"
              ? "Cancelar conexão"
              : voiceState === "reconnecting"
                ? "Reconectando"
                : active
                  ? "Encerrar conversa"
                  : "Iniciar conversa"}
          </button>
        </div>
      </div>

      {notice && (
        <InlineNotice tone="error" className="auvren-notice">
          {notice}
        </InlineNotice>
      )}

      <div className="auvren-footer">
        <div className="auvren-footer-note">
          <span className="auvren-footer-line" />
          <p>
            A conversa acontece em áudio bidirecional ao vivo.
            <span> Nenhum áudio é salvo no histórico da Kyorah.</span>
          </p>
        </div>
        <div className="auvren-footer-mark">
          <span>{ending || muted ? <MicOff size={13} /> : <Mic size={13} />}</span>
          {ending ? "ENCERRANDO SESSÃO" : muted ? "MICROFONE PAUSADO" : "ÁUDIO NÃO SALVO"}
        </div>
      </div>
    </section>
  );
}
