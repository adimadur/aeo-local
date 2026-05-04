import { revalidateTag } from "next/cache";
import { getAuthedUser, brandCacheTag, userCacheTag } from "@/lib/auth-guard";
import { prisma } from "@/lib/db";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ brandId: string }> },
) {
  const { brandId } = await params;
  const user = await getAuthedUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ownedBrand = await prisma.brand.findFirst({
    where: { id: brandId, userId: user.id },
    select: { id: true, isVisible: true },
  });
  if (!ownedBrand) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  if (ownedBrand.isVisible) {
    await prisma.brand.update({
      where: { id: brandId },
      data: { isVisible: false },
    });
  }

  revalidateTag(brandCacheTag(brandId), "max");
  revalidateTag(userCacheTag(user.clerkId), "max");

  return Response.json({ ok: true, brandId });
}
