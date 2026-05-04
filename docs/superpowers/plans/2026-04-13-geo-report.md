# GEO Report Tool Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Next.js app that crawls a website, generates natural language questions, queries 4 LLMs, and reports how visible the site is across AI chatbots.

**Architecture:** Sequential pipeline (crawl -> generate questions -> query LLMs -> analyze) streamed to the UI via SSE. Per-question, all 4 LLM queries run in parallel. Single API route orchestrates the pipeline. No database — single-use tool.

**Tech Stack:** Next.js 15 (App Router), Tailwind CSS, shadcn/ui, got-scraping + cheerio (crawler), OpenAI SDK, Anthropic SDK, Google Generative AI SDK, Perplexity (OpenAI-compatible)

---

## File Map

| File | Responsibility |
|------|---------------|
| `lib/types.ts` | All shared TypeScript interfaces |
| `lib/crawler.ts` | Website crawler (adapted from reference code) |
| `lib/question-generator.ts` | Claude-powered question generation |
| `lib/llm-querier.ts` | Multi-provider LLM query engine |
| `lib/report-analyzer.ts` | Response analysis, scoring, recommendations |
| `app/api/report/route.ts` | SSE endpoint orchestrating the pipeline |
| `app/page.tsx` | Homepage: URL input + progress + report display |
| `app/layout.tsx` | Root layout |
| `app/globals.css` | Tailwind global styles |
| `components/ui/*` | shadcn/ui primitives (card, button, input, badge, collapsible, progress, table) |

---

### Task 1: Project Scaffolding

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `app/layout.tsx`, `app/page.tsx`, `app/globals.css`, `.env.local`, `.gitignore`, `tailwind.config.ts`, `postcss.config.mjs`

- [ ] **Step 1: Initialize Next.js project**

```bash
cd /Users/manmindersingh/Desktop/seo-report
npx create-next-app@latest . --typescript --tailwind --eslint --app --src-dir=false --import-alias="@/*" --turbopack --yes
```

- [ ] **Step 2: Install crawler dependencies**

```bash
npm install got-scraping cheerio tough-cookie
npm install -D @types/tough-cookie
```

- [ ] **Step 3: Install LLM SDK dependencies**

```bash
npm install openai @anthropic-ai/sdk @google/generative-ai
```

- [ ] **Step 4: Install shadcn/ui and initialize**

```bash
npx shadcn@latest init -d
npx shadcn@latest add card button input badge collapsible progress table
```

- [ ] **Step 5: Create `.env.local`**

Create `.env.local` at project root:

```
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
GOOGLE_AI_API_KEY=
PERPLEXITY_API_KEY=
```

- [ ] **Step 6: Verify the dev server starts**

```bash
npm run dev
```

Open `http://localhost:3000` — should show the default Next.js page.

- [ ] **Step 7: Commit**

```bash
git init
git add -A
git commit -m "chore: scaffold Next.js project with dependencies"
```

---

### Task 2: Shared Types

**Files:**
- Create: `lib/types.ts`

- [ ] **Step 1: Create the types file**

Create `lib/types.ts`:

```typescript
export interface CrawledPage {
  url: string;
  title: string;
  description: string;
  text: string;
  links: string[];
}

export interface SiteProfile {
  url: string;
  domain: string;
  siteName: string;
  description: string;
  content: string; // aggregated text from all crawled pages, truncated
  pages: CrawledPage[];
}

export interface GeneratedQuestion {
  question: string;
  category: 'discovery' | 'comparison' | 'problem-solving' | 'informational' | 'transactional';
}

export interface LLMResponse {
  provider: 'chatgpt' | 'claude' | 'gemini' | 'perplexity';
  question: string;
  answer: string;
  latencyMs: number;
  error?: string;
}

export interface QuestionResult {
  question: string;
  category: string;
  results: {
    provider: string;
    mentioned: boolean;
    mentionType: 'direct' | 'contextual' | 'none';
    answer: string;
    score: number;
  }[];
}

export interface GEOReport {
  url: string;
  siteName: string;
  overallScore: number;
  perLLM: {
    provider: string;
    score: number;
    mentionCount: number;
  }[];
  perQuestion: QuestionResult[];
  competitors: {
    name: string;
    mentionCount: number;
  }[];
  recommendations: string[];
}

export type SSEEvent =
  | { type: 'status'; phase: 'crawling' | 'generating' | 'querying' | 'analyzing'; message: string }
  | { type: 'progress'; phase: string; current: number; total: number }
  | { type: 'question'; question: string; category: string }
  | { type: 'result'; question: string; provider: string; mentioned: boolean }
  | { type: 'report'; data: GEOReport }
  | { type: 'error'; message: string };
```

- [ ] **Step 2: Commit**

```bash
git add lib/types.ts
git commit -m "feat: add shared TypeScript types"
```

---

### Task 3: Website Crawler

**Files:**
- Create: `lib/crawler.ts`

Adapted from the reference crawler at `/Users/manmindersingh/Desktop/crawler/server/src/retrieval/crawler.ts`. The code is copied with one change: `maxPages` defaults to `10` instead of `20` (sufficient for GEO context).

- [ ] **Step 1: Create the crawler module**

Create `lib/crawler.ts` — this is the full reference crawler code, copied directly:

