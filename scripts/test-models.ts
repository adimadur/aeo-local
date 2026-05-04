import "dotenv/config";
import OpenAI from "openai";
import { createBedrockClient, BEDROCK_MODELS } from "../lib/ai-clients/bedrock";
import {
  createAzureOpenAIClient,
  AZURE_DEPLOYMENTS,
} from "../lib/ai-clients/azure-openai";

// --- Config ---
const TEST_QUESTION =
  "What are the best project management tools for small teams in 2025?";

const TOKEN_LIMITS = [1500, 1000, 500] as const;

const MODELS = {
  openai: AZURE_DEPLOYMENTS.gpt4oMini,
  anthropic: BEDROCK_MODELS.haiku45,
  perplexity: "sonar",
} as const;

const SYSTEM_PROMPT = "Answer the following question helpfully and thoroughly.";

// --- Clients ---
const openai = createAzureOpenAIClient();
const anthropic = createBedrockClient();
const perplexity = new OpenAI({
  apiKey: process.env.PERPLEXITY_API_KEY,
  baseURL: "https://api.perplexity.ai",
});

// --- Query functions ---
async function queryOpenAI(
  maxTokens: number
): Promise<{ text: string; latencyMs: number }> {
  const start = Date.now();
  const res = await openai.chat.completions.create({
    model: MODELS.openai,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: TEST_QUESTION },
    ],
    max_tokens: maxTokens,
  });
  return {
    text: res.choices[0]?.message?.content || "",
    latencyMs: Date.now() - start,
  };
}

async function queryAnthropic(
  maxTokens: number
): Promise<{ text: string; latencyMs: number }> {
  const start = Date.now();
  const res = await anthropic.messages.create({
    model: MODELS.anthropic,
    max_tokens: maxTokens,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: TEST_QUESTION }],
  });
  const text = res.content[0].type === "text" ? res.content[0].text : "";
  return { text, latencyMs: Date.now() - start };
}

async function queryPerplexity(
  maxTokens: number
): Promise<{ text: string; latencyMs: number }> {
  const start = Date.now();
  const res = await perplexity.chat.completions.create({
    model: MODELS.perplexity,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: TEST_QUESTION },
    ],
    max_tokens: maxTokens,
  });
  return {
    text: res.choices[0]?.message?.content || "",
    latencyMs: Date.now() - start,
  };
}

// --- Helpers ---
function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function charCount(text: string): number {
  return text.length;
}

function countBrands(text: string): number {
  // rough count of capitalized multi-word names or known tool patterns
  const brands = text.match(
    /\b(?:Asana|Trello|Monday\.com|Notion|Basecamp|ClickUp|Jira|Wrike|Teamwork|Smartsheet|Airtable|Linear|Todoist|Hive|Zoho|Slack|Microsoft Teams|GitHub|GitLab|Confluence)\b/gi
  );
  return brands ? new Set(brands.map((b) => b.toLowerCase())).size : 0;
}

