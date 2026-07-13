import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

/**
 * Provider selection is environment-only (spec: provider swap requires no
 * code change). Priority: Cerebras (fast, cheap — design D1's default class),
 * then GLM via Modal. FACTORY_MODEL overrides the model id for either.
 */
export const modelFromEnv = (
  env: Record<string, string | undefined> = process.env,
): LanguageModel => {
  if (env["CEREBRAS_API_KEY"]) {
    return createOpenAICompatible({
      name: "cerebras",
      baseURL: "https://api.cerebras.ai/v1",
      apiKey: env["CEREBRAS_API_KEY"],
    }).chatModel(env["FACTORY_MODEL"] ?? "llama-3.3-70b");
  }
  if (env["GLM_MODAL_KEY"]) {
    return createOpenAICompatible({
      name: "glm-modal",
      baseURL: "https://api.us-west-2.modal.direct/v1",
      apiKey: env["GLM_MODAL_KEY"],
    }).chatModel(env["FACTORY_MODEL"] ?? "zai-org/GLM-5.1-FP8");
  }
  throw new Error("No inference provider configured: set CEREBRAS_API_KEY or GLM_MODAL_KEY.");
};
