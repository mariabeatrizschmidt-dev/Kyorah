const transitions = {
  idle: {
    START: "connecting",
  },
  connecting: {
    CONNECTED: "listening",
    DISCONNECTED: "reconnecting",
  },
  listening: {
    USER_SPEECH: "processing",
    MODEL_AUDIO: "speaking",
    INTERRUPTED: "interrupted",
    DISCONNECTED: "reconnecting",
  },
  processing: {
    LISTENING: "listening",
    MODEL_AUDIO: "speaking",
    INTERRUPTED: "interrupted",
    DISCONNECTED: "reconnecting",
  },
  speaking: {
    USER_SPEECH: "interrupted",
    INTERRUPTED: "interrupted",
    LISTENING: "listening",
    DISCONNECTED: "reconnecting",
  },
  interrupted: {
    PROCESSING: "processing",
    MODEL_AUDIO: "speaking",
    LISTENING: "listening",
    DISCONNECTED: "reconnecting",
  },
  reconnecting: {
    CONNECTED: "listening",
  },
  error: {
    START: "connecting",
  },
};

export function transitionVoiceState(state, event) {
  if (event.type === "STOP") return "idle";
  if (event.type === "ERROR") return "error";
  return transitions[state]?.[event.type] ?? state;
}
