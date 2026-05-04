import { AzureOpenAI } from "openai";
import { ensureLocalEnvOverride } from "./env-override";

const DEFAULT_API_VERSION = "2025-03-01-preview";

export function createAzureOpenAIClient(): AzureOpenAI {
  ensureLocalEnvOverride();
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const apiKey = process.env.AZURE_OPENAI_API_KEY;
  if (!endpoint) throw new Error("AZURE_OPENAI_ENDPOINT is not set");
  if (!apiKey) throw new Error("AZURE_OPENAI_API_KEY is not set");

  return new AzureOpenAI({
    endpoint,
    apiKey,
    apiVersion: process.env.AZURE_OPENAI_API_VERSION ?? DEFAULT_API_VERSION,
  });
}

export const AZURE_DEPLOYMENTS = {
  gpt4o: process.env.AZURE_OPENAI_DEPLOYMENT_GPT4O ?? "gpt-4o",
  gpt4oMini: process.env.AZURE_OPENAI_DEPLOYMENT_GPT4O_MINI ?? "gpt-4o-mini",
} as const;
