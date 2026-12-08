"use client";

import { ThinkingOrb, type OrbState } from "thinking-orbs";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

export type ThinkingPhase =
  | "preparing"
  | "processing"
  | "generating"
  | "completing"
  | "searching"
  | "failed"
  | "cancelled";
export type ActivityStatus = "requested" | "validating" | "running" | "completed" | "failed" | "cancelled";
export type ChatActivity = {
  id: string;
  toolId: string;
  name: string;
  status: ActivityStatus;
  message?: string;
  history: ActivityStatus[];
};

const phaseOrbStates: Record<ThinkingPhase, OrbState> = {
  preparing: "composing",
  processing: "working",
  generating: "solving",
  completing: "shaping",
  searching: "searching",
  failed: "working",
  cancelled: "working",
};

export function ThinkingIndicator({
  phase,
}: {
  phase: ThinkingPhase;
  activities?: ChatActivity[];
  elapsedSeconds?: number;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <div
      className="kyorah-thinking w-full"
      data-phase={phase}
      role="status"
      aria-live="polite"
      aria-label="Resposta em andamento"
    >
      <span className="kyorah-thinking__orb" aria-hidden="true">
        <ThinkingOrb state={phaseOrbStates[phase]} size={64} theme="dark" paused={reducedMotion} />
      </span>
    </div>
  );
}