```typescript
import * as cheerio from "cheerio";
import { gotScraping } from "got-scraping";
import { CookieJar } from "tough-cookie";
import { CrawledPage, SiteProfile } from "./types";

async function fetchSitemap(baseUrl: string): Promise<string[]> {
  const urls: string[] = [];
  const origin = new URL(baseUrl).origin;

  try {
    const cookieJar = new CookieJar();
    const res = await gotScraping.get(`${origin}/sitemap.xml`, { cookieJar });
    if (res.statusCode !== 200) return urls;

    const xml = res.body;
    const $ = cheerio.load(xml, { xml: true });

    const sitemapLocs = $("sitemap > loc");
    if (sitemapLocs.length > 0) {
      const subSitemaps: string[] = [];
      sitemapLocs.each((_, el) => {
        subSitemaps.push($(el).text().trim());
      });
      for (const subUrl of subSitemaps) {
        try {
          const subRes = await gotScraping.get(subUrl, { cookieJar });
          if (subRes.statusCode === 200) {
            const sub$ = cheerio.load(subRes.body, { xml: true });
            sub$("url > loc").each((_, el) => {
              urls.push(sub$(el).text().trim());
            });
          }
        } catch {
          // skip
        }
      }
    }

    $("url > loc").each((_, el) => {
      urls.push($(el).text().trim());
    });
  } catch {
    console.log("[crawler] No sitemap found, falling back to link discovery");
  }

  console.log(`[crawler] Sitemap returned ${urls.length} URLs`);
  return urls;
}

export async function crawlSite(
  startUrl: string,
  maxPages: number = 10,
  onPage?: (page: CrawledPage, index: number) => void
): Promise<CrawledPage[]> {
  const start = new URL(startUrl);
  const baseDomain = start.hostname.replace(/^www\./, "");
  const visited = new Set<string>();
  const pages: CrawledPage[] = [];

  const sitemapUrls = await fetchSitemap(startUrl);

  const queue: string[] = [];
  const enqueued = new Set<string>();

  function enqueue(url: string) {
    const normalized = normalizeUrl(url);
    if (!enqueued.has(normalized)) {
      enqueued.add(normalized);
      queue.push(normalized);
    }
  }

  enqueue(startUrl);
  for (const url of sitemapUrls) {
    try {
      const parsed = new URL(url);
      if (parsed.hostname.replace(/^www\./, "") === baseDomain) {
        enqueue(url);
      }
    } catch {
      // skip invalid
    }
  }

  console.log(`[crawler] Starting with ${queue.length} URLs (sitemap + seed)`);

  const CONCURRENCY = 5;

  while (queue.length > 0 && pages.length < maxPages) {
    const batch: string[] = [];
    while (batch.length < CONCURRENCY && queue.length > 0) {
      const url = queue.shift()!;
      if (!visited.has(url)) {
        visited.add(url);
        batch.push(url);
      }
    }

    if (batch.length === 0) continue;

    const results = await Promise.allSettled(
      batch.map((url) => fetchAndParse(url))
    );

    for (let i = 0; i < results.length; i++) {
      if (pages.length >= maxPages) break;

      const result = results[i];
      if (result.status !== "fulfilled" || !result.value) continue;

      const page = result.value;
      pages.push(page);
      onPage?.(page, pages.length - 1);

      for (const link of page.links) {
        try {
          const parsed = new URL(link, batch[i]);
          if (parsed.hostname.replace(/^www\./, "") === baseDomain) {
            const normalized = normalizeUrl(parsed.href);
            if (!visited.has(normalized) && !enqueued.has(normalized)) {
              enqueued.add(normalized);
              queue.push(normalized);
            }
          }
        } catch {
          // skip
        }
      }
    }
  }

  console.log(
    `[crawler] Crawl complete: ${pages.length} pages from ${visited.size} visited URLs`
  );
  return pages;
}

async function fetchAndParse(url: string): Promise<CrawledPage | null> {
  try {
    const cookieJar = new CookieJar();
    const res = await gotScraping.get(url, {
      timeout: { request: 15000 },
      followRedirect: true,
      cookieJar,
      headers: {
        Accept: "text/html,application/xhtml+xml",
      },
    });

    if (res.statusCode !== 200) {
      console.log(`[crawler] ${url} returned ${res.statusCode}, skipping`);
      return null;
    }

    const contentType = res.headers["content-type"] || "";
    if (!contentType.includes("text/html")) return null;

    const html = res.body;
    const $ = cheerio.load(html);

    const title =
      $("title").text().trim() ||
      $('meta[property="og:title"]').attr("content") ||
      "";

    const description =
      $('meta[name="description"]').attr("content") ||
      $('meta[property="og:description"]').attr("content") ||
      "";

    const links: string[] = [];
    $("a[href]").each((_, el) => {
      const href = $(el).attr("href");
      if (
        href &&
        !href.startsWith("#") &&
        !href.startsWith("mailto:") &&
        !href.startsWith("tel:") &&
        !href.startsWith("javascript:")
      ) {
        try {
          links.push(new URL(href, url).href);
        } catch {
          // Invalid URL
        }
      }
    });

    const altTexts: string[] = [];
    $("img[alt]").each((_, el) => {
      const alt = $(el).attr("alt")?.trim();
      if (alt && alt.length > 3) {
        altTexts.push(`[Image: ${alt}]`);
      }
    });

    $("details").attr("open", "");

    $('[hidden], [aria-hidden="true"]')
      .removeAttr("hidden")
      .removeAttr("aria-hidden");
    $('[style*="display: none"], [style*="display:none"]').removeAttr("style");
    $(".hidden, .invisible, .sr-only, .visually-hidden").removeClass(
      "hidden invisible sr-only visually-hidden"
    );
    $('[role="tabpanel"]').removeAttr("hidden").removeAttr("aria-hidden");
    $(".tab-pane, .tab-content, .accordion-body, .collapse").removeClass(
      "hidden collapse"
    );

    $("script, style, noscript, iframe, svg, img, video, audio").remove();
    $("nav, footer, header").remove();
    $('[role="navigation"], [role="banner"], [role="contentinfo"]').remove();
    $(
      ".nav, .navbar, .footer, .sidebar, .menu, .cookie, .cookie-banner"
    ).remove();

    const mainContent =
      $("main").text() || $("article").text() || $('[role="main"]').text();
    const bodyText = mainContent || $("body").text();

    const combined = [bodyText, ...altTexts].join(" ");

    const text = combined
      .replace(/\s+/g, " ")
      .replace(/\n\s*\n/g, "\n")
      .trim();

    if (text.length < 20) return null;

    return { url, title, description, text, links };
  } catch (err) {
    console.log(`[crawler] Error fetching ${url}: ${(err as Error).message}`);
    return null;
  }
}

function normalizeUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = "";
  parsed.searchParams.delete("utm_source");
  parsed.searchParams.delete("utm_medium");
  parsed.searchParams.delete("utm_campaign");
  parsed.searchParams.delete("utm_content");
  parsed.searchParams.delete("utm_term");
  parsed.searchParams.delete("ref");
  const path = parsed.pathname.replace(/\/+$/, "") || "/";
  parsed.pathname = path;
  return parsed.href;
}

export function buildSiteProfile(
  url: string,
  pages: CrawledPage[]
): SiteProfile {
  const domain = new URL(url).hostname.replace(/^www\./, "");
  const homepage = pages[0];
  const siteName = homepage?.title?.split(/[|\-–—]/)[0]?.trim() || domain;

  const allText = pages.map((p) => p.text).join("\n\n");
  // Truncate to ~4000 tokens (~16000 chars)
  const content = allText.slice(0, 16000);

  return {
    url,
    domain,
    siteName,
    description: homepage?.description || "",
    content,
    pages,
  };
}
```

