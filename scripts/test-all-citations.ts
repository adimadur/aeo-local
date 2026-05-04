import "dotenv/config";
import OpenAI from "openai";
import { createBedrockClient, BEDROCK_MODELS } from "../lib/ai-clients/bedrock";
import {
  createAzureOpenAIClient,
  AZURE_DEPLOYMENTS,
} from "../lib/ai-clients/azure-openai";

const QUESTION = "What are the best premium clothing brands in India like House of Rare?";

async function testChatGPT() {
  console.log("=== CHATGPT (gpt-4o-mini) ===");
  const openai = createAzureOpenAIClient();
  const response = await openai.chat.completions.create({
    model: AZURE_DEPLOYMENTS.gpt4oMini,
    messages: [{ role: "user", content: QUESTION }],
    max_tokens: 1000,
  });

  const raw = response as unknown as Record<string, unknown>;
  console.log("Response keys:", Object.keys(raw));
  console.log("Has citations field?", "citations" in raw);
  console.log("Has sources field?", "sources" in raw);

  const content = response.choices[0]?.message?.content || "";
  const urlRegex = /https?:\/\/[^\s)\]>,'"]+/gi;
  const urls = content.match(urlRegex);
  console.log("URLs in text:", urls || "NONE");
  console.log("Content preview:", content.slice(0, 300));
  console.log();
}

async function testClaude() {
  console.log("=== CLAUDE (haiku-4.5) ===");
  const anthropic = createBedrockClient();
  const response = await anthropic.messages.create({
    model: BEDROCK_MODELS.haiku45,
    max_tokens: 500,
    messages: [{ role: "user", content: QUESTION }],
  });

  const raw = response as unknown as Record<string, unknown>;
  console.log("Response keys:", Object.keys(raw));
  console.log("Has citations field?", "citations" in raw);

  const text = response.content[0].type === "text" ? response.content[0].text : "";
  const urlRegex = /https?:\/\/[^\s)\]>,'"]+/gi;
  const urls = text.match(urlRegex);
  console.log("URLs in text:", urls || "NONE");
  console.log("Content preview:", text.slice(0, 300));
  console.log();
}

async function testPerplexity() {
  console.log("=== PERPLEXITY (sonar) ===");
  const perplexity = new OpenAI({
    apiKey: process.env.PERPLEXITY_API_KEY,
    baseURL: "https://api.perplexity.ai",
  });
  const response = await perplexity.chat.completions.create({
    model: "sonar",
    messages: [{ role: "user", content: QUESTION }],
    max_tokens: 1000,
  });

  const raw = response as unknown as Record<string, unknown>;
  console.log("Response keys:", Object.keys(raw));
  console.log("Has citations field?", "citations" in raw);
  if (Array.isArray(raw.citations)) {
    console.log("Citations array:", raw.citations);
  }
  if (raw.search_results) {
    console.log("Search results:", JSON.stringify(raw.search_results, null, 2).slice(0, 500));
  }

  const content = response.choices[0]?.message?.content || "";
  const urlRegex = /https?:\/\/[^\s)\]>,'"]+/gi;
  const urls = content.match(urlRegex);
  console.log("URLs in text:", urls || "NONE");
  console.log("Content preview:", content.slice(0, 300));
  console.log();
}

async function main() {
  await Promise.all([testChatGPT(), testClaude(), testPerplexity()]);

  console.log("=== SUMMARY ===");
  console.log("ChatGPT:    No citations API field, rarely puts URLs in text");
  console.log("Claude:     No citations API field, never puts URLs in text");
  console.log("Perplexity: Has citations[] array in API response, text uses [1][2] markers");
}

main().catch(console.error);
