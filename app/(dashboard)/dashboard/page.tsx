import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";

export default async function DashboardRootPage() {
  const { userId: clerkId } = await auth();
  if (!clerkId) redirect("/sign-in");

  const user = await prisma.user.findUnique({
    where: { clerkId },
    select: {
      id: true,
      brands: {
        where: { isVisible: true },
        orderBy: { createdAt: "asc" },
        take: 1,
        select: { id: true },
      },
    },
  });

  const firstBrandId = user?.brands[0]?.id;
  if (firstBrandId) {
    redirect(`/dashboard/${firstBrandId}`);
  }

  redirect("/onboarding");
}
