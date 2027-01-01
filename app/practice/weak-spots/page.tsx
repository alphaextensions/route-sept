import type { Metadata } from "next";
import { LockedDrills } from "@/components/course/drill/Locked";
import { WeakSpots } from "@/components/course/drill/WeakSpots";
import { requireUser } from "@/lib/auth";
import { hasPremium } from "@/lib/course/access";
import { getProgress } from "@/lib/course/progress";
import { countsOf, groupsOf } from "@/lib/course/weak-spots";
import { getMistakes } from "@/lib/course/weak-spots-store";
import { siteDay } from "@/lib/site-time";

export const metadata: Metadata = { title: "Practise your weak spots · Route Sept" };

export default async function WeakSpotsPage() {
  const user = await requireUser();
  if (!(await hasPremium(user.id))) return <LockedDrills />;
  const [mistakes, progress] = await Promise.all([getMistakes(user.id), getProgress(user.id)]);
  const day = siteDay(new Date());
  const practised = mistakes.length > 0 || [...progress].some(([id, { runMarked }]) => /^x\d+-(listening|reading)$/.test(id) && runMarked !== null);
  return <WeakSpots groups={groupsOf(mistakes, day)} counts={countsOf(mistakes, day)} practised={practised} />;
}
