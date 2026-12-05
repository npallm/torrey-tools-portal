import { ChecklistBoard } from "@/components/hr/ChecklistBoard";
import { requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser("/onboarding");
  const { error } = await searchParams;
  return <ChecklistBoard user={user} kind="onboarding" error={error} />;
}
