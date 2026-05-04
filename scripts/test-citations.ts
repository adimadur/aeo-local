import "dotenv/config";
import OpenAI from "openai";

// Test what Perplexity actually returns — check if citations are in a separate field
const perplexity = new OpenAI({
  apiKey: process.env.PERPLEXITY_API_KEY,
  baseURL: "https://api.perplexity.ai",
});

async function main() {
  const response = await perplexity.chat.completions.create({
    model: "sonar",
    messages: [
      { role: "user", content: "What are the best premium clothing brands in India like House of Rare?" },
    ],
    max_tokens: 1000,
  });

  console.log("=== FULL API RESPONSE KEYS ===");
  console.log(Object.keys(response));

  console.log("\n=== RAW RESPONSE (JSON) ===");
  console.log(JSON.stringify(response, null, 2));

  console.log("\n=== MESSAGE CONTENT ===");
  console.log(response.choices[0]?.message?.content);

  // Check for citations field (Perplexity returns this separately)
  const raw = response as unknown as Record<string, unknown>;
  if (raw.citations) {
    console.log("\n=== CITATIONS FIELD (separate from content) ===");
    console.log(JSON.stringify(raw.citations, null, 2));
  } else {
    console.log("\n=== NO SEPARATE CITATIONS FIELD FOUND ===");
  }

  // Check if URLs exist in the text
  const content = response.choices[0]?.message?.content || "";
  const urlRegex = /https?:\/\/[^\s)\]>,'"]+/gi;
  const urls = content.match(urlRegex);
  console.log("\n=== URLs FOUND IN TEXT ===");
  console.log(urls || "NONE - URLs are NOT in the response text");
}

main().catch(console.error);
