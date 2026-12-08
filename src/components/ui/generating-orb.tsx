"use client";

import type { CSSProperties } from "react";
import "./generating-orb.css";

export interface GeneratingOrbProps {
  renderer?: "css";
  size?: number;
  depth?: number;
  speed?: number;
  duration?: number;
  stagger?: number;
  pop?: number;
  restOpacity?: number;
  textSize?: number;
  tracking?: number;
  text?: string;
  showText?: boolean;
  highlightColor?: string;
  haloColor?: string;
  coreColor?: string;
  haloColorAlt?: string;
  coreColorAlt?: string;
  textColor?: string;
  playback?: "play" | "pause";
}

type OrbStyle = CSSProperties & {
  "--generating-depth"?: number;
  "--generating-stagger"?: string;
  "--generating-pop"?: number;
  "--generating-text-size"?: number;
  "--generating-tracking"?: string;
  "--generating-highlight"?: string;
  "--generating-halo"?: string;
  "--generating-core"?: string;
  "--generating-halo-alt"?: string;
  "--generating-core-alt"?: string;
  "--generating-text"?: string;
  "--generating-speed"?: string;
  "--generating-opacity"?: number;
};

export type ImageGenerationStatus = "idle" | "generating" | "complete" | "error";

export function notifyImageGenerationState(status: ImageGenerationStatus) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("kyorah:image-generation-state", { detail: status }));
}

export function GeneratingOrb({
  renderer = "css",
  size = 240,
  depth = 1,
  speed = 2,
  duration = speed * 1000,
  stagger = 100,
  pop = 1.15,
  restOpacity = 0.4,
  textSize = 1,
  tracking = 0.08,
  text = "Generating",
  showText = true,
  highlightColor = "#ffffff",
  haloColor = "#ad5fff",
  coreColor = "#471eec",
  haloColorAlt = "#d60a47",
  coreColorAlt = "#311e80",
  textColor = "#ffffff",
  playback = "play",
}: GeneratingOrbProps) {
  const style: OrbStyle = {
    width: size,
    height: size,
    "--generating-depth": depth,
    "--generating-stagger": `${stagger}ms`,
    "--generating-pop": pop,
    "--generating-text-size": textSize,
    "--generating-tracking": `${tracking}em`,
    "--generating-highlight": highlightColor,
    "--generating-halo": haloColor,
    "--generating-core": coreColor,
    "--generating-halo-alt": haloColorAlt,
    "--generating-core-alt": coreColorAlt,
    "--generating-text": textColor,
    "--generating-speed": `${Math.max(duration, 100)}ms`,
    "--generating-opacity": restOpacity,
  };

  return (
    <div
      className="generating-orb"
      data-playback={playback}
      data-renderer={renderer}
      role="img"
      aria-label={showText ? text : "Imagem sendo gerada"}
      style={style}
    >
      <span className="generating-orb__halo generating-orb__halo--outer" />
      <span className="generating-orb__halo generating-orb__halo--inner" />
      <span className="generating-orb__orbit generating-orb__orbit--one" />
      <span className="generating-orb__orbit generating-orb__orbit--two" />
      <span className="generating-orb__core" />
      {showText && <span className="generating-orb__text">{text}</span>}
    </div>
  );
}

export default GeneratingOrb;