- [ ] **Step 2: Verify it compiles**

```bash
npx tsc --noEmit lib/crawler.ts
```

- [ ] **Step 3: Commit**

```bash
git add lib/crawler.ts
git commit -m "feat: add website crawler adapted from reference code"
```

---

### Task 4: Question Generator

**Files:**
- Create: `lib/question-generator.ts`

- [ ] **Step 1: Create the question generator**

Create `lib/question-generator.ts`:

```typescript
import Anthropic from "@anthropic-ai/sdk";
import { SiteProfile, GeneratedQuestion } from "./types";

const anthropic = new Anthropic();

export async function generateQuestions(
  profile: SiteProfile
): Promise<GeneratedQuestion[]> {
  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 2000,
    messages: [
      {
        role: "user",
        content: `You are an expert at Generative Engine Optimization (GEO). Analyze this website and generate 15 natural language questions that real users might ask an AI chatbot, where this website COULD appear as a recommendation in the response.

Website: ${profile.url}
Name: ${profile.siteName}
Description: ${profile.description}

Content from the site:
${profile.content}

Generate exactly 15 questions across these categories:
- discovery (3): Questions like "What is the best tool for X?" or "Recommend a Y"
- comparison (3): Questions like "How does X compare to Y?" or "X vs Y alternatives"
- problem-solving (3): Questions like "How do I solve X?" where the site addresses this problem
- informational (3): Questions like "What are the features of X?" or "Is X good for Y?"
- transactional (3): Questions like "Where can I buy/sign up for X?"

IMPORTANT: Questions should be what a REAL USER would type into ChatGPT/Claude/Perplexity. They should NOT mention the website by name in discovery/problem-solving questions — those should be generic queries where the site might naturally appear as a recommendation.

Respond with a JSON array only, no other text. Each item must have "question" (string) and "category" (one of: discovery, comparison, problem-solving, informational, transactional).`,
      },
    ],
  });

  const text =
    response.content[0].type === "text" ? response.content[0].text : "";

  // Extract JSON from the response (handle markdown code blocks)
  const jsonMatch = text.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    throw new Error("Failed to parse questions from Claude response");
  }

  const questions: GeneratedQuestion[] = JSON.parse(jsonMatch[0]);
  return questions;
}
```

- [ ] **Step 2: Commit**

```bash
git add lib/question-generator.ts
git commit -m "feat: add Claude-powered question generator"
```

---

### Task 5: LLM Querier

**Files:**
- Create: `lib/llm-querier.ts`

- [ ] **Step 1: Create the LLM querier**

Create `lib/llm-querier.ts`:

