import { getAuth, unauthorized } from "@/server/auth";

export async function GET() {
  const auth = await getAuth();
  if (!auth) return unauthorized();
  return Response.json(auth);
}
