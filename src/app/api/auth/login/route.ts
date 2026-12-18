import { prisma } from "@/server/db";
import { createSession, verifyPassword } from "@/server/auth";
import { clientIp, rateLimit, tooManyRequests } from "@/server/rate-limit";
import { z } from "zod";

const bodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  const limited = rateLimit(`login:${clientIp(req)}`);
  if (!limited.ok) return tooManyRequests(limited.retryAfter);

  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Dados inválidos" }, { status: 400 });

  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return Response.json({ error: "E-mail ou senha incorretos" }, { status: 401 });
  }
  const member = await prisma.member.findFirst({ where: { userId: user.id } });
  if (!member) return Response.json({ error: "Usuário sem acesso a uma casa" }, { status: 403 });

  await createSession(user.id);
  return Response.json({ ok: true });
}
