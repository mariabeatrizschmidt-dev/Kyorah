"use client";

import { useEffect, useId, useState } from "react";
import mermaid from "mermaid";

export function MermaidDiagram({ chart }: { chart: string }) {
  const generatedId = useId().replace(/:/g, "");
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "dark",
    });

    void mermaid.render(`kyorah-mermaid-${generatedId}`, chart)
      .then(({ svg: renderedSvg }) => {
        if (active) {
          setSvg(renderedSvg);
          setError("");
        }
      })
      .catch(() => {
        if (active) {
          setSvg("");
          setError("Não foi possível renderizar este diagrama.");
        }
      });

    return () => {
      active = false;
    };
  }, [chart, generatedId]);

  if (error) {
    return (
      <div role="alert" className="my-4 rounded-xl border border-amber-300/15 bg-amber-300/[0.04] p-3">
        <p className="mb-2 text-[10px] text-amber-200/80">{error}</p>
        <pre className="overflow-x-auto text-xs text-zinc-400"><code>{chart}</code></pre>
      </div>
    );
  }

  if (!svg) {
    return <div aria-label="Carregando diagrama" className="my-4 h-24 animate-pulse rounded-xl bg-white/[0.04]" />;
  }

  return (
    <div
      className="my-4 overflow-x-auto rounded-xl border border-white/[0.08] bg-[#090a11] p-4 [&_svg]:mx-auto [&_svg]:max-w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
