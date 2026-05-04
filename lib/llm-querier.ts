import OpenAI, { AzureOpenAI } from "openai";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { LLMResponse } from "./types";
import { logError } from "./error-log";
import { toAlpha2 } from "./country-codes";
import {
  createAzureOpenAIClient,
  AZURE_DEPLOYMENTS,
} from "./ai-clients/azure-openai";

export interface QueryContext {
  reportId?: string | null;
  brandId?: string | null;
  questionIndex?: number;
  /** Free-text country from Brand.country (e.g. "India"). Mapped to alpha-2
   * before being sent to providers; used in plain text for Gemini/system. */
  country?: string | null;
}

// OpenAI Responses API — the SDK has a `responses` property but its param/return
// types are more restrictive than the runtime supports. We cast to a local type.
interface ResponsesCreateParams {
  model: string;
  input: string;
  instructions?: string;
  tools?: {
    type: string;
    search_context_size?: string;
    user_location?: {
      type: "approximate";
      country?: string;
      city?: string;
      region?: string;
      timezone?: string;
    };
  }[];
}

interface ResponsesCreateResult {
  output?: {
    type: string;
    content?: {
      type: string;
      text?: string;
      annotations?: { url?: string }[];
    }[];
  }[];
}

type OpenAIWithResponses = Omit<AzureOpenAI, "responses"> & {
  responses: {
    create(params: ResponsesCreateParams): Promise<ResponsesCreateResult>;
  };
};

const SYSTEM_PROMPT = "Answer the following question helpfully and thoroughly.";

/** Append "(I'm a user in {Country})" to the user-facing question when we know
 * the country. Cheap belt-and-suspenders signal — helps Gemini most, but the
 * other two providers also bias their answer ranking from this. */
function localizeQuestion(question: string, country: string | null | undefined): string {
  if (!country) return question;
  return `${question}\n\n(I'm a user in ${country}.)`;
}

function localizedSystemPrompt(country: string | null | undefined): string {
  if (!country) return SYSTEM_PROMPT;
  return `${SYSTEM_PROMPT} The user is located in ${country}. Prefer ${country}-specific sources, brands available in ${country}, and pricing in the local currency.`;
}

async function queryChatGPT(question: string, ctx?: QueryContext): Promise<LLMResponse> {
  const start = Date.now();
  const alpha2 = toAlpha2(ctx?.country);
  const localizedInput = localizeQuestion(question, ctx?.country);
  try {
    const openai = createAzureOpenAIClient() as unknown as OpenAIWithResponses;
    // Use Responses API with web_search to get citations like the ChatGPT web UI.
    // user_location biases the search to the brand's target country.
    // Azure OpenAI: model is the deployment name configured on the resource.
    const response = await openai.responses.create({
      model: AZURE_DEPLOYMENTS.gpt4oMini,
      input: localizedInput,
      instructions: SYSTEM_PROMPT,
      tools: [
        {
          type: "web_search",
          search_context_size: "medium",
          ...(alpha2
            ? { user_location: { type: "approximate" as const, country: alpha2 } }
            : {}),
        },
      ],
    });

    // Extract text and citation URLs from annotations
    let answer = "";
    const sourceCitations: string[] = [];

    for (const item of response.output || []) {
      if (item.type === "message") {
        for (const content of item.content || []) {
          if (content.type === "output_text") {
            answer = content.text || "";
            for (const ann of content.annotations || []) {
              if (ann.url) {
                // Remove OpenAI's utm tracking param
                const cleanUrl = ann.url.replace(/[?&]utm_source=openai\b/, "");
                sourceCitations.push(cleanUrl);
              }
            }
          }
        }
      }
    }

    return {
      provider: "chatgpt",
      question,
      answer,
      latencyMs: Date.now() - start,
      sourceCitations,
    };
  } catch (err) {
    await logError({
      phase: "llm-query",
      severity: "warn",
      err,
      provider: "chatgpt",
      reportId: ctx?.reportId,
      brandId: ctx?.brandId,
      context: { questionIndex: ctx?.questionIndex, question: question.slice(0, 200) },
    });
    return {
      provider: "chatgpt",
      question,
      answer: "",
      latencyMs: Date.now() - start,
      error: (err as Error).message,
    };
  }
}

function isGemini429(err: unknown): boolean {
  const msg = (err as Error)?.message || "";
  return /\b429\b|Too Many Requests|Resource exhausted|RESOURCE_EXHAUSTED/i.test(msg);
}

