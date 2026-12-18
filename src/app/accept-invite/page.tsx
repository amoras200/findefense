import AcceptInviteForm from "./AcceptInviteForm";

export const dynamic = "force-dynamic";

export default function AcceptInvitePage({
  searchParams,
}: {
  searchParams: { token?: string };
}) {
  const token = typeof searchParams.token === "string" ? searchParams.token : "";
  return <AcceptInviteForm token={token} />;
}
