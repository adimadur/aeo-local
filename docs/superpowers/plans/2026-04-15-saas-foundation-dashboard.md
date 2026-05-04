# GEO Report SaaS — Foundation + Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the single-use GEO report tool into a multi-user SaaS with Clerk auth, Prisma/Neon database, sidebar dashboard layout, brand onboarding, analytics charts, and report history.

**Architecture:** Next.js App Router with route groups: `(marketing)` for public pages, `(dashboard)` for authenticated pages with sidebar. Clerk handles auth + user sync via webhook. Prisma + Neon PostgreSQL stores users, brands, and reports. Recharts powers analytics. The existing GEO pipeline is reused as-is, with reports saved to DB after completion.

**Tech Stack:** Next.js 16, Clerk, Prisma, Neon PostgreSQL, Recharts, shadcn/ui, Tailwind CSS, Geist font

---

## File Map

| File | Responsibility |
|------|---------------|
| `prisma/schema.prisma` | Database schema (User, Brand, Report) |
| `lib/db.ts` | Prisma client singleton |
| `middleware.ts` | Clerk auth middleware (protect dashboard routes) |
| `app/layout.tsx` | Root layout with ClerkProvider |
| `app/(marketing)/layout.tsx` | Public pages layout (no sidebar) |
| `app/(marketing)/page.tsx` | Landing page |
| `app/sign-in/[[...sign-in]]/page.tsx` | Clerk sign-in page |
| `app/sign-up/[[...sign-up]]/page.tsx` | Clerk sign-up page |
| `app/onboarding/page.tsx` | Brand onboarding flow |
| `app/(dashboard)/layout.tsx` | Dashboard layout with sidebar |
| `components/sidebar.tsx` | Sidebar navigation component |
| `components/brand-switcher.tsx` | Brand dropdown selector |
| `app/(dashboard)/dashboard/[brandId]/page.tsx` | Overview dashboard |
| `components/dashboard/metric-card.tsx` | Metric card with delta |
| `components/dashboard/score-chart.tsx` | Visibility score area chart |
| `components/dashboard/competitor-table.tsx` | Competitor ranking table |
| `components/dashboard/recent-reports.tsx` | Recent reports table |
| `app/(dashboard)/dashboard/[brandId]/insights/page.tsx` | Answer Engine Insights |
| `app/(dashboard)/dashboard/[brandId]/prompts/page.tsx` | Prompt Volumes |
| `app/(dashboard)/dashboard/[brandId]/sentiment/page.tsx` | Sentiment analysis |
| `app/(dashboard)/dashboard/[brandId]/citations/page.tsx` | Citation tracking |
| `app/(dashboard)/dashboard/[brandId]/new-report/page.tsx` | Run new report |
| `app/(dashboard)/dashboard/[brandId]/reports/page.tsx` | Report history |
| `app/(dashboard)/dashboard/[brandId]/reports/[reportId]/page.tsx` | Report detail |
| `app/api/webhooks/clerk/route.ts` | Clerk webhook for user sync |
| `app/api/brands/route.ts` | Brand CRUD API |
| `app/api/report/route.ts` | Existing SSE pipeline (modified to save to DB) |

---

### Task 1: Install Dependencies + Prisma Setup

**Files:**
- Create: `prisma/schema.prisma`, `lib/db.ts`, `.env` (DATABASE_URL)

- [ ] **Step 1: Install packages**

```bash
npm install @clerk/nextjs prisma @prisma/client recharts
npx prisma init
```

- [ ] **Step 2: Create Prisma schema**

Replace `prisma/schema.prisma`:

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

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
  sentiment       Json
  perLLM          Json
  perQuestion     Json
  competitors     Json
  recommendations Json
  createdAt       DateTime @default(now())

  @@index([brandId, createdAt])
}
```

- [ ] **Step 3: Create Prisma client singleton**

Create `lib/db.ts`:

```typescript
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

