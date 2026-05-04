# GEO (Generative Engine Optimization) Report Tool — Design Spec

## Context

Generative Engine Optimization (GEO) is the practice of optimizing web content to appear in AI chatbot responses (ChatGPT, Claude, Gemini, Perplexity). Unlike traditional SEO which targets search engine rankings, GEO focuses on whether AI models cite or mention a website when users ask relevant questions.

This tool lets you paste a website URL and get a report showing how visible that site is across major LLMs. It crawls the site, generates realistic user questions, queries 4 LLMs, and analyzes whether each response mentions the target site.

## Tech Stack

- **Framework**: Next.js (App Router) — handles UI + API routes
- **Crawler**: Adapted from existing crawler code using `got-scraping`, `cheerio`, `tough-cookie`
- **LLM APIs**: OpenAI (ChatGPT), Anthropic (Claude), Google (Gemini), Perplexity
- **Styling**: Tailwind CSS + shadcn/ui
- **API Keys**: Pre-configured via environment variables (`.env.local`)
- **Persistence**: None — single-use tool, no database

## Architecture

```
[Homepage UI]  →  [API Route: /api/report (SSE)]  →  [Pipeline Engine]
     │                                                      │
     │  streams progress events                             ├── Crawler (crawlSite)
     │  renders report when done                            ├── Question Generator (Claude)
     │                                                      ├── LLM Querier (4 providers, parallel)
     └──────────────────────────────────────────────────────└── Report Analyzer
```

**Pipeline strategy**: Sequential steps (crawl → generate questions → query → analyze). Within each question, the 4 LLM queries run in parallel. Progress is streamed to the UI via Server-Sent Events (SSE).

## Component Details

### 1. Crawler (`lib/crawler.ts`)

Adapted from the reference crawler at `/Users/manmindersingh/Desktop/crawler/server/src/retrieval/crawler.ts`.

**Behavior:**
- Fetches sitemap.xml first for URL discovery
- Falls back to BFS link crawling if no sitemap
- Concurrent fetching (5 pages at a time)
- Stays on the same domain
- Extracts: title, meta description, body text, links, image alt text
- Unhides hidden content (details elements, tab panels, accordions)
- Removes non-content elements (nav, footer, scripts, styles)
- URL normalization (removes UTM params, fragments, trailing slashes)

**Configuration:**
- `maxPages`: 10 (enough for GEO context, keeps it fast)
- Timeout: 15s per page

**Output**: `CrawledPage[]` with `{ url, title, description, text, links }`

**Text chunking**: `chunkText()` utility included for splitting large content (500-token chunks, 50-token overlap).

**Dependencies**: `got-scraping`, `cheerio`, `tough-cookie`

### 2. Question Generator (`lib/question-generator.ts`)

Uses Claude API to generate 10-20 natural language questions from crawled site content.

**Input**: Aggregated site profile — titles, descriptions, and key content from crawled pages (truncated to ~4000 tokens).

**Question categories** (Claude generates a mix):
- **Discovery** (3-4): "What is the best tool for [domain]?", "Recommend a [product category]"
- **Comparison** (3-4): "How does [brand] compare to [competitor]?", "[brand] vs alternatives"
- **Problem-solving** (3-4): "How do I [solve problem the site addresses]?"
- **Informational** (3-4): "What are the features of [product]?", "Is [brand] good for [use case]?"
- **Transactional** (2-3): "Where can I [buy/sign up for] [product]?"

**Prompt strategy**: Provide site content and ask Claude to:
1. Identify the site's industry, product category, and likely competitors
2. Generate diverse questions a real user would ask an AI chatbot
3. Return structured JSON array of questions with their category labels

**Output**: `{ question: string, category: string }[]`

### 3. LLM Querier (`lib/llm-querier.ts`)

Queries all 4 LLMs with each question and collects responses.

| Provider | SDK/API | Model |
|----------|---------|-------|
| ChatGPT | `openai` | `gpt-4o` |
| Claude | `@anthropic-ai/sdk` | `claude-sonnet-4-20250514` |
| Gemini | `@google/generative-ai` | `gemini-2.0-flash` |
| Perplexity | `openai` (compatible) | `sonar` |

**Execution**: For each question, query all 4 LLMs in parallel via `Promise.allSettled`. Handle failures gracefully — if one provider is down, report the others.

**System prompt**: Minimal — "Answer the following question helpfully and thoroughly." We want natural, unguided responses.

**Output per query**: `{ provider: string, question: string, answer: string, latencyMs: number }`

### 4. Report Analyzer (`lib/report-analyzer.ts`)

Analyzes all LLM responses to detect website mentions.

