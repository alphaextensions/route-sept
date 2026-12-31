import type { Metadata } from "next";
import { shownOf } from "@/components/course/behind";
import { CourseMap } from "@/components/course/CourseMap";
import { UnsentWork } from "@/components/course/UnsentWork";
import { requireUser } from "@/lib/auth";
import { latestFinishedCheck } from "@/lib/checks/service";
import { hasPremium } from "@/lib/course/access";
import { course } from "@/lib/course/content";
import { focusSkill } from "@/lib/course/focus";
import { mockRows } from "@/lib/course/mocks";
import { courseOverview } from "@/lib/course/overview";
import { getProgress } from "@/lib/course/progress";

export const metadata: Metadata = { title: "The course · Route Sept" };

export default async function LearnPage() {
  const user = await requireUser();
  const [progress, premium, check] = await Promise.all([getProgress(user.id), hasPremium(user.id), latestFinishedCheck(user.id)]);
  return (
    <CourseMap overview={courseOverview(course.modules, progress, premium, focusSkill(check))} mocks={mockRows(course.mocks, progress)}>
      <UnsentWork userId={user.id} shown={shownOf(progress)} />
    </CourseMap>
  );
}