export const prisma = globalForPrisma.prisma || new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
```

- [ ] **Step 4: Add DATABASE_URL to .env.local**

Add the Neon connection string to `.env.local`. The user needs to create a Neon database and paste the URL. For now, add a placeholder:

```
DATABASE_URL="postgresql://user:pass@ep-xxx.us-east-2.aws.neon.tech/neondb?sslmode=require"
```

- [ ] **Step 5: Push schema to database**

```bash
npx prisma db push
npx prisma generate
```

- [ ] **Step 6: Commit**

```bash
git add prisma/ lib/db.ts
git commit -m "feat: add Prisma schema with User, Brand, Report models"
```

---

### Task 2: Clerk Authentication Setup

**Files:**
- Create: `middleware.ts`, `app/sign-in/[[...sign-in]]/page.tsx`, `app/sign-up/[[...sign-up]]/page.tsx`, `app/api/webhooks/clerk/route.ts`
- Modify: `app/layout.tsx`, `.env.local`

- [ ] **Step 1: Add Clerk env vars to .env.local**

The user needs to create a Clerk app at clerk.com and get these keys:

```
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
CLERK_WEBHOOK_SECRET=whsec_...
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/onboarding
NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/onboarding
```

- [ ] **Step 2: Wrap root layout with ClerkProvider**

Modify `app/layout.tsx`:

```tsx
import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "codepup.ai — GEO Analytics",
  description: "Track your brand's visibility across AI chatbots",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ClerkProvider>
      <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
        <body className="font-sans antialiased">{children}</body>
      </html>
    </ClerkProvider>
  );
}
```

- [ ] **Step 3: Create Clerk middleware**

Create `middleware.ts` at project root:

```typescript
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isProtectedRoute = createRouteMatcher([
  "/dashboard(.*)",
  "/onboarding(.*)",
]);

export default clerkMiddleware(async (auth, req) => {
  if (isProtectedRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
```

- [ ] **Step 4: Create sign-in page**

Create `app/sign-in/[[...sign-in]]/page.tsx`:

```tsx
import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-zinc-50">
      <SignIn />
    </div>
  );
}
```

- [ ] **Step 5: Create sign-up page**

Create `app/sign-up/[[...sign-up]]/page.tsx`:

```tsx
import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-zinc-50">
      <SignUp />
    </div>
  );
}
```

- [ ] **Step 6: Create Clerk webhook for user sync**

Create `app/api/webhooks/clerk/route.ts`:

```typescript
import { Webhook } from "svix";
import { headers } from "next/headers";
import { WebhookEvent } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";

export async function POST(req: Request) {
  const WEBHOOK_SECRET = process.env.CLERK_WEBHOOK_SECRET;
  if (!WEBHOOK_SECRET) {
    return new Response("Missing webhook secret", { status: 500 });
  }

  const headerPayload = await headers();
  const svix_id = headerPayload.get("svix-id");
  const svix_timestamp = headerPayload.get("svix-timestamp");
  const svix_signature = headerPayload.get("svix-signature");

  if (!svix_id || !svix_timestamp || !svix_signature) {
    return new Response("Missing svix headers", { status: 400 });
  }

  const payload = await req.json();
  const body = JSON.stringify(payload);

  const wh = new Webhook(WEBHOOK_SECRET);
  let evt: WebhookEvent;

  try {
    evt = wh.verify(body, {
      "svix-id": svix_id,
      "svix-timestamp": svix_timestamp,
      "svix-signature": svix_signature,
    }) as WebhookEvent;
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  if (evt.type === "user.created" || evt.type === "user.updated") {
    const { id, email_addresses, first_name, last_name } = evt.data;
    const email = email_addresses[0]?.email_address;
    if (!email) return new Response("No email", { status: 400 });

    await prisma.user.upsert({
      where: { clerkId: id },
      update: {
        email,
        name: [first_name, last_name].filter(Boolean).join(" ") || null,
      },
      create: {
        clerkId: id,
        email,
        name: [first_name, last_name].filter(Boolean).join(" ") || null,
      },
    });
  }

  if (evt.type === "user.deleted") {
    const { id } = evt.data;
    if (id) {
      await prisma.user.delete({ where: { clerkId: id } }).catch(() => {});
    }
  }

  return new Response("OK", { status: 200 });
}
```

- [ ] **Step 7: Install svix for webhook verification**

```bash
npm install svix
```

- [ ] **Step 8: Commit**

```bash
git add middleware.ts app/layout.tsx app/sign-in/ app/sign-up/ app/api/webhooks/
git commit -m "feat: add Clerk auth with sign-in, sign-up, and user sync webhook"
```

---

### Task 3: App Layout Restructure (Route Groups)

**Files:**
- Create: `app/(marketing)/layout.tsx`, `app/(marketing)/page.tsx`
- Move: existing `app/page.tsx` content into marketing landing page
- Create: `app/(dashboard)/layout.tsx`

- [ ] **Step 1: Create marketing layout**

Create `app/(marketing)/layout.tsx`:

```tsx
export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
```

- [ ] **Step 2: Create landing page**

Create `app/(marketing)/page.tsx` — a simple landing page that links to sign-up:

```tsx
import Link from "next/link";

export default function LandingPage() {
  return (
    <main className="min-h-[100dvh] bg-zinc-50/80">
      <div className="mx-auto max-w-[1120px] px-6 py-16 md:py-24">
        <nav className="flex items-center justify-between mb-20">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-sm font-bold text-white">
              C
            </div>
            <span className="text-base font-semibold text-zinc-900 tracking-tight">
              codepup.ai
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/sign-in"
              className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-900"
            >
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98]"
            >
              Get started
            </Link>
          </div>
        </nav>

        <div className="max-w-2xl">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-400 mb-4">
            Generative Engine Optimization
          </p>
          <h1 className="text-5xl md:text-6xl font-bold tracking-tight text-zinc-900 leading-[1.05] mb-6">
            Track your brand across AI search engines
          </h1>
          <p className="text-lg text-zinc-500 mb-10 max-w-[48ch] leading-relaxed">
            Monitor how ChatGPT, Gemini, and Perplexity mention your brand.
            Get actionable insights to improve your AI visibility.
          </p>
          <Link
            href="/sign-up"
            className="inline-flex items-center rounded-xl bg-zinc-900 px-6 py-3 text-base font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98]"
          >
            Start analyzing your brand
          </Link>
        </div>
      </div>
    </main>
  );
}
```

- [ ] **Step 3: Remove old app/page.tsx**

Delete the old `app/page.tsx` (the single-use report tool). Its functionality will be rebuilt inside the dashboard at `/dashboard/[brandId]/new-report/page.tsx` in Task 7.

```bash
rm app/page.tsx
```

- [ ] **Step 4: Commit**

```bash
git add app/
git commit -m "feat: restructure routes with marketing and dashboard groups"
```

---

### Task 4: Sidebar + Dashboard Layout

**Files:**
- Create: `components/sidebar.tsx`, `components/brand-switcher.tsx`, `app/(dashboard)/layout.tsx`
- Install: shadcn sidebar component

- [ ] **Step 1: Install additional shadcn components**

```bash
npx shadcn@latest add sidebar separator dropdown-menu avatar sheet tooltip
```

- [ ] **Step 2: Create brand switcher component**

Create `components/brand-switcher.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

