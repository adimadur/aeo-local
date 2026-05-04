import type { Prisma } from "@prisma/client";

export type ErrorPhase =
  | "crawl"
  | "audit"
  | "questions"
  | "llm-query"
  | "analysis"
  | "save"
  | "stripe-webhook"
  | "onboarding"
  | "other";

export type ErrorSeverity = "warn" | "error" | "fatal";

export interface ErrorLogInput {
  phase: ErrorPhase;
  severity?: ErrorSeverity;
  err: unknown;
  userId?: string;
  brandId?: string | null;
  reportId?: string | null;
  provider?: string;
  context?: Record<string, unknown>;
}

export async function logError(input: ErrorLogInput): Promise<void> {
  try {
    const err = input.err;
    const message =
      err instanceof Error
        ? err.message
        : typeof err === "string"
          ? err
          : (() => {
              try { return JSON.stringify(err); } catch { return String(err); }
            })();
    const stack = err instanceof Error ? err.stack : undefined;

    console.error(
      `[errorlog/${input.phase}${input.provider ? `/${input.provider}` : ""}]`,
      message,
      input.context ?? "",
    );

    // Lazy-import so test scripts that exercise pure-logic code paths
    // don't need DATABASE_URL set.
    const { prisma } = await import("./db");
    await prisma.errorLog.create({
      data: {
        phase: input.phase,
        severity: input.severity ?? "error",
        message: (message ?? "(no message)").slice(0, 4000),
        stack: stack?.slice(0, 8000),
        userId: input.userId ?? undefined,
        brandId: input.brandId ?? undefined,
        reportId: input.reportId ?? undefined,
        provider: input.provider ?? undefined,
        context: (input.context ?? null) as Prisma.InputJsonValue,
      },
    });
  } catch (logErr) {
    // Logging must never throw — would mask the original error.
    console.error("[errorlog] failed to persist error:", logErr);
  }
}