```typescript
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { LLMResponse } from "./types";

const SYSTEM_PROMPT = "Answer the following question helpfully and thoroughly.";

async function queryChatGPT(question: string): Promise<LLMResponse> {
  const start = Date.now();
  try {
    const openai = new OpenAI();
    const response = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: question },
      ],
      max_tokens: 1500,
    });
    return {
      provider: "chatgpt",
      question,
      answer: response.choices[0]?.message?.content || "",
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      provider: "chatgpt",
      question,
      answer: "",
      latencyMs: Date.now() - start,
      error: (err as Error).message,
    };
  }
}

async function queryClaude(question: string): Promise<LLMResponse> {
  const start = Date.now();
  try {
    const anthropic = new Anthropic();
    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1500,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: question }],
    });
    const text =
      response.content[0].type === "text" ? response.content[0].text : "";
    return {
      provider: "claude",
      question,
      answer: text,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      provider: "claude",
      question,
      answer: "",
      latencyMs: Date.now() - start,
      error: (err as Error).message,
    };
  }
}

async function queryGemini(question: string): Promise<LLMResponse> {
  const start = Date.now();
  try {
    const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY!);
    const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });
    const result = await model.generateContent(
      `${SYSTEM_PROMPT}\n\n${question}`
    );
    return {
      provider: "gemini",
      question,
      answer: result.response.text(),
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      provider: "gemini",
      question,
      answer: "",
      latencyMs: Date.now() - start,
      error: (err as Error).message,
    };
  }
}

async function queryPerplexity(question: string): Promise<LLMResponse> {
  const start = Date.now();
  try {
    const perplexity = new OpenAI({
      apiKey: process.env.PERPLEXITY_API_KEY,
      baseURL: "https://api.perplexity.ai",
    });
    const response = await perplexity.chat.completions.create({
      model: "sonar",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: question },
      ],
      max_tokens: 1500,
    });
    return {
      provider: "perplexity",
      question,
      answer: response.choices[0]?.message?.content || "",
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      provider: "perplexity",
      question,
      answer: "",
      latencyMs: Date.now() - start,
      error: (err as Error).message,
    };
  }
}

export async function queryAllLLMs(question: string): Promise<LLMResponse[]> {
  const results = await Promise.allSettled([
    queryChatGPT(question),
    queryClaude(question),
    queryGemini(question),
    queryPerplexity(question),
  ]);

  return results.map((r) =>
    r.status === "fulfilled"
      ? r.value
      : {
          provider: "unknown" as const,
          question,
          answer: "",
          latencyMs: 0,
          error: (r.reason as Error).message,
        }
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add lib/llm-querier.ts
git commit -m "feat: add multi-provider LLM query engine"
```

---

### Task 6: Report Analyzer

**Files:**
- Create: `lib/report-analyzer.ts`

- [ ] **Step 1: Create the report analyzer**

Create `lib/report-analyzer.ts`:

```typescript
import Anthropic from "@anthropic-ai/sdk";
import { SiteProfile, LLMResponse, GeneratedQuestion, GEOReport, QuestionResult } from "./types";

const anthropic = new Anthropic();

function detectDirectMention(
  answer: string,
  domain: string,
  siteName: string
): "direct" | "none" {
  const lowerAnswer = answer.toLowerCase();
  const lowerDomain = domain.toLowerCase();
  const lowerName = siteName.toLowerCase();

  if (lowerAnswer.includes(lowerDomain)) return "direct";
  if (lowerName.length > 2 && lowerAnswer.includes(lowerName)) return "direct";
  return "none";
}

async function detectContextualMentions(
  answers: { provider: string; answer: string }[],
  siteProfile: SiteProfile
): Promise<Map<string, boolean>> {
  const answersText = answers
    .map((a) => `--- ${a.provider} ---\n${a.answer}`)
    .join("\n\n");

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 500,
    messages: [
      {
        role: "user",
        content: `Analyze these AI chatbot responses. For each response, determine if it contextually describes the product/service offered by "${siteProfile.siteName}" (${siteProfile.url}) WITHOUT directly naming it.

The site is: ${siteProfile.description}

Responses:
${answersText}

