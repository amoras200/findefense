import { getAuth, unauthorized, badRequest } from "@/server/auth";
import { prisma } from "@/server/db";
import { z } from "zod";

const schema = z.object({
  name: z.string().min(1).max(120),
  category: z.string().min(1).max(60).default("geral"),
  targetCents: z.number().int().min(0).default(0),
  months: z.number().int().min(1).nullable().optional(),
  pct: z.number().int().min(0).max(100).nullable().optional(),
  priority: z.number().int().min(1).default(100),
  openingBalanceCents: z.number().int().default(0),
  startYm: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional(),
});

export async function GET() {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const items = await prisma.goal.findMany({
    where: { householdId: auth.householdId, archivedAt: null },
    orderBy: [{ priority: "asc" }, { name: "asc" }],
  });
  return Response.json(items);
}

export async function POST(req: Request) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return badRequest("Dados inválidos");
  const d = parsed.data;
  const item = await prisma.goal.create({
    data: {
      householdId: auth.householdId,
      name: d.name,
      category: d.category,
      targetCents: d.targetCents,
      months: d.months ?? null,
      pct: d.pct ?? null,
      priority: d.priority,
      openingBalanceCents: d.openingBalanceCents ?? 0,
      startYm: d.startYm ?? null,
    },
  });
  return Response.json(item, { status: 201 });
}