function hasStructure(text: string): boolean {
  // check for numbered lists, bullet points, or headers
  return /(\d+\.|[-*•]|\n#+\s)/.test(text);
}

interface Result {
  provider: string;
  model: string;
  maxTokens: number;
  wordCount: number;
  charCount: number;
  brandsFound: number;
  hasStructure: boolean;
  latencyMs: number;
  truncated: boolean;
  text: string;
}

// --- Main ---
async function main() {
  console.log("=".repeat(80));
  console.log("GEO MODEL & TOKEN LIMIT COMPARISON TEST");
  console.log("=".repeat(80));
  console.log(`\nQuestion: "${TEST_QUESTION}"\n`);
  console.log(
    `Models: GPT-4o-mini | Claude Haiku 4.5 | Perplexity Sonar\n`
  );
  console.log("Running 9 queries (3 providers × 3 token limits)...\n");

  const results: Result[] = [];

  for (const maxTokens of TOKEN_LIMITS) {
    console.log(`--- Token limit: ${maxTokens} ---`);

    // Run all 3 providers in parallel for this token limit
    const [oai, ant, ppl] = await Promise.allSettled([
      queryOpenAI(maxTokens),
      queryAnthropic(maxTokens),
      queryPerplexity(maxTokens),
    ]);

    const entries: [string, string, PromiseSettledResult<{ text: string; latencyMs: number }>][] = [
      ["GPT-4o-mini", MODELS.openai, oai],
      ["Claude Haiku 4.5", MODELS.anthropic, ant],
      ["Perplexity Sonar", MODELS.perplexity, ppl],
    ];

    for (const [label, model, result] of entries) {
      if (result.status === "fulfilled") {
        const { text, latencyMs } = result.value;
        const wc = wordCount(text);
        const r: Result = {
          provider: label,
          model,
          maxTokens,
          wordCount: wc,
          charCount: charCount(text),
          brandsFound: countBrands(text),
          hasStructure: hasStructure(text),
          latencyMs,
          // rough heuristic: if word count is near token limit, likely truncated
          truncated: wc > maxTokens * 0.9,
          text,
        };
        results.push(r);
        console.log(
          `  ${label}: ${wc} words, ${r.brandsFound} brands, ${latencyMs}ms`
        );
      } else {
        console.log(`  ${label}: FAILED - ${result.reason}`);
      }
    }
  }

  // --- Summary Report ---
  console.log("\n" + "=".repeat(80));
  console.log("DETAILED COMPARISON REPORT");
  console.log("=".repeat(80));

  // Group by token limit
  for (const maxTokens of TOKEN_LIMITS) {
    const group = results.filter((r) => r.maxTokens === maxTokens);
    console.log(`\n${"─".repeat(60)}`);
    console.log(`TOKEN LIMIT: ${maxTokens}`);
    console.log(`${"─".repeat(60)}`);

    console.log(
      "\n┌──────────────────┬───────┬───────┬────────┬───────────┬──────────┬───────────┐"
    );
    console.log(
      "│ Provider         │ Words │ Chars │ Brands │ Structure │ Latency  │ Truncated │"
    );
    console.log(
      "├──────────────────┼───────┼───────┼────────┼───────────┼──────────┼───────────┤"
    );
    for (const r of group) {
      const name = r.provider.padEnd(16);
      const words = String(r.wordCount).padStart(5);
      const chars = String(r.charCount).padStart(5);
      const brands = String(r.brandsFound).padStart(6);
      const struct = r.hasStructure ? "  Yes  " : "  No   ";
      const latency = `${r.latencyMs}ms`.padStart(8);
      const trunc = r.truncated ? "   Yes   " : "   No    ";
      console.log(
        `│ ${name} │${words} │${chars} │${brands} │${struct}  │${latency} │${trunc} │`
      );
    }
    console.log(
      "└──────────────────┴───────┴───────┴────────┴───────────┴──────────┴───────────┘"
    );
  }

  // --- Cross-comparison ---
  console.log(`\n${"─".repeat(60)}`);
  console.log("CROSS-COMPARISON: TOKEN IMPACT PER PROVIDER");
  console.log(`${"─".repeat(60)}`);

  for (const provider of ["GPT-4o-mini", "Claude Haiku 4.5", "Perplexity Sonar"]) {
    const group = results.filter((r) => r.provider === provider);
    console.log(`\n${provider}:`);
    for (const r of group) {
      const pct1500 =
        r.maxTokens === 1500
          ? "baseline"
          : `${Math.round((r.wordCount / (group.find((g) => g.maxTokens === 1500)?.wordCount || 1)) * 100)}% of baseline`;
      console.log(
        `  ${r.maxTokens} tokens → ${r.wordCount} words, ${r.brandsFound} brands, ${r.latencyMs}ms (${pct1500})`
      );
    }
  }

  // --- Full responses ---
  console.log(`\n${"=".repeat(80)}`);
  console.log("FULL RESPONSES");
  console.log("=".repeat(80));

  for (const r of results) {
    console.log(`\n${"─".repeat(60)}`);
    console.log(`${r.provider} | ${r.model} | max_tokens=${r.maxTokens}`);
    console.log(`Words: ${r.wordCount} | Brands: ${r.brandsFound} | Latency: ${r.latencyMs}ms`);
    console.log(`${"─".repeat(60)}`);
    console.log(r.text);
  }

  // --- Key takeaways ---
  console.log(`\n${"=".repeat(80)}`);
  console.log("KEY OBSERVATIONS");
  console.log("=".repeat(80));

  // Check if 500 tokens loses brand mentions
  for (const provider of ["GPT-4o-mini", "Claude Haiku 4.5", "Perplexity Sonar"]) {
    const r1500 = results.find((r) => r.provider === provider && r.maxTokens === 1500);
    const r500 = results.find((r) => r.provider === provider && r.maxTokens === 500);
    if (r1500 && r500) {
      const brandDiff = r1500.brandsFound - r500.brandsFound;
      const wordDiff = r1500.wordCount - r500.wordCount;
      if (brandDiff > 0) {
        console.log(
          `\n⚠ ${provider}: Dropping to 500 tokens loses ${brandDiff} brand mentions (${r1500.brandsFound}→${r500.brandsFound}) and ${wordDiff} words`
        );
      } else {
        console.log(
          `\n✓ ${provider}: 500 tokens still captures same number of brands (${r500.brandsFound}), saves ${wordDiff} words`
        );
      }
    }
  }

  console.log("\n");
}

main().catch(console.error);
