import { getAuth, unauthorized, badRequest } from "@/server/auth";
import { exportHousehold } from "@/server/backup";

export async function GET() {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  const data = await exportHousehold(auth.householdId);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="minhas-financas-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
