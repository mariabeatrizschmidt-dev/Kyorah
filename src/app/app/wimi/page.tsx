"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Expand, Maximize2, RefreshCcw, SlidersHorizontal, X } from "lucide-react";
import NextImage from "next/image";
import "./wimi.css";

type ImageResult = {
  requestId: string;
  imageUrl: string;
  prompt: string;
};

const RATIOS = [
  { id: "square", label: "Quadrado", value: "1:1", css: "1 / 1" },
  { id: "landscape", label: "Paisagem", value: "16:9", css: "16 / 9" },
  { id: "portrait", label: "Retrato", value: "9:16", css: "9 / 16" },
  { id: "classic", label: "Clássico", value: "4:3", css: "4 / 3" },
  { id: "wide", label: "Panorâmico", value: "21:9", css: "21 / 9" },
] as const;

export default function WimiPage() {
  const [prompt, setPrompt] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "success">("idle");
  const [imageUrl, setImageUrl] = useState("");
  const [currentPrompt, setCurrentPrompt] = useState("");
  const [message, setMessage] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const [quotaError, setQuotaError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [results, setResults] = useState<ImageResult[]>([]);
  const [selectedResultId, setSelectedResultId] = useState("");
  const [processingStatus, setProcessingStatus] = useState("Aguardando solicitação.");
  const [revealComplete, setRevealComplete] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<(typeof RATIOS)[number]["id"]>("square");
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;

    async function loadQuota() {
      try {
        const response = await fetch("/api/usage", { cache: "no-store" });
        if (!response.ok) throw new Error("Não foi possível confirmar a cota do WIMI.");
        const usage = await response.json();
        if (!Number.isFinite(usage?.tools?.wimi?.remaining)) {
          throw new Error("A resposta de cotas do WIMI é inválida.");
        }
        if (active) {
          setRemaining(usage.tools.wimi.remaining);
          setQuotaError("");
        }
      } catch (error) {
        if (active) setQuotaError(error instanceof Error ? error.message : "Não foi possível confirmar a cota do WIMI.");
      } finally {
        if (active) setQuotaLoading(false);
      }
    }

    void loadQuota();
    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    void fetch("/api/wimi/generate", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          const failure = await response.json().catch(() => null) as { error?: string } | null;
          throw new Error(failure?.error || "Não foi possível restaurar o histórico de imagens.");
        }
        const data = await response.json() as {
          generations?: Array<{
            requestId: string;
            prompt: string;
            imagePersisted: boolean;
            imageUrl: string | null;
          }>;
        };
        const saved = (data.generations || [])
          .filter((item) => item.imagePersisted && typeof item.imageUrl === "string")
          .map((item) => ({
            requestId: item.requestId,
            prompt: item.prompt,
            imageUrl: item.imageUrl as string,
          }));
        if (!active || !saved.length) return;
        setResults(saved);
        setSelectedResultId(saved[0].requestId);
        setImageUrl(saved[0].imageUrl);
        setCurrentPrompt(saved[0].prompt);
        setStatus("success");
        setRevealComplete(true);
        setProcessingStatus("Imagem recuperada do histórico.");
      })
      .catch((error: unknown) => {
        if (active) setHistoryError(error instanceof Error ? error.message : "Não foi possível restaurar o histórico de imagens.");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (status !== "loading") return;
    setProcessingStatus("Aguardando resposta do serviço de geração.");
  }, [status]);

  useEffect(() => {
    if (!imageUrl || status !== "success" || !canvasRef.current || !stageRef.current) return;
    let cancelled = false;
    let timeout = 0;
    const canvas = canvasRef.current;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return;

    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      setRevealComplete(false);
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return;
      canvas.width = Math.round(rect.width);
      canvas.height = Math.round(rect.height);

      const fitted = () => {
        const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        return { x: (canvas.width - width) / 2, y: (canvas.height - height) / 2, width, height };
      };

      const drawStage = (resolution: number) => {
        const box = fitted();
        const offscreen = document.createElement("canvas");
        offscreen.width = Math.max(1, Math.ceil(box.width / resolution));
        offscreen.height = Math.max(1, Math.ceil(box.height / resolution));
        const offscreenContext = offscreen.getContext("2d", { alpha: false });
        if (!offscreenContext) return;
        offscreenContext.imageSmoothingEnabled = false;
        offscreenContext.drawImage(image, 0, 0, offscreen.width, offscreen.height);
        context.fillStyle = "#11131a";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "medium";
        context.drawImage(offscreen, box.x, box.y, box.width, box.height);
      };

      const stages = [220, 140, 82, 48, 28, 16, 8, 4, 2, 1];
      let index = 0;
      const reveal = () => {
        if (cancelled) return;
        drawStage(stages[index]);
        index += 1;
        if (index < stages.length) {
          timeout = window.setTimeout(reveal, 190);
        } else {
          setRevealComplete(true);
          setProcessingStatus("Imagem pronta.");
          timeout = window.setTimeout(() => setPanelOpen(true), 220);
        }
      };
      reveal();
    };
    image.src = imageUrl;
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [imageUrl, status]);

  async function generate() {
    if (quotaLoading || quotaError || remaining === null || remaining <= 0) {
      setStatus("error");
      setMessage(quotaError || "Não há cota disponível para gerar imagens.");
      return;
    }
    if (!prompt.trim()) {
      setStatus("error");
      setMessage("Digite uma descrição para gerar a imagem.");
      return;
    }

    setStatus("loading");
    setMessage("Gerando imagem...");
    setImageUrl("");
    setRevealComplete(false);
    setPanelOpen(false);
    setCurrentPrompt(prompt.trim());
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/wimi/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim() }),
        signal: controller.signal,
      });
      const data = await response.json() as {
        imageUrl?: string;
        error?: string;
        requestId?: string;
        modelId?: string;
        historyStored?: boolean;
      };
      if (!response.ok) throw new Error(data.error || "Não foi possível gerar a imagem.");
      if (!data.imageUrl) throw new Error("Não foi possível receber uma imagem válida.");

      setImageUrl(data.imageUrl);
      setStatus("success");
      setProcessingStatus("Imagem recebida e salva no histórico.");
      setMessage(data.historyStored === false
        ? "Imagem gerada, mas não foi possível salvar o histórico."
        : "Imagem gerada.");
      setRemaining((current) => current === null ? current : Math.max(0, current - 1));

      if (data.requestId) {
        setResults((current) => [
          { requestId: data.requestId!, imageUrl: data.imageUrl!, prompt: prompt.trim() },
          ...current.filter((item) => item.requestId !== data.requestId),
        ].slice(0, 20));
        setSelectedResultId(data.requestId);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setStatus("idle");
        setMessage("Geração cancelada.");
        return;
      }
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Não foi possível concluir a geração.");
    }
  }

  function cancelGeneration() {
    abortRef.current?.abort();
  }

  function selectResult(requestId: string) {
    const result = results.find((item) => item.requestId === requestId);
    if (!result) return;
    setSelectedResultId(requestId);
    setImageUrl(result.imageUrl);
    setCurrentPrompt(result.prompt);
    setStatus("success");
    setRevealComplete(true);
  }

  function downloadImage() {
    if (!imageUrl) return;
    const anchor = document.createElement("a");
    anchor.href = imageUrl;
    anchor.download = `kyorah-wimi-${selectedResultId || "image"}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function openFullscreen() {
    try {
      await stageRef.current?.requestFullscreen();
    } catch {
      setMessage("Não foi possível abrir a visualização ampliada.");
    }
  }

  function resetComposition() {
    setZoom(1);
    setPanX(0);
    setPanY(0);
  }

  const selectedRatio = RATIOS.find((ratio) => ratio.id === aspectRatio) ?? RATIOS[0];

  return (
    <section className="wimi-studio" aria-label="Estúdio de geração de imagens WIMI">
      <div className="wimi-stage-wrap">
        <div ref={stageRef} className="wimi-stage" style={{ aspectRatio: selectedRatio.css }}>
          {status === "loading" && (
            <div className="wimi-processing" role="status" aria-live="polite">
              <div className="wimi-processing-ring" />
              <span className="wimi-processing-status">{processingStatus}</span>
            </div>
          )}

          {imageUrl && status === "success" && (
            <>
              <canvas ref={canvasRef} className={`wimi-reveal-canvas ${revealComplete ? "is-hidden" : ""}`} />
              <NextImage
                src={imageUrl}
                fill
                unoptimized
                sizes="100vw"
                alt={`Imagem gerada: ${currentPrompt}`}
                className={`wimi-result-image ${revealComplete ? "is-visible" : ""}`}
                style={{ transform: `translate(${panX}%, ${panY}%) scale(${zoom})` }}
              />
            </>
          )}

          {status === "idle" && (
            <div className="wimi-empty">
              <p>Pronto para uma nova imagem</p>
              <span>Descreva sua ideia e a imagem aparecerá neste espaço.</span>
            </div>
          )}

          {status === "error" && (
            <div className="wimi-empty wimi-empty-error" role="alert">
              <p>A geração não foi concluída</p>
              <span>{message}</span>
            </div>
          )}

          {(currentPrompt || prompt) && (
            <div className="wimi-prompt-meta">
              <span className="wimi-prompt-label">Prompt</span>
              <p>{currentPrompt || prompt}</p>
              {remaining !== null && <span className="wimi-credit-meta">{remaining} créditos restantes</span>}
            </div>
          )}

          {status === "success" && (
            <div className="wimi-toolbar" aria-label="Ações da imagem">
              <button type="button" onClick={downloadImage} title="Baixar imagem" aria-label="Baixar imagem"><Download /></button>
              <button type="button" onClick={() => void openFullscreen()} title="Visualização ampliada" aria-label="Visualização ampliada"><Maximize2 /></button>
              <button type="button" onClick={() => void generate()} title="Regerar imagem" aria-label="Regerar imagem"><RefreshCcw /></button>
              <button type="button" onClick={() => setPanelOpen((open) => !open)} title="Ajustar composição" aria-label="Ajustar composição"><SlidersHorizontal /></button>
            </div>
          )}

          {status === "loading" && (
            <button type="button" className="wimi-cancel" onClick={cancelGeneration}>Cancelar</button>
          )}

          {panelOpen && status === "success" && (
            <aside className="wimi-composition-panel" aria-label="Proporção e composição">
              <div className="wimi-panel-head">
                <div><span>Composição</span><strong>Proporção</strong></div>
                <button type="button" onClick={() => setPanelOpen(false)} aria-label="Fechar painel"><X /></button>
              </div>
              <div className="wimi-ratio-options">
                {RATIOS.map((ratio) => (
                  <button
                    type="button"
                    key={ratio.id}
                    className={aspectRatio === ratio.id ? "is-selected" : ""}
                    onClick={() => setAspectRatio(ratio.id)}
                    aria-pressed={aspectRatio === ratio.id}
                  >
                    <span className="wimi-ratio-preview" style={{ aspectRatio: ratio.css }} />
                    <span><strong>{ratio.label}</strong><small>{ratio.value}</small></span>
                  </button>
                ))}
              </div>
              <div className="wimi-composition-controls">
                <label><span>Zoom <b>{Math.round(zoom * 100)}%</b></span><input type="range" min="1" max="2" step="0.05" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>
                <label><span>Deslocamento horizontal <b>{panX}%</b></span><input type="range" min="-30" max="30" step="1" value={panX} onChange={(event) => setPanX(Number(event.target.value))} /></label>
                <label><span>Deslocamento vertical <b>{panY}%</b></span><input type="range" min="-30" max="30" step="1" value={panY} onChange={(event) => setPanY(Number(event.target.value))} /></label>
                <button type="button" className="wimi-reset" onClick={resetComposition}>Resetar composição</button>
              </div>
            </aside>
          )}
        </div>
      </div>

      <div className="wimi-results-column" aria-label="Imagens geradas nesta sessão">
        {results.map((result) => (
          <button
            type="button"
            key={result.requestId}
            className={selectedResultId === result.requestId ? "is-selected" : ""}
            onClick={() => selectResult(result.requestId)}
            aria-label={`Abrir imagem gerada para ${result.prompt}`}
          >
            <NextImage src={result.imageUrl} fill unoptimized sizes="72px" alt="" />
          </button>
        ))}
      </div>

      <form
        className="wimi-prompt-bar"
        onSubmit={(event) => {
          event.preventDefault();
          void generate();
        }}
      >
        <textarea
          aria-label="Descrição da imagem"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Descreva a imagem que deseja criar..."
          disabled={status === "loading"}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void generate();
            }
          }}
        />
        <button type="submit" disabled={status === "loading" || quotaLoading || Boolean(quotaError) || remaining === 0 || !prompt.trim()}>
          {status === "loading" ? "Gerando" : quotaLoading ? "Verificando" : remaining === 0 ? "Sem créditos" : "Gerar"}
          <Expand />
        </button>
      </form>

      {quotaError && (
        <div className="wimi-notices" role="status">{quotaError}</div>
      )}
      {historyError && (
        <div className="wimi-notices" role="alert">{historyError}</div>
      )}
    </section>
  );
}
