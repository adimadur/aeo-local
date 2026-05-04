// app/api/brands/[brandId]/prompts/route.ts
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getBrandAccess, getAuthedUser } from "@/lib/auth-guard";
import { PROMPTS_PER_CATEGORY } from "@/lib/generation-constants";

// GET /api/brands/[brandId]/prompts
// Returns all prompts grouped by category for this brand.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ brandId: string }> }
) {
  const { brandId } = await params;
  const authedUser = await getAuthedUser();
  if (!authedUser) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const access = await getBrandAccess(brandId);
  if (!access) return Response.json({ error: "Not found" }, { status: 404 });

  const categories = await prisma.category.findMany({
    where: { brandId },
    include: {
      prompts: {
        orderBy: { order: "asc" },
      },
    },
    orderBy: { order: "asc" },
  });

  return Response.json({ categories });
}

// PUT /api/brands/[brandId]/prompts
// Accepts updated prompt list per category.
// Removes deleted prompts, updates enabled status, adds new prompts.
// Body: { categories: [{ categoryId: string, prompts: [{ id?: string, text: string, enabled: boolean }] }] }
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ brandId: string }> }
) {
  const { brandId } = await params;
  const authedUser = await getAuthedUser();
  if (!authedUser) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const access = await getBrandAccess(brandId);
  if (!access) return Response.json({ error: "Not found" }, { status: 404 });

  const body = await req.json();
  const { categories } = body as {
    categories: {
      categoryId: string;
      prompts: { id?: string; text: string; enabled: boolean }[];
    }[];
  };

  if (!Array.isArray(categories)) {
    return Response.json({ error: "Invalid body" }, { status: 400 });
  }

  // Process each category
  for (const cat of categories) {
    if (cat.prompts.length > PROMPTS_PER_CATEGORY) {
      return Response.json(
        { error: `Max ${PROMPTS_PER_CATEGORY} prompts per category` },
        { status: 400 }
      );
    }

    // Verify category belongs to this brand
    const category = await prisma.category.findFirst({
      where: { id: cat.categoryId, brandId },
      include: { prompts: true },
    });
    if (!category) continue;

    const existingIds = new Set<string>(category.prompts.map((p: { id: string }) => p.id));
    const incomingIds = new Set(cat.prompts.filter((p: { id?: string }) => p.id).map((p: { id?: string }) => p.id!));

    // Delete prompts that were removed (existed before but not in incoming)
    const toDelete: string[] = [];
    existingIds.forEach((id) => {
      if (!incomingIds.has(id)) toDelete.push(id);
    });
    if (toDelete.length > 0) {
      await prisma.prompt.deleteMany({ where: { id: { in: toDelete } } });
    }

    // Update existing prompts and add new ones
    for (let i = 0; i < cat.prompts.length; i++) {
      const p = cat.prompts[i];
      if (p.id && existingIds.has(p.id)) {
        // Update existing
        await prisma.prompt.update({
          where: { id: p.id },
          data: { text: p.text, enabled: p.enabled, order: i },
        });
      } else {
        // New prompt
        await prisma.prompt.create({
          data: {
            categoryId: cat.categoryId,
            text: p.text,
            enabled: p.enabled,
            order: i,
          },
        });
      }
    }
  }

  return Response.json({ ok: true });
}
