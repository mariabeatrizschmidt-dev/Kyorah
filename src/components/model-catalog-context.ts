"use client";

import { createContext } from "react";
import { type ModelCatalogItem, type ModelId } from "@/lib/models";

export type PublicModel = ModelCatalogItem;

export const ModelCatalogContext = createContext<{
  models: PublicModel[];
  primaryModel: ModelId;
  selectedModel: ModelId;
  toolAccess: {
    web_research: boolean;
    files: boolean;
    data_analysis: boolean;
  };
}>({
  models: [],
  primaryModel: "teko-origin",
  selectedModel: "teko-origin",
  toolAccess: {
    web_research: false,
    files: false,
    data_analysis: false,
  },
});