async function queryGemini(question: string, ctx?: QueryContext): Promise<LLMResponse> {
  const start = Date.now();
  const localizedInput = localizeQuestion(question, ctx?.country);
  const systemText = localizedSystemPrompt(ctx?.country);
  try {
    const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY!);
    // gemini-2.0-flash with Google Search grounding for citations.
    // The googleSearch tool has no locale config, so country bias comes from
    // systemInstruction + the localized user prompt.
    const model = genAI.getGenerativeModel({
      model: "gemini-2.0-flash",
      systemInstruction: systemText,
      // @ts-expect-error — googleSearch tool not in SDK types yet
      tools: [{ googleSearch: {} }],
    });

    // Free-tier Gemini is 15 RPM; bursts of 40 prompts at QUERY_CONCURRENCY=5
    // routinely hit 429. Retry with exponential backoff (2s, 4s, 8s).
    const RETRY_DELAYS_MS = [2000, 4000, 8000];
    let result;
    for (let attempt = 0; ; attempt++) {
      try {
        result = await model.generateContent(localizedInput);
        break;
      } catch (err) {
        if (attempt >= RETRY_DELAYS_MS.length || !isGemini429(err)) throw err;
        await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
      }
    }
    const response = result.response;
    const answer = response.text();

    // Extract citations from grounding metadata
    const sourceCitations: string[] = [];
    const candidate = response.candidates?.[0];
    const metadata = candidate?.groundingMetadata as { groundingChunks?: { web?: { title?: string } }[] } | undefined;

    if (metadata?.groundingChunks) {
      for (const chunk of metadata.groundingChunks) {
        if (chunk.web?.title) {
          // Gemini returns redirect URLs in uri, but the actual domain is in title
          // Build a clean URL from the title (which is the real domain)
          const domain = chunk.web.title;
          const cleanUrl = domain.startsWith("http") ? domain : `https://${domain}`;
          sourceCitations.push(cleanUrl);
        }
      }
    }

    return {
      provider: "gemini",
      question,
      answer,
      latencyMs: Date.now() - start,
      sourceCitations,
    };
  } catch (err) {
    await logError({
      phase: "llm-query",
      severity: "warn",
      err,
      provider: "gemini",
      reportId: ctx?.reportId,
      brandId: ctx?.brandId,
      context: { questionIndex: ctx?.questionIndex, question: question.slice(0, 200) },
    });
    return {
      provider: "gemini",
      question,
      answer: "",
      latencyMs: Date.now() - start,
      error: (err as Error).message,
    };
  }
}

async function queryPerplexity(question: string, ctx?: QueryContext): Promise<LLMResponse> {
  const start = Date.now();
  const alpha2 = toAlpha2(ctx?.country);
  const localizedInput = localizeQuestion(question, ctx?.country);
  try {
    const perplexity = new OpenAI({
      apiKey: process.env.PERPLEXITY_API_KEY,
      baseURL: "https://api.perplexity.ai",
    });
    // Perplexity extends the OpenAI chat-completions shape with
    // web_search_options.user_location.country (alpha-2). The OpenAI SDK types
    // don't know about this field — built as plain object then cast.
    const body: Record<string, unknown> = {
      model: "sonar",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: localizedInput },
      ],
      max_tokens: 1000,
    };
    if (alpha2) {
      body.web_search_options = { user_location: { country: alpha2 } };
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const response = (await perplexity.chat.completions.create(body as any)) as {
      choices: { message: { content?: string } }[];
      citations?: string[];
    };
    // Perplexity returns citations in a separate field, not in the text
    const sourceCitations = Array.isArray(response.citations)
      ? response.citations
      : [];
    return {
      provider: "perplexity",
      question,
      answer: response.choices[0]?.message?.content || "",
      latencyMs: Date.now() - start,
      sourceCitations,
    };
  } catch (err) {
    await logError({
      phase: "llm-query",
      severity: "warn",
      err,
      provider: "perplexity",
      reportId: ctx?.reportId,
      brandId: ctx?.brandId,
      context: { questionIndex: ctx?.questionIndex, question: question.slice(0, 200) },
    });
    return {
      provider: "perplexity",
      question,
      answer: "",
      latencyMs: Date.now() - start,
      error: (err as Error).message,
    };
  }
}

export async function queryAllLLMs(
  question: string,
  ctx?: QueryContext,
): Promise<LLMResponse[]> {
  const results = await Promise.allSettled([
    queryChatGPT(question, ctx),
    queryGemini(question, ctx),
    queryPerplexity(question, ctx),
  ]);

  return results.map((r) =>
    r.status === "fulfilled"
      ? r.value
      : {
          provider: "chatgpt" as const,
          question,
          answer: "",
          latencyMs: 0,
          error: (r.reason as Error).message,
        }
  );
}
