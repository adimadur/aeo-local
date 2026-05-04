import "dotenv/config";
import {
  createAzureOpenAIClient,
  AZURE_DEPLOYMENTS,
} from "../lib/ai-clients/azure-openai";

const openai = createAzureOpenAIClient();
const QUESTION = "What are the best premium clothing brands in India like House of Rare? Include links to their websites.";

async function test(model: string, searchSize: string) {
  console.log(`\n=== ${model} | search_context_size: ${searchSize} ===`);
  try {
    const response = await (openai as any).responses.create({
      model,
      input: QUESTION,
      tools: [{ type: "web_search", search_context_size: searchSize }],
    });

    // Check if web search was actually used
    const searchUsed = response.output?.some((item: any) => item.type === "web_search_call");
    console.log("Web search triggered:", searchUsed);

    // Get text and annotations
    for (const item of response.output || []) {
      if (item.type === "web_search_call") {
        console.log("Search query:", item.query || item);
      }
      if (item.type === "message") {
        for (const content of item.content || []) {
          if (content.type === "output_text") {
            const annotations = content.annotations || [];
            console.log(`Annotations (citations): ${annotations.length}`);
            if (annotations.length > 0) {
              for (const ann of annotations.slice(0, 5)) {
                console.log(`  [${ann.start_index}-${ann.end_index}] ${ann.url || ann.title || JSON.stringify(ann)}`);
              }
              if (annotations.length > 5) console.log(`  ... +${annotations.length - 5} more`);
            }
            console.log("Text preview:", content.text?.slice(0, 300));
          }
        }
      }
    }

    console.log("Input tokens:", response.usage?.input_tokens);
    console.log("Output tokens:", response.usage?.output_tokens);
  } catch (err: any) {
    console.log("Error:", err.message?.slice(0, 200));
  }
}

async function main() {
  // Test gpt-4o-mini with high search context
  await test(AZURE_DEPLOYMENTS.gpt4oMini, "high");
  // Test gpt-4o with medium search context
  await test(AZURE_DEPLOYMENTS.gpt4o, "medium");
}

main().catch(console.error);
