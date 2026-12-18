import { getAuth, unauthorized } from "@/server/auth";
import { prisma } from "@/server/db";

export async function GET(req: Request) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from") || undefined;
  const to = searchParams.get("to") || undefined;
  const goalId = searchParams.get("goal_id") || undefined;
  const ym = searchParams.get("ym") || undefined;

  const where: any = { householdId: auth.householdId };
  if (ym) where.ym = ym;
  if (goalId) where.goalId = goalId;
  if (from || to) {
    where.ym = {};
    if (from) where.ym.gte = from;
    if (to) where.ym.lte = to;
  }

  const entries = await prisma.ledger.findMany({
    where,
    orderBy: [{ createdAt: "desc" }],
    take: 200,
    include: { goal: { select: { name: true } } },
  });
  return Response.json(entries);
}
