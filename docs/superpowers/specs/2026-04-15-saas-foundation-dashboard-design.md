# GEO Report SaaS — Foundation + Dashboard Design Spec

## Context

Converting the existing single-use GEO report tool into a multi-user SaaS platform inspired by Profound (platform.tryprofound.com). This spec covers Sub-projects 1 + 2: authentication, database, sidebar layout, brand onboarding, dashboard with analytics charts, and report history.

The existing GEO pipeline (crawler, question generator, LLM querier, report analyzer) remains unchanged — it becomes a backend service called from the dashboard.

## Tech Stack

- **Framework**: Next.js 16 (App Router, existing)
- **Auth**: Clerk (@clerk/nextjs)
- **Database**: Prisma ORM + Neon PostgreSQL
- **Charts**: Recharts
- **UI**: shadcn/ui + Tailwind CSS (existing) + Geist font (existing)
- **Styling**: taste-skill design principles (existing)

## Database Schema (Prisma)

```prisma
model User {
  id        String   @id @default(cuid())
  clerkId   String   @unique
  email     String   @unique
  name      String?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  brands    Brand[]
}

model Brand {
  id          String   @id @default(cuid())
  userId      String
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  url         String
  domain      String
  name        String
  description String?
  createdAt   DateTime @default(now())
  reports     Report[]

  @@unique([userId, domain])
}

model Report {
  id              String   @id @default(cuid())
  brandId         String
  brand           Brand    @relation(fields: [brandId], references: [id], onDelete: Cascade)
  overallScore    Float
  mentionRate     Float
  citationRate    Float
  avgPosition     String
  sentiment       Json     // {positive: number, neutral: number, negative: number}
  perLLM          Json     // [{provider, score, mentionCount, citationCount, avgPosition}]
  perQuestion     Json     // QuestionResult[]
  competitors     Json     // [{name, mentionCount, citationCount}]
  recommendations Json     // string[]
  createdAt       DateTime @default(now())

  @@index([brandId, createdAt])
}
```

## Route Structure

```
app/
├── (marketing)/
│   ├── page.tsx                        # Landing page (public)
│   └── layout.tsx                      # Marketing layout (no sidebar)
├── sign-in/[[...sign-in]]/page.tsx     # Clerk sign-in
├── sign-up/[[...sign-up]]/page.tsx     # Clerk sign-up
├── onboarding/page.tsx                 # First-time brand setup
├── (dashboard)/
│   ├── layout.tsx                      # Sidebar + topbar layout (protected)
│   └── dashboard/
│       └── [brandId]/
│           ├── page.tsx                # Overview dashboard
│           ├── insights/page.tsx       # Answer Engine Insights
│           ├── prompts/page.tsx        # Prompt Volumes
│           ├── sentiment/page.tsx      # Sentiment analysis
│           ├── citations/page.tsx      # Citation tracking
│           ├── new-report/page.tsx     # Trigger new report
│           └── reports/
│               ├── page.tsx            # Report history list
│               └── [reportId]/page.tsx # Individual report detail
├── api/
│   ├── report/route.ts                 # SSE pipeline (existing, add DB save)
│   ├── brands/route.ts                 # CRUD brands
│   ├── webhooks/clerk/route.ts         # Clerk user sync webhook
│   └── reports/[reportId]/route.ts     # Get report data
```

## Sidebar Navigation

```
[codepup.ai logo]
[Brand Switcher dropdown]

Analytics
  Overview                 → /dashboard/[brandId]
  Answer Engine Insights   → /dashboard/[brandId]/insights
  Prompt Volumes           → /dashboard/[brandId]/prompts
  Sentiment                → /dashboard/[brandId]/sentiment
  Citations                → /dashboard/[brandId]/citations

Action
  New Report               → /dashboard/[brandId]/new-report

Reports
  Report History           → /dashboard/[brandId]/reports

──────────
[Clerk UserButton]
```

Sidebar uses shadcn sidebar component. Collapsible on mobile via hamburger.

## Onboarding Flow