Respond with a JSON object mapping provider name to boolean (true if contextually referenced, false if not). Example: {"chatgpt": true, "claude": false, "gemini": false, "perplexity": true}
Only JSON, no other text.`,
      },
    ],
  });

  const text =
    response.content[0].type === "text" ? response.content[0].text : "{}";
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  const parsed: Record<string, boolean> = jsonMatch
    ? JSON.parse(jsonMatch[0])
    : {};

  return new Map(Object.entries(parsed));
}

async function analyzeQuestion(
  question: GeneratedQuestion,
  responses: LLMResponse[],
  siteProfile: SiteProfile
): Promise<QuestionResult> {
  // First pass: check for direct mentions
  const directResults = responses.map((r) => ({
    provider: r.provider,
    answer: r.answer,
    mentionType: r.error
      ? ("none" as const)
      : detectDirectMention(r.answer, siteProfile.domain, siteProfile.siteName),
  }));

  // Second pass: check for contextual mentions on responses that had no direct mention
  const noDirectMention = directResults.filter((r) => r.mentionType === "none" && r.answer);
  let contextualMap = new Map<string, boolean>();

  if (noDirectMention.length > 0) {
    contextualMap = await detectContextualMentions(
      noDirectMention.map((r) => ({ provider: r.provider, answer: r.answer })),
      siteProfile
    );
  }

  const results = directResults.map((r) => {
    let mentionType: "direct" | "contextual" | "none" = r.mentionType;
    if (mentionType === "none" && contextualMap.get(r.provider)) {
      mentionType = "contextual";
    }
    const score = mentionType === "direct" ? 1.0 : mentionType === "contextual" ? 0.5 : 0.0;
    return {
      provider: r.provider,
      mentioned: mentionType !== "none",
      mentionType,
      answer: r.answer,
      score,
    };
  });

  return {
    question: question.question,
    category: question.category,
    results,
  };
}

async function detectCompetitors(
  allResponses: LLMResponse[],
  siteProfile: SiteProfile
): Promise<{ name: string; mentionCount: number }[]> {
  const allAnswers = allResponses
    .filter((r) => !r.error && r.answer)
    .map((r) => r.answer)
    .join("\n\n---\n\n");

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 500,
    messages: [
      {
        role: "user",
        content: `From these AI chatbot responses, extract all brand names, product names, and website names that are mentioned as competitors or alternatives in the same space as "${siteProfile.siteName}" (${siteProfile.domain}).

Do NOT include "${siteProfile.siteName}" itself.

Responses:
${allAnswers.slice(0, 8000)}

Respond with a JSON array of objects with "name" (string) and "mentionCount" (number). Sort by mentionCount descending. Only JSON, no other text.`,
      },
    ],
  });

  const text =
    response.content[0].type === "text" ? response.content[0].text : "[]";
  const jsonMatch = text.match(/\[[\s\S]*\]/);
  return jsonMatch ? JSON.parse(jsonMatch[0]) : [];
}

async function generateRecommendations(
  report: Omit<GEOReport, "recommendations">
): Promise<string[]> {
  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 1000,
    messages: [
      {
        role: "user",
        content: `You are a GEO (Generative Engine Optimization) expert. Based on this report, provide 5-7 specific, actionable recommendations to improve this website's visibility in AI chatbot responses.

Website: ${report.url} (${report.siteName})
Overall GEO Score: ${report.overallScore}%

Per-LLM scores:
${report.perLLM.map((l) => `- ${l.provider}: ${l.score}% (${l.mentionCount} mentions)`).join("\n")}

Question categories that performed poorly:
${report.perQuestion
  .filter((q) => q.results.every((r) => r.score === 0))
  .map((q) => `- "${q.question}" (${q.category})`)
  .join("\n")}

Top competitors mentioned instead:
${report.competitors.slice(0, 5).map((c) => `- ${c.name}: ${c.mentionCount} times`).join("\n")}

Respond with a JSON array of strings. Each string is one actionable recommendation. Only JSON, no other text.`,
      },
    ],
  });

  const text =
    response.content[0].type === "text" ? response.content[0].text : "[]";
  const jsonMatch = text.match(/\[[\s\S]*\]/);
  return jsonMatch ? JSON.parse(jsonMatch[0]) : [];
}

export async function analyzeReport(
  siteProfile: SiteProfile,
  questions: GeneratedQuestion[],
  allResponses: LLMResponse[][]
): Promise<GEOReport> {
  // Analyze each question's responses
  const perQuestion: QuestionResult[] = [];
  for (let i = 0; i < questions.length; i++) {
    const result = await analyzeQuestion(questions[i], allResponses[i], siteProfile);
    perQuestion.push(result);
  }

  // Calculate per-LLM scores
  const providers = ["chatgpt", "claude", "gemini", "perplexity"];
  const perLLM = providers.map((provider) => {
    const providerResults = perQuestion.flatMap((q) =>
      q.results.filter((r) => r.provider === provider)
    );
    const totalScore = providerResults.reduce((sum, r) => sum + r.score, 0);
    const mentionCount = providerResults.filter((r) => r.mentioned).length;
    const score = providerResults.length > 0
      ? Math.round((totalScore / providerResults.length) * 100)
      : 0;
    return { provider, score, mentionCount };
  });

  // Overall score
  const allScores = perQuestion.flatMap((q) => q.results.map((r) => r.score));
  const overallScore =
    allScores.length > 0
      ? Math.round(
          (allScores.reduce((sum, s) => sum + s, 0) / allScores.length) * 100
        )
      : 0;

  // Detect competitors
  const flatResponses = allResponses.flat();
  const competitors = await detectCompetitors(flatResponses, siteProfile);

  // Build partial report for recommendations
  const partialReport = {
    url: siteProfile.url,
    siteName: siteProfile.siteName,
    overallScore,
    perLLM,
    perQuestion,
    competitors,
  };

  // Generate recommendations
  const recommendations = await generateRecommendations(partialReport);

  return { ...partialReport, recommendations };
}
```

- [ ] **Step 2: Commit**

```bash
git add lib/report-analyzer.ts
git commit -m "feat: add report analyzer with scoring and recommendations"
```

---

### Task 7: SSE API Route

**Files:**
- Create: `app/api/report/route.ts`

- [ ] **Step 1: Create the SSE API route**

Create `app/api/report/route.ts`:

