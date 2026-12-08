import { getSseEventData, SseDecoder } from "./sse.mjs";

/**
 * @param {{
 *   connect: (signal: AbortSignal) => Promise<Response>,
 *   requestSignal: AbortSignal,
 *   persist: (content: string, metadata: { modelId?: string, providerModel?: string, usage?: object }) => Promise<void>,
 *   getErrorMessage: (error: unknown) => string,
 *   getErrorDetails?: (error: unknown) => object,
 *   getOutputSuffix?: () => string,
 *   prepare?: (emit: (event: object) => void) => Promise<void>,
 *   finish?: (result: { content: string, providerModel?: string, usage?: object, completed: boolean, cancelled: boolean }) => Promise<void>,
 *   modelId?: string
 * }} options
 */
export function createAssistantSseStream({
  connect,
  requestSignal,
  persist,
  getErrorMessage,
  getErrorDetails,
  getOutputSuffix,
  prepare,
  finish,
  modelId,
}) {
  const providerController = new AbortController();
  const providerSignal = AbortSignal.any([requestSignal, providerController.signal]);
  const encoder = new TextEncoder();
  let reader;
  let controller;
  let content = "";
  let saved = false;
  let saving;
  let cancelled = false;
  let providerFinished = false;
  let generationStarted = false;
  let connectionStarted = false;
  let providerModel;
  let providerUsage;
  let finalized = false;
  let outputSuffix = "";
  let suffixApplied = false;

  const finalize = async (completed, wasCancelled) => {
    if (finalized) return;
    finalized = true;
    if (!finish) return;
    await finish({
      content,
      ...(providerModel ? { providerModel } : {}),
      ...(providerUsage ? { usage: providerUsage } : {}),
      completed,
      cancelled: wasCancelled,
    });
  };

  const sendActivity = (activity) => {
    send({ type: "activity", activity });
  };

  const persistContent = () => {
    if ((!content && !outputSuffix) || saved) return Promise.resolve();
    if (saving) return saving;
    saving = persist(`${content}${outputSuffix}`, {
      modelId,
      ...(providerModel ? { providerModel } : {}),
      ...(providerUsage ? { usage: providerUsage } : {}),
    }).then(() => {
      saved = true;
    });
    return saving;
  };
  const appendOutputSuffix = () => {
    if (suffixApplied) return;
    suffixApplied = true;
    outputSuffix = getOutputSuffix?.() || "";
    if (outputSuffix) send({ type: "content.delta", content: outputSuffix });
  };

  const send = (payload) => {
    if (!controller || cancelled || requestSignal.aborted) return;
    const data = payload === "[DONE]" ? "[DONE]" : JSON.stringify(payload);
    try {
      controller.enqueue(encoder.encode(`data: ${data}\n\n`));
    } catch (error) {
      if (!cancelled && !requestSignal.aborted) throw error;
    }
  };

  const readEvent = (event) => {
    const data = getSseEventData(event);
    if (!data) return;
    if (data === "[DONE]") {
      providerFinished = true;
      return;
    }

    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      throw new Error("MODEL_PROVIDER_INVALID_STREAM");
    }
    if (!payload || typeof payload !== "object") {
      throw new Error("MODEL_PROVIDER_INVALID_STREAM");
    }
    if (typeof payload.model === "string" && payload.model) {
      providerModel = payload.model;
    }
    if ("usage" in payload && payload.usage && typeof payload.usage === "object") {
      const usage = payload.usage;
      const inputTokens = usage.prompt_tokens ?? usage.input_tokens;
      const outputTokens = usage.completion_tokens ?? usage.output_tokens;
      const totalTokens = usage.total_tokens;
      if (
        Number.isSafeInteger(inputTokens) &&
        Number.isSafeInteger(outputTokens) &&
        Number.isSafeInteger(totalTokens) &&
        inputTokens >= 0 &&
        outputTokens >= 0 &&
        totalTokens >= 0
      ) {
        providerUsage = { inputTokens, outputTokens, totalTokens };
      }
    }
    if ("error" in payload && payload.error) {
      throw new Error("MODEL_PROVIDER_STREAM_ERROR");
    }
    if (!("choices" in payload) || !Array.isArray(payload.choices)) return;

    const choice = payload.choices[0];
    if (!choice || typeof choice !== "object" || !("delta" in choice)) return;
    const delta = choice.delta;
    if (!delta || typeof delta !== "object" || !("content" in delta)) return;
    const text = delta.content;
    if (typeof text !== "string" || !text) return;

    content += text;
    send({ type: "content.delta", content: text });
  };

  const cancelUpstream = () => {
    cancelled = true;
    providerController.abort();
    void reader?.cancel().catch((error) => {
      if (!requestSignal.aborted) {
        console.error("Kyorah upstream stream cancellation failed", error);
      }
    });
  };

  const onRequestAbort = () => cancelUpstream();

  return new ReadableStream({
    async start(streamController) {
      controller = streamController;
      requestSignal.addEventListener("abort", onRequestAbort, { once: true });
      if (requestSignal.aborted) cancelUpstream();

      try {
        if (cancelled) return;
        if (prepare) {
          await prepare((event) => {
            if (event && typeof event === "object") {
              sendActivity(event);
            }
          });
        }
        connectionStarted = true;
        sendActivity({
          id: "model-connection",
          toolId: "model",
          name: "Conexão com o modelo",
          status: "running",
        });
        const upstream = await connect(providerSignal);
        if (cancelled || requestSignal.aborted) return;
        if (!upstream.body) throw new Error("MODEL_PROVIDER_EMPTY_STREAM");
        sendActivity({
          id: "model-connection",
          toolId: "model",
          name: "Conexão com o modelo",
          status: "completed",
        });
        generationStarted = true;
        sendActivity({
          id: "model-generation",
          toolId: "model",
          name: "Gerando resposta",
          status: "running",
        });

        reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        const sseDecoder = new SseDecoder();

        while (!providerFinished && !cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          const events = sseDecoder.push(decoder.decode(value, { stream: true }));
          for (const event of events) {
            readEvent(event);
            if (providerFinished || cancelled) break;
          }
        }

        if (!cancelled && !requestSignal.aborted && !providerFinished) {
          const remaining = decoder.decode();
          for (const event of sseDecoder.push(remaining)) {
            readEvent(event);
            if (providerFinished) break;
          }
          if (!providerFinished) {
            for (const event of sseDecoder.finish()) {
              readEvent(event);
              if (providerFinished) break;
            }
          }
        }

        appendOutputSuffix();
        await persistContent();
        await finalize(providerFinished && Boolean(content), false);
        if (!cancelled && !requestSignal.aborted) {
          if (!providerFinished || !content) {
            const completionError = providerFinished
              ? "Não foi possível concluir a resposta. Tente novamente."
              : "A resposta foi interrompida antes da conclusão. Tente novamente.";
            sendActivity({
              id: "model-generation",
              toolId: "model",
              name: "Gerando resposta",
              status: "failed",
              message: completionError,
            });
            send({ type: "error", error: completionError });
          } else {
            sendActivity({
              id: "model-generation",
              toolId: "model",
              name: "Gerando resposta",
              status: "completed",
            });
            send({
              type: "generation.completed",
              ...(providerUsage ? { usage: providerUsage } : {}),
            });
          }
          send("[DONE]");
        }
      } catch (error) {
        if (cancelled || requestSignal.aborted) {
          try {
            await persistContent();
          } catch (persistenceError) {
            console.error("Kyorah cancelled response persistence failed", persistenceError);
          }
          try {
            await finalize(false, true);
          } catch (finalizeError) {
            console.error("Kyorah cancelled usage finalization failed", finalizeError);
          }
          return;
        }

        let message = getErrorMessage(error);
        try {
          appendOutputSuffix();
          await persistContent();
        } catch (persistenceError) {
          console.error("Kyorah streamed message persistence failed", persistenceError);
          message = "Não foi possível salvar a resposta parcial no histórico.";
        }
        try {
          await finalize(false, false);
        } catch (finalizeError) {
          console.error("Kyorah streamed usage finalization failed", finalizeError);
          message = "Não foi possível concluir o registro de uso.";
        }
        if (generationStarted) {
          sendActivity({
            id: "model-generation",
            toolId: "model",
            name: "Gerando resposta",
            status: "failed",
            message,
          });
        } else if (connectionStarted) {
          sendActivity({
            id: "model-connection",
            toolId: "model",
            name: "Conexão com o modelo",
            status: "failed",
            message,
          });
        }
        const details = getErrorDetails?.(error);
        send({
          type: "error",
          error: message,
          ...(details && typeof details === "object" ? details : {}),
        });
        send("[DONE]");
        console.error("Kyorah provider stream failed", error);
      } finally {
        if (!finalized) {
          try {
            await finalize(false, cancelled || requestSignal.aborted);
          } catch (finalizeError) {
            console.error("Kyorah final usage cleanup failed", finalizeError);
          }
        }
        requestSignal.removeEventListener("abort", onRequestAbort);
        if (!cancelled && !requestSignal.aborted) streamController.close();
        reader?.releaseLock();
      }
    },
    async cancel() {
      cancelUpstream();
      try {
        await persistContent();
      } catch (error) {
        console.error("Kyorah cancelled response persistence failed", error);
      }
    },
  });
}
