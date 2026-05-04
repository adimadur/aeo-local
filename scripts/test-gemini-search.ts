import "dotenv/config";
import { GoogleGenerativeAI } from "@google/generative-ai";

async function main() {
  const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY!);

  // Use gemini-2.0-flash with Google Search grounding
  const model = genAI.getGenerativeModel({
    model: "gemini-2.0-flash",
    tools: [{ googleSearch: {} } as any],
  });

  console.log("=== GEMINI with Google Search grounding ===\n");

  const result = await model.generateContent(
    "What are the best premium clothing brands in India like House of Rare?"
  );

  const response = result.response;

  console.log("=== TEXT ===");
  console.log(response.text().slice(0, 500));

  console.log("\n=== CANDIDATES KEYS ===");
  const candidate = response.candidates?.[0];
  if (candidate) {
    console.log(Object.keys(candidate));
  }

  console.log("\n=== GROUNDING METADATA ===");
  const metadata = candidate?.groundingMetadata;
  if (metadata) {
    console.log("Keys:", Object.keys(metadata));

    if ((metadata as any).groundingChunks) {
      console.log("\nGrounding Chunks (citations):");
      for (const chunk of (metadata as any).groundingChunks) {
        console.log(`  - ${chunk.web?.title || "?"}: ${chunk.web?.uri || "no url"}`);
      }
    }

    if ((metadata as any).groundingSupports) {
      console.log("\nGrounding Supports (inline references):");
      for (const support of (metadata as any).groundingSupports.slice(0, 3)) {
        console.log(`  Text: "${support.segment?.text?.slice(0, 80)}..."`);
        console.log(`  Indices: ${JSON.stringify(support.groundingChunkIndices)}`);
      }
    }

    if ((metadata as any).searchEntryPoint) {
      console.log("\nSearch Entry Point:", JSON.stringify((metadata as any).searchEntryPoint).slice(0, 200));
    }

    if ((metadata as any).webSearchQueries) {
      console.log("\nSearch Queries:", (metadata as any).webSearchQueries);
    }
  } else {
    console.log("No grounding metadata found");
  }

  console.log("\n=== FULL CANDIDATE JSON (truncated) ===");
  console.log(JSON.stringify(candidate, null, 2).slice(0, 3000));
}

main().catch(console.error);