```typescript
import { NextRequest } from "next/server";
import { crawlSite, buildSiteProfile } from "@/lib/crawler";
import { generateQuestions } from "@/lib/question-generator";
import { queryAllLLMs } from "@/lib/llm-querier";
import { analyzeReport } from "@/lib/report-analyzer";
import { SSEEvent, LLMResponse, GeneratedQuestion } from "@/lib/types";

export const maxDuration = 300; // 5 minute timeout for long-running pipeline

export async function POST(request: NextRequest) {
  const { url } = await request.json();

  if (!url) {
    return Response.json({ error: "URL is required" }, { status: 400 });
  }

  // Validate URL
  try {
    new URL(url);
  } catch {
    return Response.json({ error: "Invalid URL" }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      function send(event: SSEEvent) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
        );
      }

      try {
        // Phase 1: Crawl
        send({ type: "status", phase: "crawling", message: "Crawling website..." });

        const pages = await crawlSite(url, 10, (page, index) => {
          send({
            type: "progress",
            phase: "crawling",
            current: index + 1,
            total: 10,
          });
        });

        if (pages.length === 0) {
          send({ type: "error", message: "Could not crawl any pages from this URL" });
          controller.close();
          return;
        }

        const siteProfile = buildSiteProfile(url, pages);
        send({
          type: "status",
          phase: "crawling",
          message: `Crawled ${pages.length} pages from ${siteProfile.siteName}`,
        });

        // Phase 2: Generate questions
        send({
          type: "status",
          phase: "generating",
          message: "Generating questions...",
        });

        const questions: GeneratedQuestion[] = await generateQuestions(siteProfile);

        for (const q of questions) {
          send({ type: "question", question: q.question, category: q.category });
        }

        send({
          type: "status",
          phase: "generating",
          message: `Generated ${questions.length} questions`,
        });

        // Phase 3: Query LLMs (per question, all LLMs in parallel)
        send({
          type: "status",
          phase: "querying",
          message: "Querying LLMs...",
        });

        const allResponses: LLMResponse[][] = [];

        for (let i = 0; i < questions.length; i++) {
          send({
            type: "progress",
            phase: "querying",
            current: i + 1,
            total: questions.length,
          });

          const responses = await queryAllLLMs(questions[i].question);
          allResponses.push(responses);

          for (const r of responses) {
            // Quick domain check for real-time feedback
            const mentioned =
              r.answer.toLowerCase().includes(siteProfile.domain.toLowerCase()) ||
              r.answer.toLowerCase().includes(siteProfile.siteName.toLowerCase());
            send({
              type: "result",
              question: questions[i].question,
              provider: r.provider,
              mentioned,
            });
          }
        }

        // Phase 4: Analyze
        send({
          type: "status",
          phase: "analyzing",
          message: "Analyzing responses...",
        });

        const report = await analyzeReport(siteProfile, questions, allResponses);

        send({ type: "report", data: report });
      } catch (err) {
        send({
          type: "error",
          message: `Pipeline failed: ${(err as Error).message}`,
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/report/route.ts
git commit -m "feat: add SSE API route for pipeline orchestration"
```

---

### Task 8: Frontend UI

**Files:**
- Modify: `app/page.tsx`
- Modify: `app/layout.tsx`
- Modify: `app/globals.css`

This is the complete UI in a single page component. It handles URL input, SSE progress streaming, and report display. Using shadcn/ui components already installed in Task 1.

- [ ] **Step 1: Update the root layout**

Replace the content of `app/layout.tsx`:

```tsx
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "GEO Report — Generative Engine Optimization",
  description:
    "Check how visible your website is across AI chatbots like ChatGPT, Claude, Gemini, and Perplexity",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${inter.className} antialiased`}>{children}</body>
    </html>
  );
}
```

- [ ] **Step 2: Create the main page**

Replace `app/page.tsx` with the full UI. This is a single-page app with three states: idle (input form), loading (progress), and done (report).

```tsx
"use client";

import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

interface QuestionResult {
  question: string;
  category: string;
  results: {
    provider: string;
    mentioned: boolean;
    mentionType: "direct" | "contextual" | "none";
    answer: string;
    score: number;
  }[];
}

interface GEOReport {
  url: string;
  siteName: string;
  overallScore: number;
  perLLM: { provider: string; score: number; mentionCount: number }[];
  perQuestion: QuestionResult[];
  competitors: { name: string; mentionCount: number }[];
  recommendations: string[];
}

type Phase = "idle" | "crawling" | "generating" | "querying" | "analyzing" | "done" | "error";

const PHASE_LABELS: Record<string, string> = {
  crawling: "Crawling Website",
  generating: "Generating Questions",
  querying: "Querying LLMs",
  analyzing: "Analyzing Results",
};

const PHASES = ["crawling", "generating", "querying", "analyzing"] as const;

const PROVIDER_LABELS: Record<string, string> = {
  chatgpt: "ChatGPT",
  claude: "Claude",
  gemini: "Gemini",
  perplexity: "Perplexity",
};

function scoreColor(score: number): string {
  if (score >= 60) return "text-green-600";
  if (score >= 30) return "text-yellow-600";
  return "text-red-600";
}

function scoreBg(score: number): string {
  if (score >= 60) return "bg-green-50 border-green-200";
  if (score >= 30) return "bg-yellow-50 border-yellow-200";
  return "bg-red-50 border-red-200";
}

