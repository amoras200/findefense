import { PrismaClient, Prisma } from "@prisma/client";
import { randomBytes, scryptSync } from "crypto";

const prisma = new PrismaClient();
type Db = PrismaClient | Prisma.TransactionClient;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

export async function seedScenario(householdId: string, ym: string, db: Db = prisma) {
  const existing = await db.goal.count({ where: { householdId } });
  if (existing > 0) return false;

  await db.incomeSource.createMany({
    data: [
      { householdId, name: "Salário do estágio", amountCents: 200000, category: "SALARIO", active: true },
      { householdId, name: "VR (vale-refeição)", amountCents: 118800, category: "VR", active: true },
    ],
  });

  await db.fixedExpense.createMany({
    data: [
      { householdId, name: "Alimentação (VR)", amountCents: 66000, category: "VR_ALIMENTACAO", active: true },
      { householdId, name: "Lazer (VR)", amountCents: 12800, category: "VR_LAZER", active: true },
      { householdId, name: "Mercado (VR)", amountCents: 40000, category: "VR_MERCADO", active: true },
    ],
  });

  const goals = [
    { name: "Dívida do banco", category: "divida", targetCents: 200000, months: 5, pct: null, priority: 1 },
    { name: "Reserva inicial", category: "reserva", targetCents: 120000, months: null, pct: 10, priority: 2 },
    { name: "Conserto do carro", category: "carro", targetCents: 350000, months: null, pct: 20, priority: 3 },
    { name: "Reserva completa (carro e vida)", category: "reserva", targetCents: 230000, months: null, pct: 5, priority: 4 },
    { name: "Roupas novas", category: "roupas", targetCents: 60000, months: null, pct: 5, priority: 5 },
    { name: "Perfume bom", category: "pessoal", targetCents: 40000, months: null, pct: 5, priority: 6 },
    { name: "Lazer do casal", category: "lazer", targetCents: 0, months: null, pct: 10, priority: 7 },
  ];

  for (const goal of goals) {
    await db.goal.create({
      data: { householdId, startYm: ym, openingBalanceCents: 0, ...goal },
    });
  }

  await db.month.upsert({
    where: { householdId_ym: { householdId, ym } },
    update: {},
    create: { householdId, ym },
  });

  return true;
}

export async function createOwner(input: {
  email: string;
  name: string;
  password: string;
  ym: string;
}) {
  const email = input.email.toLowerCase().trim();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return { created: false, user: existing, seeded: false };

  const household = await prisma.household.create({ data: { name: "Nossa casa" } });
  const user = await prisma.user.create({
    data: { email, name: input.name.trim(), passwordHash: hashPassword(input.password) },
  });
  await prisma.member.create({
    data: { householdId: household.id, userId: user.id, role: "OWNER" },
  });
  const seeded = await seedScenario(household.id, input.ym);

  return { created: true, user, seeded };
}

export async function disconnect() {
  await prisma.$disconnect();
}
