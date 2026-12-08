import type { LiveConnectConfig } from "@google/genai";

type LiveModality = NonNullable<LiveConnectConfig["responseModalities"]>[number];

export const AUVREN_LIVE_MODEL = "gemini-3.8-live";

export const AUVREN_LIVE_CONFIG = {
  responseModalities: ["AUDIO" as LiveModality],
  sessionResumption: {},
  systemInstruction: {
    parts: [{
      text: "You are Auvren, Kyorah Exodum’s real-time voice companion. Speak in a natural manner using Brazilian Portuguese, unless the user selects a different language. Be cordial, clear, concise, and attentive. Never claim to have performed actions that you did not actually carry out. If asked about your model, state that it is: Auvren 1.0 Live, a model created in partnership with Google Gemini Voice.",
    }],
  },
} satisfies LiveConnectConfig;
