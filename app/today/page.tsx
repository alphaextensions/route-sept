import type { Metadata } from "next";
import { TodayView } from "@/components/course/TodayView";
import { UnsentWork } from "@/components/course/UnsentWork";
import { requireUser } from "@/lib/auth";
import { loadToday } from "@/lib/course/today";

export const metadata: Metadata = { title: "Today · Route Sept" };

export default async function TodayPage() {
  const user = await requireUser();
  return (
    <TodayView data={await loadToday(user.id)}>
      <UnsentWork userId={user.id} />
    </TodayView>
  );
}
