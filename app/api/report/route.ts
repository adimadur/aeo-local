import { NextRequest } from "next/server";
import {
  crawlSiteV2,
  buildSiteProfile,
  detectBrandAliases,
  aeoToSiteProfile,
  type AEOProfile,
  type CrawlFailureReason,
} from "@/lib/crawler";
import { generateQuestions } from "@/lib/question-generator";
import { queryAllLLMs } from "@/lib/llm-querier";
import { analyzeReport } from "@/lib/report-analyzer";
import { runTechnicalAudit } from "@/lib/technical-audit";
import { pMap } from "@/lib/pmap";
import { logError } from "@/lib/error-log";
import {
  SSEEvent,
  LLMResponse,
  GEOReport,
  QuestionResult,
  TechnicalAudit,
} from "@/lib/types";
import { prisma } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { getBrandAccess, getAuthedUser } from "@/lib/auth-guard";
import { CRAWL_PAGES } from "@/lib/generation-constants";
import { sweepOrphanedRuns } from "@/lib/run-lifecycle";

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  // All report generation is authenticated — prevents anonymous callers from
  // burning LLM / crawler spend and from targeting arbitrary brand IDs.
  const authedUser = await getAuthedUser();
  if (!authedUser) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { url, brandId, continueReportId } = await request.json();

  if (!url) {
    return Response.json({ error: "URL is required" }, { status: 400 });
  }

  try {
    new URL(url);
  } catch {
    return Response.json({ error: "Invalid URL" }, { status: 400 });
  }

  // Authorize the brand and load it.
  let brandForRun: Awaited<ReturnType<typeof getBrandAccess>> = null;
  if (brandId) {
    brandForRun = await getBrandAccess(brandId);
    if (!brandForRun) {
      return Response.json({ error: "Brand not found" }, { status: 404 });
    }
  }

  // Continuation mode: load + validate the partial report we're resuming.
  let existingPartial: Awaited<
    ReturnType<typeof prisma.report.findFirst>
  > = null;
  if (continueReportId) {
    if (!brandId || !brandForRun) {
      return Response.json(
        { error: "brandId required to continue a report" },
        { status: 400 },
      );
    }
    existingPartial = await prisma.report.findFirst({
      where: { id: continueReportId, brandId, isPartial: true },
    });
    if (!existingPartial) {
      return Response.json(
        { error: "Partial report not found" },
        { status: 404 },
      );
    }
  }

  // A full run (or continuation) costs one BrandReportCredit. We pre-check
  // here for fast 402; the actual consumption happens atomically at save time
  // to avoid race conditions between concurrent runs.
  let availableCredit: { id: string } | null = null;
  if (brandId) {
    availableCredit = await prisma.brandReportCredit.findFirst({
      where: { brandId, consumedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
  }

  if (continueReportId && !availableCredit) {
    return Response.json(
      {
        error: "credit_required",
        message:
          "Continuing a partial report requires a one-time $29 payment for this brand.",
      },
      { status: 402 },
    );
  }

  // Run shape:
  //   - Has credit (and not a continuation that already consumed): full 25 prompts.
  //   - No credit: preview run (first category only, 5 prompts). Saved as partial.
  //   - Continuation: always full, merging into the existing partial Report.
  const isPartialRun = !availableCredit && !existingPartial;

  // ── Concurrency guard + create-at-start ──────────────────────────────
  // Only enforced for branded runs (the legacy no-brand one-off path
  // doesn't persist to DB and so can't collide with anything).
  let runningReportId: string | null = null;
  if (brandId) {
    // Sweep orphans first: a previous request that crashed or timed out
    // would otherwise pin the brand indefinitely.
    await sweepOrphanedRuns({ brandId });

    try {
      runningReportId = await prisma.$transaction(async (tx) => {
        const inflight = await tx.report.findFirst({
          where: { brandId, status: "running" },
          select: { id: true },
        });
        // If there's already a running row that isn't this continuation's
        // partial, reject. Continuations target a row that was
        // status='complete' + isPartial=true, so `inflight` should be null
        // in that case — if it's not, some other run already claimed it.
        if (inflight) {
          throw Object.assign(new Error("run_in_progress"), {
            conflict: true,
            reportId: inflight.id,
          });
        }

        if (existingPartial) {
          await tx.report.update({
            where: { id: existingPartial.id },
            data: { status: "running", updatedAt: new Date() },
          });
          return existingPartial.id;
        }

        const created = await tx.report.create({
          data: {
            brandId,
            status: "running",
            isPartial: isPartialRun,
            // Placeholder values — replaced in the success update. Required
            // because the columns are NOT NULL; we keep them so the DB
            // always has a well-formed row the UI can render as "Generating…".
            overallScore: 0,
            mentionRate: 0,
            citationRate: 0,
            avgPosition: "none",
            sentiment: {} as Prisma.InputJsonValue,
            perLLM: [] as unknown as Prisma.InputJsonValue,
            perQuestion: [] as unknown as Prisma.InputJsonValue,
            competitors: [] as unknown as Prisma.InputJsonValue,
            recommendations: [] as unknown as Prisma.InputJsonValue,
            technicalAudit: Prisma.JsonNull,
          },
          select: { id: true },
        });
        return created.id;
      });
    } catch (err) {
      const conflict = err as { conflict?: boolean; reportId?: string };
      if (conflict.conflict && conflict.reportId) {
        return Response.json(
          {
            error: "run_in_progress",
            reportId: conflict.reportId,
            message:
              "A report is already generating for this brand. View its progress and wait for it to finish before starting another.",
          },
          { status: 409 },
        );
      }
      throw err;
    }
  }

  // Heartbeat the running row so the stale sweep doesn't reap a legit long
  // run. Called at phase boundaries from inside the stream.
  const heartbeat = async () => {
    if (!runningReportId) return;
    await prisma.report
      .update({
        where: { id: runningReportId },
        data: { updatedAt: new Date() },
      })
      .catch(() => {});
  };

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      function send(event: SSEEvent) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
        );
      }

      // First event so the client knows which DB row to monitor if the
      // user navigates away.
      if (runningReportId) {
        send({ type: "run_started", reportId: runningReportId });
      }

      try {
        // Phase 1: Prepare — load brand data or crawl
        send({ type: "status", phase: "crawling", message: "Preparing analysis..." });

        let siteProfile: Awaited<ReturnType<typeof buildSiteProfile>>;
        // Track the full AEO profile when we have one — feeds the generator
        // + technical audit. Null when we fall through to saved crawledContent.
        let aeoProfile: AEOProfile | null = null;

        const crawlErrorMessage = (reason: CrawlFailureReason) => {
          switch (reason) {
            case "not_shopify":
              // Legacy reason — crawlSiteV2 now falls through to the generic
              // crawler, so this should rarely surface. Keep as a safety net.
              return "We couldn't recognise the platform on this site. Try a different URL.";
            case "sitemap_empty":
              return "We reached the site but found no products or categories in its sitemap.";
            case "api_blocked_and_no_sitemap":
              return "This website blocked our crawler and has no public sitemap. Try a different URL.";
            case "fetch_failed":
              return "We couldn’t analyze this website because it blocks automated access (robots/sitemap restrictions). Please try another website URL.";
            case "bot_blocked":
              return "This website is protected by a bot-detection service (Cloudflare, Akamai, or similar) that blocks automated crawlers. We can't audit it — try a different URL.";
          }
        };

        if (brandId && brandForRun) {
          const brand = brandForRun.brand;
          // Always re-crawl — the technical audit + rule engine require a
          // fresh AEOProfile. `brand.crawledContent` was an old cache that
          // skipped the crawl entirely, which meant audits never ran on
          // existing brands. Cached content is used only as a fallback if
          // the crawl fails.
          const crawl = await crawlSiteV2(url, CRAWL_PAGES);
          if (crawl.ok) {
            aeoProfile = crawl.profile;
            siteProfile = aeoToSiteProfile(crawl.profile);
            siteProfile.siteName = brand.name || siteProfile.siteName;
            siteProfile.domain = brand.domain || siteProfile.domain;
          } else if (brand.crawledContent) {
            // Crawl failed but we have a saved snapshot — degrade gracefully.
            await logError({
              phase: "crawl",
              severity: "warn",
              err: `crawl failed (${crawl.reason}); falling back to cached content`,
              reportId: runningReportId,
              brandId,
              context: { url, reason: crawl.reason },
            });
            siteProfile = {
              url: brand.url,
              domain: brand.domain,
              siteName: brand.name,
              brandAliases: (brand.brandAliases as string[]) || [],
              description: brand.description || "",
              content: brand.crawledContent,
              pages: [],
            };
          } else {
            await logError({
              phase: "crawl",
              err: `crawl failed: ${crawl.reason}`,
              reportId: runningReportId,
              brandId,
              context: { url, reason: crawl.reason },
            });
            throw new Error(crawlErrorMessage(crawl.reason));
          }
        } else {
          // No brand — one-off analysis, full crawl
          send({
            type: "progress",
            phase: "crawling",
            current: 1,
            total: CRAWL_PAGES,
          });
          const crawl = await crawlSiteV2(url, CRAWL_PAGES);
          if (!crawl.ok) {
            await logError({
              phase: "crawl",
              err: `crawl failed: ${crawl.reason}`,
              reportId: runningReportId,
              context: { url, reason: crawl.reason },
            });
            throw new Error(crawlErrorMessage(crawl.reason));
          }

          aeoProfile = crawl.profile;
          siteProfile = aeoToSiteProfile(crawl.profile);
          const { aliases: extraAliases, brandName } = await detectBrandAliases(siteProfile);
          if (brandName) siteProfile.siteName = brandName;
          siteProfile.brandAliases.push(...extraAliases);
          siteProfile.brandAliases = [...new Set(siteProfile.brandAliases)];
        }

        await heartbeat();

        send({
          type: "status",
          phase: "crawling",
          message: `Ready — ${siteProfile.siteName}`,
        });

        // Phase 2: Decide which questions to run.
        // - Continuation: prompts not yet present in existingPartial.perQuestion.
        // - Locked/preview: only the first category's prompts.
        // - Unlocked or no brand: all prompts.
        let questions: { question: string; category: string }[];

        if (brandId) {
          const savedPrompts = await prisma.prompt.findMany({
            where: {
              category: { brandId },
              enabled: true,
            },
            include: { category: true },
            orderBy: [
              { category: { order: "asc" } },
              { order: "asc" },
            ],
          });

          if (savedPrompts.length > 0) {
            const allQuestions = savedPrompts.map((p) => ({
              question: p.text,
              category: p.category.name,
            }));

            if (existingPartial) {
              // Skip prompts already represented in the partial report.
              const ranQuestionTexts = new Set(
                (existingPartial.perQuestion as unknown as QuestionResult[]).map(
                  (q) => q.question,
                ),
              );
              questions = allQuestions.filter(
                (q) => !ranQuestionTexts.has(q.question),
              );
              send({
                type: "status",
                phase: "generating",
                message: `Continuing report — ${questions.length} prompts remaining`,
              });
            } else if (isPartialRun) {
              // Preview run: 1 prompt per category (first enabled prompt per unique category).
              // This gives 5 prompts across 5 categories instead of 5 prompts from 1 category.
              const seenCategories = new Set<string>();
              questions = allQuestions.filter((q) => {
                if (!seenCategories.has(q.category)) {
                  seenCategories.add(q.category);
                  return true;
                }
                return false;
              });
              send({
                type: "status",
                phase: "generating",
                message: `Preview run — ${questions.length} prompts across ${seenCategories.size} categories (unlock for all ${allQuestions.length})`,
              });
            } else {
              questions = allQuestions;
              send({
                type: "status",
                phase: "generating",
                message: `Using ${questions.length} saved prompts`,
              });
            }
          } else {
            // No saved prompts — generate fresh (legacy brands)
            send({
              type: "status",
              phase: "generating",
              message: "Generating questions...",
            });
            questions = await generateQuestions(siteProfile, {
              industry: brandForRun?.brand.industry || undefined,
              products: brandForRun?.brand.products || undefined,
              country: brandForRun?.brand.country || undefined,
              aeo: aeoProfile,
              reportId: runningReportId,
              brandId,
            });
          }
        } else {
          send({
            type: "status",
            phase: "generating",
            message: "Generating questions...",
          });
          questions = await generateQuestions(siteProfile, {
            reportId: runningReportId,
            brandId,
          });
        }

        if (questions.length === 0) {
          send({
            type: "status",
            phase: "analyzing",
            message: "No new prompts to run — report is already complete.",
          });
          // Graceful exit: nothing to do (e.g., continuation called twice).
          if (runningReportId) {
            await prisma.report.update({
              where: { id: runningReportId },
              data: { status: "complete", isPartial: false },
            });
          }
          controller.close();
          return;
        }

        for (const q of questions) {
          send({ type: "question", question: q.question, category: q.category });
        }

        send({
          type: "status",
          phase: "generating",
          message: `Using ${questions.length} questions`,
        });

        // Phase 3: Query LLMs for the (new) questions.
        send({
          type: "status",
          phase: "querying",
          message: "Querying LLMs...",
        });

        // Kick off the technical audit in parallel with LLM querying — it's
        // I/O-bound and independent of the chat responses. We await it just
        // before analyzeReport so it's ready as input.
        const auditPromise: Promise<TechnicalAudit | null> = aeoProfile
          ? runTechnicalAudit(aeoProfile).catch((err) => {
              console.warn("[report] technical audit failed:", err);
              return null;
            })
          : Promise.resolve(null);

        // Parallelize the outer prompt loop. Each prompt's 3 providers already
        // run in parallel inside queryAllLLMs; here we also run up to
        // QUERY_CONCURRENCY prompts at the same time. At 5 that's 15 concurrent
        // LLM calls at peak — well within all provider rate limits.
        const QUERY_CONCURRENCY = 5;
        let completed = 0;
        const newResponses: LLMResponse[][] = await pMap(
          questions,
          QUERY_CONCURRENCY,
          async (q, i) => {
            try {
              const responses = await queryAllLLMs(q.question, {
                reportId: runningReportId,
                brandId,
                questionIndex: i,
                country: brandForRun?.brand.country || undefined,
              });
              completed++;
              try {
                send({
                  type: "progress",
                  phase: "querying",
                  current: completed,
                  total: questions.length,
                });
                for (const r of responses) {
                  const mentioned =
                    r.answer
                      .toLowerCase()
                      .includes(siteProfile.domain.toLowerCase()) ||
                    r.answer
                      .toLowerCase()
                      .includes(siteProfile.siteName.toLowerCase());
                  send({
                    type: "result",
                    question: q.question,
                    provider: r.provider,
                    mentioned,
                  });
                }
              } catch (sendErr) {
                // Client disconnected mid-stream. Stop emitting events but
                // keep building the report so it persists when we hit the
                // final prisma.report.update.
                await logError({
                  phase: "llm-query",
                  severity: "warn",
                  err: sendErr,
                  reportId: runningReportId,
                  brandId,
                  context: {
                    questionIndex: i,
                    hint: "controller.enqueue failed — client likely disconnected",
                  },
                });
              }
              return responses;
            } catch (err) {
              await logError({
                phase: "llm-query",
                err,
                reportId: runningReportId,
                brandId,
                context: {
                  questionIndex: i,
                  question: q.question.slice(0, 200),
                },
              });
              // Stub responses for all 3 providers so downstream alignment
              // (analysisResponses[i] length === questions.length) holds.
              return (["chatgpt", "gemini", "perplexity"] as const).map(
                (p) =>
                  ({
                    provider: p,
                    question: q.question,
                    answer: "",
                    latencyMs: 0,
                    error: (err as Error).message ?? "worker crashed",
                  }) satisfies LLMResponse,
              );
            }
          },
        );

        await heartbeat();

        // Phase 4: Analyze. For continuation we re-analyze the union of old
        // and new responses so aggregates (perLLM, competitors, recommendations,
        // overall score) reflect the full 25-prompt set.
        send({
          type: "status",
          phase: "analyzing",
          message: "Analyzing responses...",
        });

        let analysisQuestions = questions;
        let analysisResponses = newResponses;

        if (existingPartial) {
          const oldPerQuestion = existingPartial.perQuestion as unknown as QuestionResult[];
          const oldQuestions = oldPerQuestion.map((q) => ({
            question: q.question,
            category: q.category,
          }));
          // Reconstruct LLMResponse[][] from stored ProviderResult data so
          // analyzeReport can recompute aggregates over the full set.
          const oldResponses: LLMResponse[][] = oldPerQuestion.map((q) =>
            q.results.map((r) => ({
              provider: r.provider as LLMResponse["provider"],
              question: q.question,
              answer: r.answer,
              latencyMs: 0,
              sourceCitations: r.citations.map((c) => c.url),
            })),
          );
          analysisQuestions = [...oldQuestions, ...questions];
          analysisResponses = [...oldResponses, ...newResponses];
        }

        const technicalAudit = await auditPromise;
        const report = await analyzeReport(
          siteProfile,
          analysisQuestions,
          analysisResponses,
          {
            audit: technicalAudit,
            aeo: aeoProfile,
            ctx: { reportId: runningReportId, brandId },
          },
        );

        let savedReportId: string | undefined;
        if (brandId && runningReportId) {
          // Success: fill in the running row with real data and mark complete.
          // `isPartial` is set from `isPartialRun` for fresh runs; continuations
          // always flip to false (full report).
          const isPartialFinal = existingPartial ? false : isPartialRun;
          await prisma.report.update({
            where: { id: runningReportId },
            data: {
              overallScore: report.overallScore,
              mentionRate: report.mentionRate,
              citationRate: report.citationRate,
              avgPosition: report.avgMentionPosition,
              sentiment: report.sentimentBreakdown as Prisma.InputJsonValue,
              perLLM: report.perLLM as Prisma.InputJsonValue,
              perQuestion: report.perQuestion as unknown as Prisma.InputJsonValue,
              competitors: report.competitors as Prisma.InputJsonValue,
              recommendations: report.recommendations as unknown as Prisma.InputJsonValue,
              technicalAudit: (report.technicalAudit ?? null) as unknown as Prisma.InputJsonValue,
              isPartial: isPartialFinal,
              status: "complete",
              failureReason: null,
            },
          });
          savedReportId = runningReportId;

          // Consume one credit if this run was a full one (continuation OR
          // fresh full report). Use updateMany guarded on consumedAt=null so
          // two concurrent runs can never double-consume a single credit.
          if (availableCredit && !isPartialFinal) {
            await prisma.brandReportCredit.updateMany({
              where: { id: availableCredit.id, consumedAt: null },
              data: {
                consumedAt: new Date(),
                consumedByReportId: savedReportId,
              },
            });
          }
        }

        send({
          type: "report",
          data: { ...report, id: savedReportId } as GEOReport,
        });
      } catch (err) {
        const message = (err as Error).message ?? "Pipeline failed";
        await logError({
          phase: "other",
          severity: "fatal",
          err,
          reportId: runningReportId ?? undefined,
          brandId,
          context: { url, continueReportId },
        });
        send({
          type: "error",
          message: `Pipeline failed: ${message}`,
        });
        if (runningReportId) {
          // Mark the row failed so the UI stops showing "Generating…". We
          // keep continuations' partial data: if we just flip status back to
          // "complete" (not "failed") the preview is still valid and the user
          // can retry continuation. For fresh runs (no existingPartial) the
          // row only has placeholders, so "failed" is the right terminal state.
          const failData: Prisma.ReportUpdateInput = existingPartial
            ? { status: "complete", failureReason: message.slice(0, 500) }
            : { status: "failed", failureReason: message.slice(0, 500) };
          await prisma.report
            .update({ where: { id: runningReportId }, data: failData })
            .catch(async (e) => {
              await logError({
                phase: "save",
                severity: "fatal",
                err: e,
                reportId: runningReportId,
                brandId,
                context: { hint: "failed to flip Report.status=failed" },
              });
            });
        }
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
