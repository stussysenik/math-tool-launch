import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

/**
 * Provider selection is environment-only (spec: provider swap requires no
 * code change). Priority: Cerebras (fast, cheap — design D1's default class),
 * then GLM via Modal. FACTORY_MODEL overrides the model id for either.
 *
 * supportsStructuredOutputs is load-bearing: without it the AI SDK drops the
 * JSON schema from the request and falls back to prompt-coaxed JSON, which the
 * nested candidate schema fails to satisfy — every generation errors and the
 * factory refuses every problem. Both endpoints implement OpenAI-style strict
 * `response_format: json_schema`.
 */
export const modelFromEnv = (
  env: Record<string, string | undefined> = process.env,
): LanguageModel => {
  // NVIDIA first: the free Cerebras tier caps at 5 requests/minute and 150/hour,
  // and one eval pass costs ~350 requests — enough to make a full corpus run
  // impossible rather than merely slow. NVIDIA's limits clear that bar.
  const nvidiaKey = env["NVIDIA_NIM_API_KEY"] ?? env["NVIDIA_API_KEY"];
  if (nvidiaKey) {
    return createOpenAICompatible({
      name: "nvidia",
      baseURL: "https://integrate.api.nvidia.com/v1",
      apiKey: nvidiaKey,
      supportsStructuredOutputs: true,
    }).chatModel(env["FACTORY_MODEL"] ?? "openai/gpt-oss-120b");
  }
  if (env["CEREBRAS_API_KEY"]) {
    return createOpenAICompatible({
      name: "cerebras",
      baseURL: "https://api.cerebras.ai/v1",
      apiKey: env["CEREBRAS_API_KEY"],
      supportsStructuredOutputs: true,
    }).chatModel(env["FACTORY_MODEL"] ?? "gpt-oss-120b");
  }
  if (env["GLM_MODAL_KEY"]) {
    return createOpenAICompatible({
      name: "glm-modal",
      baseURL: "https://api.us-west-2.modal.direct/v1",
      apiKey: env["GLM_MODAL_KEY"],
      supportsStructuredOutputs: true,
    }).chatModel(env["FACTORY_MODEL"] ?? "zai-org/GLM-5.1-FP8");
  }
  throw new Error("No inference provider configured: set CEREBRAS_API_KEY or GLM_MODAL_KEY.");
};
