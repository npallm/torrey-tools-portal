import { ChecklistBoard } from "@/components/hr/ChecklistBoard";
import { requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function OffboardingPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser("/offboarding");
  const { error } = await searchParams;
  return <ChecklistBoard user={user} kind="offboarding" error={error} />;
}
