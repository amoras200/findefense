import { redirect } from "next/navigation";
import { getAuth } from "@/server/auth";
import { getMonthPlan } from "@/server/month";
import { currentYm } from "@/lib/format";
import Dashboard from "@/components/Dashboard";

export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: { ym?: string };
}) {
  const auth = await getAuth();
  if (!auth) redirect("/login");

  const ym = typeof searchParams.ym === "string" && /^\d{4}-\d{2}$/.test(searchParams.ym)
    ? searchParams.ym
    : currentYm();

  const data = await getMonthPlan(auth.householdId, ym);
  const initialData = JSON.parse(JSON.stringify(data));

  return (
    <Dashboard
      initialData={initialData}
      ym={ym}
      user={{ name: auth.user.name, email: auth.user.email, role: auth.role }}
    />
  );
}
