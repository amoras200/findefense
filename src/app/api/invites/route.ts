import { getAuth, unauthorized, forbidden } from "@/server/auth";
import { createInvite, listInvites } from "@/server/invites";

export async function GET() {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  if (auth.role !== "OWNER") return forbidden();
  return Response.json({ invites: await listInvites(auth.householdId) });
}

export async function POST(req: Request) {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  if (auth.role !== "OWNER") return forbidden();
  const { token, expiresAt } = await createInvite(auth.householdId);
  const origin = (process.env.APP_URL?.replace(/\/$/, "") || new URL(req.url).origin);
  return Response.json(
    { token, url: `${origin}/accept-invite?token=${token}`, expiresAt },
    { status: 201 },
  );
}
