import { getAuth, unauthorized, badRequest } from "@/server/auth";
import { backupSchema, importHousehold } from "@/server/backup";

export async function POST(req: Request) {
  const auth = await getAuth();
  if (!auth) return unauthorized();

  const body = await req.json().catch(() => null);
  const parsed = backupSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Arquivo de backup inválido ou versão incompatível");
  }

  const result = await importHousehold(auth.householdId, parsed.data);
  return Response.json({
    ok: true,
    imported: {
      incomes: parsed.data.incomeSources.length,
      fixed: parsed.data.fixedExpenses.length,
      goals: parsed.data.goals.length,
      months: parsed.data.months.length,
      spends: parsed.data.oneOffSpends.length,
      ledger: parsed.data.ledger.length,
    },
    skippedMembers: result.skippedMembers,
  });
}
