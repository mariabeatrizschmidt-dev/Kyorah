export type VoiceState =
  | "idle"
  | "connecting"
  | "listening"
  | "processing"
  | "speaking"
  | "interrupted"
  | "reconnecting"
  | "error";

export type VoiceEvent =
  | { type: "START" }
  | { type: "CONNECTED" }
  | { type: "USER_SPEECH" }
  | { type: "PROCESSING" }
  | { type: "MODEL_AUDIO" }
  | { type: "INTERRUPTED" }
  | { type: "LISTENING" }
  | { type: "DISCONNECTED" }
  | { type: "ERROR" }
  | { type: "STOP" };

export function transitionVoiceState(state: VoiceState, event: VoiceEvent): VoiceState;