After signup, if user has no brands → redirect to `/onboarding`.

**Step 1 — Add Brand:**
- URL input + "Analyze" button
- On submit: crawl homepage, extract brand name + description
- Show detected info for confirmation

**Step 2 — First Report Running:**
- SSE progress display (reuse existing pipeline UI)
- Shows: Crawling → Generating Questions → Querying LLMs → Analyzing

**Step 3 — Complete:**
- "Your brand is set up!" → redirect to `/dashboard/[brandId]`
- First report is saved to database

## Dashboard — Overview Page

**Top bar:** Brand name, date range selector (7d/30d/all), "Run New Report" button

**Metrics row (4 cards):**
| Card | Value | Delta | Sub |
|------|-------|-------|-----|
| Visibility Score | `72.9%` | `+0.7%` | from last report |
| Mention Rate | `53%` | `+5%` | queries with mentions |
| Citation Rate | `37%` | `-2%` | mentions with links |
| Sentiment | `8/3/1` | — | pos/neu/neg |

Delta is calculated by comparing the latest report to the previous one.

**Charts (2-column grid):**
- **Left:** Visibility Score over time — Recharts AreaChart, data points from all reports for this brand
- **Right:** Competitor Ranking — table showing brand vs competitors by visibility score with delta

**Bottom section:**
- **Share of Voice** — horizontal bar chart comparing mention counts across competitors
- **Recent Reports** — table with columns: Date, Score, Mentions, Citations, Actions (View, PDF)

## Analytics Sub-Pages

**Answer Engine Insights:**
- 3 provider cards (ChatGPT, Gemini, Perplexity) with score, trend sparkline, mention/citation counts
- Response samples with brand highlights
- Data aggregated from all reports

**Prompt Volumes:**
- Table of all questions generated across reports
- Columns: Question, Category, Mention Rate, Best Provider
- Filter by category tabs

**Sentiment:**
- Stacked area chart: positive/neutral/negative over time
- Per-LLM sentiment breakdown (bar chart)
- List of prompts with negative sentiment

**Citations:**
- Citation rate trend line chart
- Per-LLM citation bar chart
- Citation URL frequency table
- Citation position distribution

## Report Detail Page

Reuses existing report UI from current `page.tsx`:
- Score card + key metrics
- LLM breakdown cards
- Question-by-question table with expandable details
- Competitor table
- Recommendations
- Export PDF button

Added: breadcrumb nav, "Compare with previous" toggle.

## API Changes

**Existing `/api/report/route.ts`:**
- Add `brandId` to request body
- After pipeline completes, save `GEOReport` to database via Prisma
- Return the saved report ID in the final SSE event

**New `/api/brands/route.ts`:**
- POST: Create brand (url, auto-detect name/domain)
- GET: List user's brands

**New `/api/webhooks/clerk/route.ts`:**
- Syncs Clerk user creation/update to our User table

**New `/api/reports/[reportId]/route.ts`:**
- GET: Fetch report by ID (with auth check)

## Clerk Integration

- `<ClerkProvider>` wraps the app in root layout
- Middleware protects `/dashboard/*` and `/onboarding` routes
- Webhook syncs Clerk user data to Prisma User model
- `<UserButton>` in sidebar footer for profile/logout

## Design Principles (taste-skill)

- Geist font family (existing)
- Zinc/slate palette, no pure black
- Rounded-2xl cards with diffused shadows
- Recharts with custom zinc/emerald/amber theme
- Hover transitions on all interactive elements
- Monospace for numeric data

## Verification Plan

1. Sign up with Clerk → user created in DB
2. Onboarding: paste URL → crawl + first report → saved to DB → redirect to dashboard
3. Dashboard: score chart shows data point, metrics populate from latest report
4. Run another report → chart shows two data points, deltas calculate correctly
5. Analytics pages: insights, prompts, sentiment, citations all render from aggregated report data
6. Report history: lists all reports, click to view detail, export PDF works
7. Brand switcher: add second brand, switch between them, data is isolated
8. Mobile: sidebar collapses, all pages responsive