interface Brand {
  id: string;
  name: string;
  domain: string;
}

export function BrandSwitcher({
  brands,
  activeBrandId,
}: {
  brands: Brand[];
  activeBrandId?: string;
}) {
  const router = useRouter();
  const activeBrand = brands.find((b) => b.id === activeBrandId) || brands[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-100">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white">
          {activeBrand?.name?.charAt(0)?.toUpperCase() || "?"}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-zinc-800">
            {activeBrand?.name || "Select brand"}
          </p>
          <p className="truncate text-xs text-zinc-400">
            {activeBrand?.domain || ""}
          </p>
        </div>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-zinc-400">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[240px]">
        {brands.map((brand) => (
          <DropdownMenuItem
            key={brand.id}
            onClick={() => router.push(`/dashboard/${brand.id}`)}
            className="flex items-center gap-3 py-2"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-xs font-bold text-zinc-600">
              {brand.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{brand.name}</p>
              <p className="truncate text-xs text-zinc-400">{brand.domain}</p>
            </div>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => router.push("/onboarding")}
          className="text-sm text-zinc-500"
        >
          + Add new brand
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
```

- [ ] **Step 3: Create sidebar component**

Create `components/sidebar.tsx`:

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { BrandSwitcher } from "./brand-switcher";

interface Brand {
  id: string;
  name: string;
  domain: string;
}

const NAV_SECTIONS = (brandId: string) => [
  {
    label: "Analytics",
    items: [
      { name: "Overview", href: `/dashboard/${brandId}`, icon: "grid" },
      { name: "Answer Engine Insights", href: `/dashboard/${brandId}/insights`, icon: "zap" },
      { name: "Prompt Volumes", href: `/dashboard/${brandId}/prompts`, icon: "message" },
      { name: "Sentiment", href: `/dashboard/${brandId}/sentiment`, icon: "heart" },
      { name: "Citations", href: `/dashboard/${brandId}/citations`, icon: "link" },
    ],
  },
  {
    label: "Action",
    items: [
      { name: "New Report", href: `/dashboard/${brandId}/new-report`, icon: "plus" },
    ],
  },
  {
    label: "Reports",
    items: [
      { name: "Report History", href: `/dashboard/${brandId}/reports`, icon: "file" },
    ],
  },
];

const ICONS: Record<string, React.ReactNode> = {
  grid: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>,
  zap: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>,
  message: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  heart: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>,
  link: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>,
  plus: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>,
  file: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>,
};

export function AppSidebar({
  brands,
  activeBrandId,
}: {
  brands: Brand[];
  activeBrandId?: string;
}) {
  const pathname = usePathname();
  const brandId = activeBrandId || brands[0]?.id || "";

  return (
    <aside className="flex h-[100dvh] w-[260px] shrink-0 flex-col border-r border-zinc-200/80 bg-white">
      {/* Logo */}
      <div className="flex items-center gap-2 px-5 pt-5 pb-3">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white">
          C
        </div>
        <span className="text-sm font-semibold text-zinc-900 tracking-tight">
          codepup.ai
        </span>
      </div>

      {/* Brand switcher */}
      <div className="px-3 pb-4">
        <BrandSwitcher brands={brands} activeBrandId={brandId} />
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3">
        {NAV_SECTIONS(brandId).map((section) => (
          <div key={section.label} className="mb-4">
            <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.15em] text-zinc-400">
              {section.label}
            </p>
            {section.items.map((item) => {
              const isActive =
                item.href === `/dashboard/${brandId}`
                  ? pathname === item.href
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                    isActive
                      ? "bg-zinc-100 font-medium text-zinc-900"
                      : "text-zinc-500 hover:bg-zinc-50 hover:text-zinc-700"
                  }`}
                >
                  <span className={isActive ? "text-zinc-700" : "text-zinc-400"}>
                    {ICONS[item.icon]}
                  </span>
                  {item.name}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* User button */}
      <div className="border-t border-zinc-200/80 p-4">
        <UserButton
          afterSignOutUrl="/"
          appearance={{
            elements: { avatarBox: "h-8 w-8" },
          }}
        />
      </div>
    </aside>
  );
}
```

- [ ] **Step 4: Create dashboard layout**

Create `app/(dashboard)/layout.tsx`:

```tsx
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { AppSidebar } from "@/components/sidebar";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  // Get or create user
  let user = await prisma.user.findUnique({ where: { clerkId: userId } });
  if (!user) {
    // User hasn't been synced via webhook yet — create them
    const clerkUser = await fetch(`https://api.clerk.com/v1/users/${userId}`, {
      headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` },
    }).then((r) => r.json());

    user = await prisma.user.upsert({
      where: { clerkId: userId },
      update: {},
      create: {
        clerkId: userId,
        email: clerkUser.email_addresses?.[0]?.email_address || "",
        name: [clerkUser.first_name, clerkUser.last_name].filter(Boolean).join(" ") || null,
      },
    });
  }

  const brands = await prisma.brand.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
  });

  // If no brands, redirect to onboarding
  if (brands.length === 0) {
    redirect("/onboarding");
  }

  return (
    <div className="flex min-h-[100dvh] bg-zinc-50/80">
      <AppSidebar
        brands={brands.map((b) => ({ id: b.id, name: b.name, domain: b.domain }))}
      />
      <main className="flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}
```

- [ ] **Step 5: Create a placeholder dashboard page**

Create `app/(dashboard)/dashboard/[brandId]/page.tsx`:

```tsx
export default async function DashboardPage({
  params,
}: {
  params: Promise<{ brandId: string }>;
}) {
  const { brandId } = await params;
  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold text-zinc-900">Dashboard</h1>
      <p className="text-zinc-500 mt-2">Brand: {brandId}</p>
    </div>
  );
}
```

- [ ] **Step 6: Verify dev server compiles and sign-in works**

```bash
npm run dev
```

Visit `http://localhost:3000` → landing page. Click "Sign in" → Clerk form. After sign-in → redirect to onboarding (since no brands).

- [ ] **Step 7: Commit**

```bash
git add components/sidebar.tsx components/brand-switcher.tsx app/(dashboard)/
git commit -m "feat: add dashboard layout with sidebar navigation"
```

---

### Task 5: Brand Onboarding + API

**Files:**
- Create: `app/onboarding/page.tsx`, `app/api/brands/route.ts`

- [ ] **Step 1: Create brands API route**

Create `app/api/brands/route.ts`:

```typescript
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import { crawlSite, buildSiteProfile } from "@/lib/crawler";

export async function GET() {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const user = await prisma.user.findUnique({ where: { clerkId: userId } });
  if (!user) return Response.json({ error: "User not found" }, { status: 404 });

  const brands = await prisma.brand.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
  });

  return Response.json(brands);
}

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const user = await prisma.user.findUnique({ where: { clerkId: userId } });
  if (!user) return Response.json({ error: "User not found" }, { status: 404 });

  const { url } = await req.json();
  if (!url) return Response.json({ error: "URL required" }, { status: 400 });

  // Crawl homepage to detect brand info
  const pages = await crawlSite(url, 1);
  if (pages.length === 0) {
    return Response.json({ error: "Could not crawl this URL" }, { status: 400 });
  }

  const profile = buildSiteProfile(url, pages);

  const brand = await prisma.brand.upsert({
    where: {
      userId_domain: { userId: user.id, domain: profile.domain },
    },
    update: { name: profile.siteName, description: profile.description },
    create: {
      userId: user.id,
      url: profile.url,
      domain: profile.domain,
      name: profile.siteName,
      description: profile.description,
    },
  });

  return Response.json(brand);
}
```

- [ ] **Step 2: Create onboarding page**

Create `app/onboarding/page.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function OnboardingPage() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit() {
    if (!url) return;
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/brands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to add brand");
      }

      const brand = await res.json();
      // Redirect to run first report
      router.push(`/dashboard/${brand.id}/new-report`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-zinc-50/80">
      <div className="w-full max-w-md px-6">
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-8">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-sm font-bold text-white">
              C
            </div>
            <span className="text-base font-semibold text-zinc-900">
              codepup.ai
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 mb-2">
            Add your brand
          </h1>
          <p className="text-sm text-zinc-500">
            Enter your website URL. We&apos;ll analyze how it appears across AI
            chatbots.
          </p>
        </div>

        <div className="space-y-4">
          <Input
            type="url"
            placeholder="https://example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={loading}
            className="h-12 text-base"
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSubmit();
            }}
          />
          {error && (
            <p className="text-sm text-rose-500">{error}</p>
          )}
          <Button
            onClick={handleSubmit}
            disabled={!url || loading}
            className="w-full h-12 rounded-xl bg-zinc-900 text-base font-medium"
          >
            {loading ? "Analyzing..." : "Continue"}
          </Button>
        </div>
      </div>
    </main>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add app/onboarding/ app/api/brands/
git commit -m "feat: add brand onboarding flow and brands API"
```

---

### Task 6: Modify Report Pipeline to Save to DB

**Files:**
- Modify: `app/api/report/route.ts`

- [ ] **Step 1: Update the SSE report endpoint to accept brandId and save to DB**

Read the current `app/api/report/route.ts`, then add `brandId` handling and Prisma save. The key changes:

1. Accept `brandId` in the request body
2. After the pipeline completes and before sending the final `report` SSE event, save the report to the database
3. Include the saved report `id` in the SSE event

Add these imports at the top:
```typescript
import { prisma } from "@/lib/db";
```

After the line `const report = await analyzeReport(...)`, add:
```typescript
        // Save report to database if brandId provided
        let savedReportId: string | undefined;
        if (brandId) {
          const savedReport = await prisma.report.create({
            data: {
              brandId,
              overallScore: report.overallScore,
              mentionRate: report.mentionRate,
              citationRate: report.citationRate,
              avgPosition: report.avgMentionPosition,
              sentiment: report.sentimentBreakdown,
              perLLM: report.perLLM,
              perQuestion: report.perQuestion,
              competitors: report.competitors,
              recommendations: report.recommendations,
            },
          });
          savedReportId = savedReport.id;
        }
```

Modify the final send to include the report ID:
```typescript
        send({ type: "report", data: { ...report, id: savedReportId } });
```

Also update the request parsing at the top to extract brandId:
```typescript
  const { url, brandId } = await request.json();
```

- [ ] **Step 2: Commit**

```bash
git add app/api/report/route.ts
git commit -m "feat: save reports to database after pipeline completion"
```

---

### Task 7: New Report Page (inside dashboard)

**Files:**
- Create: `app/(dashboard)/dashboard/[brandId]/new-report/page.tsx`

- [ ] **Step 1: Create the new report page**

This page reuses the SSE streaming logic from the old `app/page.tsx` but is now inside the dashboard and sends `brandId` with the request. Create `app/(dashboard)/dashboard/[brandId]/new-report/page.tsx`:

This should be a client component that:
1. Fetches the brand info
2. Has a "Start Analysis" button
3. Streams SSE progress (reuse the progress stepper UI from the old page)
4. On completion, redirects to `/dashboard/[brandId]/reports/[reportId]`

Use the same SSE streaming pattern, progress stepper, and live question display from the old `app/page.tsx`. The key difference: POST to `/api/report` with `{ url: brand.url, brandId }` instead of just `{ url }`.

- [ ] **Step 2: Commit**

```bash
git add app/(dashboard)/dashboard/
git commit -m "feat: add new report page inside dashboard"
```

---

### Task 8: Overview Dashboard with Charts

**Files:**
- Create: `components/dashboard/metric-card.tsx`, `components/dashboard/score-chart.tsx`, `components/dashboard/competitor-table.tsx`, `components/dashboard/recent-reports.tsx`
- Modify: `app/(dashboard)/dashboard/[brandId]/page.tsx`

- [ ] **Step 1: Create metric card component**

Create `components/dashboard/metric-card.tsx`:

```tsx
interface MetricCardProps {
  label: string;
  value: string;
  delta?: number; // percentage change
  sub: string;
}

export function MetricCard({ label, value, delta, sub }: MetricCardProps) {
  return (
    <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 transition-all duration-200 hover:shadow-[0_4px_20px_-8px_rgba(0,0,0,0.06)]">
      <p className="text-xs font-medium text-zinc-400 mb-2">{label}</p>
      <div className="flex items-baseline gap-2">
        <p className="font-mono text-3xl font-bold tracking-tighter text-zinc-900">
          {value}
        </p>
        {delta !== undefined && delta !== 0 && (
          <span
            className={`text-sm font-semibold ${delta > 0 ? "text-emerald-600" : "text-rose-500"}`}
          >
            {delta > 0 ? "+" : ""}
            {delta.toFixed(1)}%
          </span>
        )}
      </div>
      <p className="text-xs text-zinc-400 mt-1">{sub}</p>
    </div>
  );
}
```

- [ ] **Step 2: Create score chart component**

Create `components/dashboard/score-chart.tsx`:

```tsx
"use client";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

interface DataPoint {
  date: string;
  score: number;
}

export function ScoreChart({ data }: { data: DataPoint[] }) {
  return (
    <div className="rounded-2xl border border-zinc-200/80 bg-white p-6">
      <p className="text-sm font-semibold text-zinc-800 mb-1">
        Visibility Score
      </p>
      <p className="text-xs text-zinc-400 mb-6">
        How often your brand appears in AI responses
      </p>
      <ResponsiveContainer width="100%" height={280}>
        <AreaChart data={data}>
          <defs>
            <linearGradient id="scoreGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#059669" stopOpacity={0.15} />
              <stop offset="95%" stopColor="#059669" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11, fill: "#a1a1aa" }}
            tickLine={false}
            axisLine={{ stroke: "#e4e4e7" }}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "#a1a1aa" }}
            tickLine={false}
            axisLine={false}
            domain={[0, 100]}
            tickFormatter={(v) => `${v}%`}
          />
          <Tooltip
            contentStyle={{
              borderRadius: "12px",
              border: "1px solid #e4e4e7",
              fontSize: "12px",
              boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
            }}
            formatter={(value: number) => [`${value}%`, "Score"]}
          />
          <Area
            type="monotone"
            dataKey="score"
            stroke="#059669"
            strokeWidth={2}
            fill="url(#scoreGradient)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
```

- [ ] **Step 3: Create competitor table component**

Create `components/dashboard/competitor-table.tsx`:

```tsx
interface Competitor {
  name: string;
  mentionCount: number;
  citationCount: number;
}

export function CompetitorTable({
  competitors,
  brandName,
  brandScore,
}: {
  competitors: Competitor[];
  brandName: string;
  brandScore: number;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200/80 bg-white p-6">
      <p className="text-sm font-semibold text-zinc-800 mb-1">
        Competitor Ranking
      </p>
      <p className="text-xs text-zinc-400 mb-4">Share of voice comparison</p>
      <div className="space-y-2">
        <div className="flex items-center gap-3 rounded-xl bg-emerald-50 px-4 py-3 border border-emerald-200">
          <span className="font-mono text-xs font-bold text-emerald-700 w-5">
            -
          </span>
          <span className="flex-1 text-sm font-semibold text-emerald-800">
            {brandName}
          </span>
          <span className="font-mono text-sm font-bold text-emerald-700">
            {brandScore}%
          </span>
        </div>
        {competitors.slice(0, 5).map((c, i) => (
          <div
            key={c.name}
            className="flex items-center gap-3 rounded-xl px-4 py-3 transition-colors hover:bg-zinc-50"
          >
            <span className="font-mono text-xs text-zinc-400 w-5">
              {i + 1}
            </span>
            <span className="flex-1 text-sm text-zinc-700">{c.name}</span>
            <span className="font-mono text-sm text-zinc-500">
              {c.mentionCount} mentions
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Create recent reports table**

Create `components/dashboard/recent-reports.tsx`:

```tsx
import Link from "next/link";

interface ReportSummary {
  id: string;
  createdAt: string;
  overallScore: number;
  mentionRate: number;
  citationRate: number;
}

export function RecentReports({
  reports,
  brandId,
}: {
  reports: ReportSummary[];
  brandId: string;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200/80 bg-white p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="text-sm font-semibold text-zinc-800">Recent Reports</p>
          <p className="text-xs text-zinc-400">Latest analysis results</p>
        </div>
        <Link
          href={`/dashboard/${brandId}/reports`}
          className="text-xs font-medium text-zinc-500 hover:text-zinc-700 transition-colors"
        >
          View all
        </Link>
      </div>
      <table className="w-full">
        <thead>
          <tr className="border-b border-zinc-100">
            <th className="pb-2 text-left text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Date
            </th>
            <th className="pb-2 text-center text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Score
            </th>
            <th className="pb-2 text-center text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Mentions
            </th>
            <th className="pb-2 text-center text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Citations
            </th>
            <th className="pb-2 text-right text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Action
            </th>
          </tr>
        </thead>
        <tbody>
          {reports.map((r) => (
            <tr
              key={r.id}
              className="border-b border-zinc-50 hover:bg-zinc-50/50 transition-colors"
            >
              <td className="py-3 text-sm text-zinc-600">
                {new Date(r.createdAt).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </td>
              <td className="py-3 text-center">
                <span
                  className={`font-mono text-sm font-bold ${
                    r.overallScore >= 60
                      ? "text-emerald-600"
                      : r.overallScore >= 30
                        ? "text-amber-600"
                        : "text-rose-500"
                  }`}
                >
                  {r.overallScore}%
                </span>
              </td>
              <td className="py-3 text-center font-mono text-sm text-zinc-600">
                {r.mentionRate}%
              </td>
              <td className="py-3 text-center font-mono text-sm text-zinc-600">
                {r.citationRate}%
              </td>
              <td className="py-3 text-right">
                <Link
                  href={`/dashboard/${brandId}/reports/${r.id}`}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-900 transition-colors"
                >
                  View
                </Link>
              </td>
            </tr>
          ))}
          {reports.length === 0 && (
            <tr>
              <td colSpan={5} className="py-8 text-center text-sm text-zinc-400">
                No reports yet. Run your first analysis.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 5: Wire up the overview dashboard page**

Replace `app/(dashboard)/dashboard/[brandId]/page.tsx`:

```tsx
import { prisma } from "@/lib/db";
import { notFound } from "next/navigation";
import Link from "next/link";
import { MetricCard } from "@/components/dashboard/metric-card";
import { ScoreChart } from "@/components/dashboard/score-chart";
import { CompetitorTable } from "@/components/dashboard/competitor-table";
import { RecentReports } from "@/components/dashboard/recent-reports";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ brandId: string }>;
}) {
  const { brandId } = await params;

  const brand = await prisma.brand.findUnique({ where: { id: brandId } });
  if (!brand) notFound();

  const reports = await prisma.report.findMany({
    where: { brandId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  const latest = reports[0];
  const previous = reports[1];

  // Chart data (oldest first)
  const chartData = [...reports].reverse().map((r) => ({
    date: new Date(r.createdAt).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    score: r.overallScore,
  }));

  // Deltas
  const scoreDelta = latest && previous ? latest.overallScore - previous.overallScore : 0;
  const mentionDelta = latest && previous ? latest.mentionRate - previous.mentionRate : 0;
  const citationDelta = latest && previous ? latest.citationRate - previous.citationRate : 0;

  const latestCompetitors = (latest?.competitors as any[]) || [];
  const sentiment = (latest?.sentiment as { positive: number; neutral: number; negative: number }) || {
    positive: 0,
    neutral: 0,
    negative: 0,
  };

  return (
    <div className="p-8 max-w-[1200px]">
      {/* Top bar */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
            {brand.name}
          </h1>
          <p className="text-sm text-zinc-400 font-mono">{brand.domain}</p>
        </div>
        <Link
          href={`/dashboard/${brandId}/new-report`}
          className="inline-flex items-center rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98]"
        >
          Run New Report
        </Link>
      </div>

      {/* Metrics row */}
      <div className="grid grid-cols-4 gap-4 mb-8">
        <MetricCard
          label="Visibility Score"
          value={latest ? `${latest.overallScore}%` : "—"}
          delta={scoreDelta}
          sub="from last report"
        />
        <MetricCard
          label="Mention Rate"
          value={latest ? `${latest.mentionRate}%` : "—"}
          delta={mentionDelta}
          sub="queries with mentions"
        />
        <MetricCard
          label="Citation Rate"
          value={latest ? `${latest.citationRate}%` : "—"}
          delta={citationDelta}
          sub="mentions with links"
        />
        <MetricCard
          label="Sentiment"
          value={`${sentiment.positive} / ${sentiment.neutral} / ${sentiment.negative}`}
          sub="pos / neu / neg"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-5 gap-6 mb-8">
        <div className="col-span-3">
          <ScoreChart data={chartData} />
        </div>
        <div className="col-span-2">
          <CompetitorTable
            competitors={latestCompetitors}
            brandName={brand.name}
            brandScore={latest?.overallScore ?? 0}
          />
        </div>
      </div>

      {/* Recent reports */}
      <RecentReports
        reports={reports.slice(0, 5).map((r) => ({
          id: r.id,
          createdAt: r.createdAt.toISOString(),
          overallScore: r.overallScore,
          mentionRate: r.mentionRate,
          citationRate: r.citationRate,
        }))}
        brandId={brandId}
      />
    </div>
  );
}
```

- [ ] **Step 6: Commit**

```bash
git add components/dashboard/ app/(dashboard)/dashboard/
git commit -m "feat: add overview dashboard with metrics, charts, and reports table"
```

---

### Task 9: Report History + Detail Pages

**Files:**
- Create: `app/(dashboard)/dashboard/[brandId]/reports/page.tsx`, `app/(dashboard)/dashboard/[brandId]/reports/[reportId]/page.tsx`

- [ ] **Step 1: Create report history page**

Create `app/(dashboard)/dashboard/[brandId]/reports/page.tsx` — a full-page table of all reports for this brand with date, score, mention rate, citation rate, and a link to each report.

- [ ] **Step 2: Create report detail page**

Create `app/(dashboard)/dashboard/[brandId]/reports/[reportId]/page.tsx` — loads the report from the database and renders the full report view (score card, LLM breakdown, question table, competitors, recommendations, PDF export). Reuse the report rendering components from the original `page.tsx` as a client component.

- [ ] **Step 3: Commit**

```bash
git add app/(dashboard)/dashboard/
git commit -m "feat: add report history and detail pages"
```

---

### Task 10: Analytics Sub-Pages

**Files:**
- Create: `app/(dashboard)/dashboard/[brandId]/insights/page.tsx`
- Create: `app/(dashboard)/dashboard/[brandId]/prompts/page.tsx`
- Create: `app/(dashboard)/dashboard/[brandId]/sentiment/page.tsx`
- Create: `app/(dashboard)/dashboard/[brandId]/citations/page.tsx`

- [ ] **Step 1: Create Answer Engine Insights page**

3 provider cards (ChatGPT, Gemini, Perplexity) with score aggregated from all reports, trend sparkline, mention/citation counts. Data loaded from database.

- [ ] **Step 2: Create Prompt Volumes page**

Table of all questions across all reports. Columns: Question, Category, Mention Rate, Best Provider. Filter by category tabs.

- [ ] **Step 3: Create Sentiment page**

Stacked area chart (positive/neutral/negative over time using Recharts). Per-LLM sentiment bar chart. List of prompts with negative sentiment.

- [ ] **Step 4: Create Citations page**

Citation rate trend line chart. Per-LLM citation bar chart. Citation URL frequency table.

- [ ] **Step 5: Commit**

```bash
git add app/(dashboard)/dashboard/
git commit -m "feat: add analytics sub-pages (insights, prompts, sentiment, citations)"
```

---

### Task 11: Integration Testing

- [ ] **Step 1: Set up Clerk + Neon credentials**

Ensure all env vars are set in `.env.local`:
- `DATABASE_URL` (Neon)
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` + `CLERK_SECRET_KEY`
- `CLERK_WEBHOOK_SECRET`
- All LLM API keys (existing)

- [ ] **Step 2: Run prisma db push**

```bash
npx prisma db push
```

- [ ] **Step 3: Test the full flow**

1. Visit `/` → landing page renders
2. Click "Get started" → Clerk sign-up → create account
3. Redirect to `/onboarding` → paste URL → brand created in DB
4. Redirect to `/dashboard/[brandId]/new-report` → run first report → saved to DB
5. Dashboard at `/dashboard/[brandId]` → metrics, chart, competitors, recent reports all populated
6. Analytics pages → insights, prompts, sentiment, citations render
7. Report history → lists all reports, click to view detail
8. Brand switcher → add another brand via "Add new brand" → onboarding → switch between brands
9. Sign out → sign back in → data persists

- [ ] **Step 4: Final commit**

```bash
git add -A
git commit -m "feat: GEO Report SaaS MVP complete"
```