**Detection methods:**
1. **Direct URL match**: Response contains the target domain (case-insensitive)
2. **Brand name match**: Response mentions the site's brand/company name
3. **Contextual mention**: Response describes the site's product/service without naming it. Detected by sending all LLM responses (for a given question) to Claude in a single batch call, asking it to determine if any response contextually references the target site without naming it directly.

**Scoring**:
- Mentioned (direct URL or brand name): **1.0**
- Contextually referenced: **0.5**
- Not mentioned: **0.0**

**Report structure:**
```typescript
interface GEOReport {
  url: string;
  siteName: string;
  overallScore: number;           // 0-100%
  perLLM: {
    provider: string;
    score: number;
    mentionCount: number;
  }[];
  perQuestion: {
    question: string;
    category: string;
    results: {
      provider: string;
      mentioned: boolean;
      mentionType: 'direct' | 'contextual' | 'none';
      answer: string;
      score: number;
    }[];
  }[];
  competitors: {
    name: string;
    mentionCount: number;
  }[];
  recommendations: string[];
}
```

**Overall GEO Score**: `(sum of all scores) / (total questions * 4 LLMs) * 100`

**Competitor detection**: Extract other brand/product names mentioned across all responses, count frequency.

**Recommendations**: Generated by Claude based on the full report data — actionable tips to improve GEO visibility.

### 5. SSE API Route (`app/api/report/route.ts`)

Single POST endpoint that runs the entire pipeline and streams progress.

**SSE event types:**
- `{ type: 'status', phase: 'crawling' | 'generating' | 'querying' | 'analyzing', message: string }`
- `{ type: 'progress', phase: string, current: number, total: number }`
- `{ type: 'question', question: string, category: string }` — as each question is generated
- `{ type: 'result', question: string, provider: string, mentioned: boolean }` — as each LLM responds
- `{ type: 'report', data: GEOReport }` — final report
- `{ type: 'error', message: string }` — if something fails

### 6. UI (`app/page.tsx` + `components/`)

**Homepage**: Clean single-purpose page with URL input and "Generate Report" button.

**Progress display** (during analysis):
- Phase stepper: Crawling → Generating Questions → Querying LLMs → Analyzing
- Real-time updates as SSE events arrive
- Live results table filling in as LLMs respond

**Report display** (after completion):
- **Score card**: Large GEO score (0-100%) with color coding (red <30%, yellow 30-60%, green >60%)
- **LLM breakdown table**: 4 columns (providers), rows per question, cells color-coded by mention status
- **Question details**: Expandable sections showing actual LLM responses with mentions highlighted
- **Competitor section**: Other brands/sites that appear in answers, sorted by frequency
- **Recommendations**: Actionable tips generated by Claude

## File Structure

```
seo-report/
├── app/
│   ├── page.tsx                    # Homepage with URL input + report display
│   ├── layout.tsx                  # Root layout
│   ├── globals.css                 # Global styles
│   └── api/
│       └── report/
│           └── route.ts            # SSE endpoint — runs the pipeline
├── lib/
│   ├── crawler.ts                  # Website crawler (from reference code)
│   ├── question-generator.ts       # Claude-powered question generation
│   ├── llm-querier.ts              # Multi-LLM query engine
│   ├── report-analyzer.ts          # Response analysis + scoring
│   └── types.ts                    # Shared TypeScript types
├── components/
│   ├── url-input.tsx               # URL input form
│   ├── progress-stepper.tsx        # Pipeline progress display
│   ├── report-card.tsx             # Overall score card
│   ├── llm-breakdown.tsx           # Per-LLM results table
│   ├── question-detail.tsx         # Expandable question + responses
│   ├── competitors.tsx             # Competitor mentions section
│   └── recommendations.tsx         # Improvement recommendations
├── .env.local                      # API keys (gitignored)
├── package.json
├── tsconfig.json
├── tailwind.config.ts
└── next.config.ts
```

## Environment Variables

```
OPENAI_API_KEY=...          # For ChatGPT queries
ANTHROPIC_API_KEY=...       # For Claude queries + question generation + analysis
GOOGLE_AI_API_KEY=...       # For Gemini queries
PERPLEXITY_API_KEY=...      # For Perplexity queries
```

## Verification Plan

1. **Unit test**: Crawler extracts correct data from a known HTML page
2. **Unit test**: Question generator returns valid structured questions
3. **Integration test**: Full pipeline with a real URL — verify SSE events stream correctly
4. **Manual test**: Open browser, paste a URL, verify:
   - Progress updates display in real time
   - Report renders with correct scores
   - Expandable question details show highlighted mentions
   - Competitor section populates
   - Recommendations are actionable and specific
5. **Edge cases**: Invalid URL, site that blocks crawlers, LLM API failures