function mentionBadge(type: "direct" | "contextual" | "none") {
  if (type === "direct")
    return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">Direct</Badge>;
  if (type === "contextual")
    return <Badge className="bg-yellow-100 text-yellow-800 hover:bg-yellow-100">Contextual</Badge>;
  return <Badge variant="outline" className="text-gray-400">Not Found</Badge>;
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [questions, setQuestions] = useState<{ question: string; category: string }[]>([]);
  const [liveResults, setLiveResults] = useState<Map<string, Map<string, boolean>>>(new Map());
  const [report, setReport] = useState<GEOReport | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const startAnalysis = useCallback(async () => {
    if (!url) return;

    setPhase("crawling");
    setReport(null);
    setQuestions([]);
    setLiveResults(new Map());
    setErrorMessage("");
    setProgress({ current: 0, total: 0 });

    try {
      const response = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      if (!response.ok || !response.body) {
        setPhase("error");
        setErrorMessage("Failed to connect to the analysis API");
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = JSON.parse(line.slice(6));

          switch (data.type) {
            case "status":
              setPhase(data.phase);
              setStatusMessage(data.message);
              break;
            case "progress":
              setProgress({ current: data.current, total: data.total });
              break;
            case "question":
              setQuestions((prev) => [...prev, { question: data.question, category: data.category }]);
              break;
            case "result":
              setLiveResults((prev) => {
                const next = new Map(prev);
                if (!next.has(data.question)) next.set(data.question, new Map());
                next.get(data.question)!.set(data.provider, data.mentioned);
                return next;
              });
              break;
            case "report":
              setReport(data.data);
              setPhase("done");
              break;
            case "error":
              setPhase("error");
              setErrorMessage(data.message);
              break;
          }
        }
      }
    } catch (err) {
      setPhase("error");
      setErrorMessage((err as Error).message);
    }
  }, [url]);

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 py-12">
        {/* Header */}
        <div className="text-center mb-10">
          <h1 className="text-4xl font-bold text-gray-900 mb-2">
            GEO Report
          </h1>
          <p className="text-lg text-gray-600">
            Check how visible your website is across AI chatbots
          </p>
        </div>

        {/* URL Input */}
        <Card className="mb-8">
          <CardContent className="pt-6">
            <div className="flex gap-3">
              <Input
                type="url"
                placeholder="https://example.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={phase !== "idle" && phase !== "done" && phase !== "error"}
                className="flex-1 text-lg h-12"
                onKeyDown={(e) => {
                  if (e.key === "Enter") startAnalysis();
                }}
              />
              <Button
                onClick={startAnalysis}
                disabled={!url || (phase !== "idle" && phase !== "done" && phase !== "error")}
                className="h-12 px-8 text-lg"
              >
                {phase !== "idle" && phase !== "done" && phase !== "error"
                  ? "Analyzing..."
                  : "Generate Report"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Progress */}
        {phase !== "idle" && phase !== "done" && phase !== "error" && (
          <Card className="mb-8">
            <CardContent className="pt-6">
              {/* Phase stepper */}
              <div className="flex justify-between mb-6">
                {PHASES.map((p, i) => {
                  const isActive = p === phase;
                  const isPast = PHASES.indexOf(phase as typeof PHASES[number]) > i;
                  return (
                    <div key={p} className="flex items-center gap-2">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                          isActive
                            ? "bg-blue-600 text-white"
                            : isPast
                            ? "bg-green-600 text-white"
                            : "bg-gray-200 text-gray-500"
                        }`}
                      >
                        {isPast ? "\u2713" : i + 1}
                      </div>
                      <span
                        className={`text-sm ${
                          isActive ? "font-semibold text-blue-600" : "text-gray-500"
                        }`}
                      >
                        {PHASE_LABELS[p]}
                      </span>
                    </div>
                  );
                })}
              </div>

              <p className="text-sm text-gray-600 mb-2">{statusMessage}</p>
              {progress.total > 0 && (
                <Progress
                  value={(progress.current / progress.total) * 100}
                  className="h-2"
                />
              )}

              {/* Live questions */}
              {questions.length > 0 && (
                <div className="mt-4">
                  <p className="text-sm font-medium text-gray-700 mb-2">
                    Questions ({questions.length}):
                  </p>
                  <div className="space-y-1 max-h-48 overflow-y-auto">
                    {questions.map((q, i) => (
                      <div key={i} className="flex items-center gap-2 text-sm">
                        <Badge variant="outline" className="text-xs shrink-0">
                          {q.category}
                        </Badge>
                        <span className="text-gray-700 truncate">{q.question}</span>
                        {/* Live results for this question */}
                        <div className="flex gap-1 ml-auto shrink-0">
                          {liveResults.get(q.question) &&
                            Array.from(liveResults.get(q.question)!.entries()).map(
                              ([provider, mentioned]) => (
                                <span
                                  key={provider}
                                  className={`w-2 h-2 rounded-full ${
                                    mentioned ? "bg-green-500" : "bg-red-300"
                                  }`}
                                  title={`${PROVIDER_LABELS[provider]}: ${mentioned ? "Mentioned" : "Not found"}`}
                                />
                              )
                            )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Error */}
        {phase === "error" && (
          <Card className="mb-8 border-red-200 bg-red-50">
            <CardContent className="pt-6">
              <p className="text-red-800 font-medium">Error</p>
              <p className="text-red-600 text-sm mt-1">{errorMessage}</p>
            </CardContent>
          </Card>
        )}

        {/* Report */}
        {report && (
          <div className="space-y-6">
            {/* Score Card */}
            <Card className={`border-2 ${scoreBg(report.overallScore)}`}>
              <CardContent className="pt-6 text-center">
                <p className="text-sm font-medium text-gray-600 mb-1">
                  GEO Score for {report.siteName}
                </p>
                <p className={`text-6xl font-bold ${scoreColor(report.overallScore)}`}>
                  {report.overallScore}%
                </p>
                <p className="text-sm text-gray-500 mt-2">{report.url}</p>
              </CardContent>
            </Card>

            {/* Per-LLM Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle>LLM Visibility Breakdown</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-4 gap-4">
                  {report.perLLM.map((llm) => (
                    <div
                      key={llm.provider}
                      className={`text-center p-4 rounded-lg border ${scoreBg(llm.score)}`}
                    >
                      <p className="font-medium text-gray-700">
                        {PROVIDER_LABELS[llm.provider] || llm.provider}
                      </p>
                      <p className={`text-3xl font-bold mt-1 ${scoreColor(llm.score)}`}>
                        {llm.score}%
                      </p>
                      <p className="text-sm text-gray-500 mt-1">
                        {llm.mentionCount}/{report.perQuestion.length} mentions
                      </p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Results Table */}
            <Card>
              <CardHeader>
                <CardTitle>Question-by-Question Results</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[40%]">Question</TableHead>
                      <TableHead>ChatGPT</TableHead>
                      <TableHead>Claude</TableHead>
                      <TableHead>Gemini</TableHead>
                      <TableHead>Perplexity</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.perQuestion.map((q, i) => (
                      <Collapsible key={i} asChild>
                        <>
                          <CollapsibleTrigger asChild>
                            <TableRow className="cursor-pointer hover:bg-gray-50">
                              <TableCell>
                                <div>
                                  <span className="text-sm">{q.question}</span>
                                  <Badge variant="outline" className="ml-2 text-xs">
                                    {q.category}
                                  </Badge>
                                </div>
                              </TableCell>
                              {["chatgpt", "claude", "gemini", "perplexity"].map(
                                (provider) => {
                                  const result = q.results.find(
                                    (r) => r.provider === provider
                                  );
                                  return (
                                    <TableCell key={provider}>
                                      {result ? mentionBadge(result.mentionType) : "-"}
                                    </TableCell>
                                  );
                                }
                              )}
                            </TableRow>
                          </CollapsibleTrigger>
                          <CollapsibleContent asChild>
                            <TableRow>
                              <TableCell colSpan={5} className="bg-gray-50 p-0">
                                <div className="grid grid-cols-2 gap-4 p-4">
                                  {q.results.map((r) => (
                                    <div key={r.provider} className="border rounded p-3 bg-white">
                                      <div className="flex items-center gap-2 mb-2">
                                        <span className="font-medium text-sm">
                                          {PROVIDER_LABELS[r.provider] || r.provider}
                                        </span>
                                        {mentionBadge(r.mentionType)}
                                      </div>
                                      <p className="text-xs text-gray-600 max-h-32 overflow-y-auto whitespace-pre-wrap">
                                        {r.answer || "No response"}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </TableCell>
                            </TableRow>
                          </CollapsibleContent>
                        </>
                      </Collapsible>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* Competitors */}
            {report.competitors.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Competitors Mentioned Instead</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {report.competitors.map((c) => (
                      <Badge key={c.name} variant="secondary" className="text-sm py-1 px-3">
                        {c.name} ({c.mentionCount})
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Recommendations */}
            {report.recommendations.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Recommendations to Improve GEO</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-3">
                    {report.recommendations.map((rec, i) => (
                      <li key={i} className="flex gap-3 text-sm">
                        <span className="shrink-0 w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-medium">
                          {i + 1}
                        </span>
                        <span className="text-gray-700">{rec}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add app/page.tsx app/layout.tsx
git commit -m "feat: add complete UI with progress streaming and report display"
```

---

### Task 9: Integration & Testing

- [ ] **Step 1: Fill in API keys in `.env.local`**

Open `.env.local` and add real API keys for all 4 providers.

- [ ] **Step 2: Start the dev server and verify the full flow**

```bash
npm run dev
```

1. Open `http://localhost:3000`
2. Paste a URL (e.g., `https://linear.app`)
3. Click "Generate Report"
4. Verify:
   - Progress stepper advances through phases
   - Questions appear in real-time
   - Green/red dots show as LLMs respond
   - Final report renders with score, breakdown, competitors, and recommendations
   - Clicking a question row expands to show full LLM responses

- [ ] **Step 3: Test edge cases**

1. Empty URL -> button should be disabled
2. Invalid URL (e.g., `not-a-url`) -> should show error
3. URL that blocks crawlers -> should show error about no pages crawled

- [ ] **Step 4: Fix any issues found during testing**

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "feat: GEO report tool complete and tested"
```
