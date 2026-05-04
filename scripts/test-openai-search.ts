import "dotenv/config";
import {
  createAzureOpenAIClient,
  AZURE_DEPLOYMENTS,
} from "../lib/ai-clients/azure-openai";

const openai = createAzureOpenAIClient();
const QUESTION = "What are the best premium clothing brands in India like House of Rare?";

async function testResponsesAPI() {
  console.log("=== Azure OpenAI Responses API with web_search tool ===\n");

  try {
    // The Responses API supports web_search as a built-in tool
    const response = await (openai as any).responses.create({
      model: AZURE_DEPLOYMENTS.gpt4oMini,
      input: QUESTION,
      tools: [{ type: "web_search" }],
    });

    console.log("Response keys:", Object.keys(response));
    console.log("\nFull response:");
    console.log(JSON.stringify(response, null, 2).slice(0, 3000));

    // Check for output items with citations
    if (response.output) {
      for (const item of response.output) {
        if (item.type === "message") {
          for (const content of item.content || []) {
            if (content.type === "output_text") {
              console.log("\n=== TEXT OUTPUT ===");
              console.log(content.text?.slice(0, 500));
              if (content.annotations) {
                console.log("\n=== ANNOTATIONS (citations) ===");
                console.log(JSON.stringify(content.annotations, null, 2));
              }
            }
          }
        }
      }
    }
  } catch (err: any) {
    console.log("Error:", err.message);
    if (err.status) console.log("Status:", err.status);
  }
}

testResponsesAPI().catch(console.error);
