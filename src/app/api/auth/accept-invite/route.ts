import { z } from "zod";
import { hashPassword, createSession } from "@/server/auth";
import { acceptInvite, InviteError } from "@/server/invites";
import { clientIp, rateLimit, tooManyRequests } from "@/server/rate-limit";

const schema = z.object({
  token: z.string().min(20),
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(200),
});

export async function POST(req: Request) {
  const limited = rateLimit(`accept-invite:${clientIp(req)}`);
  if (!limited.ok) return tooManyRequests(limited.retryAfter);

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Dados inválidos (nome, e-mail e senha com 8+ caracteres)" }, { status: 400 });
  }

  try {
    const user = await acceptInvite({
      token: parsed.data.token,
      email: parsed.data.email,
      name: parsed.data.name,
      passwordHash: hashPassword(parsed.data.password),
    });
    await createSession(user.id);
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof InviteError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
