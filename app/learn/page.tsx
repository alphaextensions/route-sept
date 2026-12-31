import type { Metadata } from "next";
import { shownOf } from "@/components/course/behind";
import { CourseMap } from "@/components/course/CourseMap";
import { UnsentWork } from "@/components/course/UnsentWork";
import { requireUser } from "@/lib/auth";
import { hasPremium } from "@/lib/course/access";
import { course } from "@/lib/course/content";
import { courseOverview } from "@/lib/course/overview";
import { getProgress } from "@/lib/course/progress";

export const metadata: Metadata = { title: "The course · Route Sept" };

export default async function LearnPage() {
  const user = await requireUser();
  const [progress, premium] = await Promise.all([getProgress(user.id), hasPremium(user.id)]);
  return (
    <CourseMap overview={courseOverview(course.modules, progress, premium)}>
      <UnsentWork userId={user.id} shown={shownOf(progress)} />
    </CourseMap>
  );
}
