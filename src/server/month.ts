import { prisma } from "./db";
import { computePlan, type GoalInput } from "@/domain/plan";
import { computeVrOverview, isVrCategory, VR_CREDIT_CATEGORY } from "@/domain/vr";
import { addMonths, monthsBetween } from "@/lib/format";
import type { Prisma, PrismaClient } from "@prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

export async function ensureMonth(householdId: string, ym: string, db: Db = prisma) {
  return db.month.upsert({
    where: { householdId_ym: { householdId, ym } },
    update: {},
    create: { householdId, ym },
  });
}

export async function getMonthPlan(householdId: string, ym: string, db: Db = prisma) {
  const month = await ensureMonth(householdId, ym, db);

  const [incomes, fixed, goals, spends, contributions] = await Promise.all([
    db.incomeSource.findMany({ where: { householdId, active: true } }),
    db.fixedExpense.findMany({ where: { householdId, active: true } }),
    db.goal.findMany({ where: { householdId, archivedAt: null }, orderBy: [{ priority: "asc" }, { name: "asc" }] }),
    db.oneOffSpend.findMany({ where: { householdId, ym }, orderBy: { createdAt: "desc" } }),
    db.ledger.findMany({
      where: { householdId, kind: { in: ["CONTRIBUTION", "SPEND"] }, goalId: { not: null } },
      select: { goalId: true, kind: true, amountCents: true },
    }),
  ]);

  const savedByGoal = new Map<string, number>();
  for (const g of goals) savedByGoal.set(g.id, g.openingBalanceCents);
  for (const entry of contributions) {
    if (!entry.goalId) continue;
    const cur = savedByGoal.get(entry.goalId) ?? 0;
    if (entry.kind === "CONTRIBUTION") savedByGoal.set(entry.goalId, cur + entry.amountCents);
    else if (entry.kind === "SPEND") savedByGoal.set(entry.goalId, cur - entry.amountCents);
  }

  const generalIncomes = incomes.filter((income) => income.category !== VR_CREDIT_CATEGORY);
  const generalFixed = fixed.filter((expense) => !isVrCategory(expense.category));
  const generalSpends = spends.filter((spend) => !isVrCategory(spend.category));
  const vr = computeVrOverview({ incomes, fixedExpenses: fixed, spends });

  const incomeExpectedCents = generalIncomes.reduce((s, i) => s + i.amountCents, 0);
  const incomeCents = month.actualIncomeCents ?? incomeExpectedCents;
  const fixedCents = generalFixed.reduce((s, f) => s + f.amountCents, 0);
  const oneOffFromMonthCents = generalSpends
    .filter((s) => s.goalId == null)
    .reduce((s, x) => s + x.amountCents, 0);

  const monthsLeftByGoalId: Record<string, number | null> = {};
  const goalInputs: GoalInput[] = goals.map((g) => {
    let monthsLeft: number | null = null;
    if (g.months != null && g.startYm) {
      const elapsed = monthsBetween(g.startYm, ym);
      monthsLeft = g.months - elapsed;
    } else if (g.months != null && !g.startYm) {
      monthsLeft = g.months;
    }
    monthsLeftByGoalId[g.id] = monthsLeft;
    return {
      id: g.id,
      name: g.name,
      targetCents: g.targetCents,
      savedCents: savedByGoal.get(g.id) ?? g.openingBalanceCents,
      months: g.months,
      pct: g.pct,
      priority: g.priority,
      archived: !!g.archivedAt,
    };
  });

  const plan = computePlan({
    incomeCents,
    fixedCents,
    extraCents: month.extraCents,
    oneOffFromMonthCents,
    goals: goalInputs,
    monthsLeftByGoalId,
  });

  const versionById = new Map(goals.map((g) => [g.id, g.version]));
  const planWithMeta = {
    ...plan,
    goals: plan.goals.map((g) => ({ ...g, version: versionById.get(g.id) ?? 1 })),
  };

  return {
    month: {
      ym: month.ym,
      actualIncomeCents: month.actualIncomeCents,
      extraCents: month.extraCents,
      closedAt: month.closedAt,
    },
    incomeExpectedCents,
    incomes: generalIncomes,
    fixed: generalFixed,
    spends: generalSpends,
    vr,
    plan: planWithMeta,
  };
}

export async function getGoalSavedCents(householdId: string, goalId: string, db: Db = prisma): Promise<number> {
  const goal = await db.goal.findFirst({ where: { id: goalId, householdId } });
  if (!goal) throw new Error("GOAL_NOT_FOUND");
  const entries = await db.ledger.findMany({
    where: { householdId, goalId, kind: { in: ["CONTRIBUTION", "SPEND"] } },
    select: { kind: true, amountCents: true },
  });
  let saved = goal.openingBalanceCents;
  for (const e of entries) {
    if (e.kind === "CONTRIBUTION") saved += e.amountCents;
    else saved -= e.amountCents;
  }
  return saved;
}

export function nextYm(ym: string) {
  return addMonths(ym, 1);
}
