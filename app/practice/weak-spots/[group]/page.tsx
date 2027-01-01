import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CardPage } from "@/components/CardPage";
import { Drill } from "@/components/course/drill/Drill";
import { LockedDrills } from "@/components/course/drill/Locked";
import { skillNames } from "@/components/course/skills";
import { requireUser } from "@/lib/auth";
import { hasPremium } from "@/lib/course/access";
import { drillOf, groupNamed } from "@/lib/course/weak-spots";
import { getMistakes, questionsOf } from "@/lib/course/weak-spots-store";
import { siteDay } from "@/lib/site-time";

const titleOf = (id: string) => {
  const group = groupNamed(id);
  return group && `${skillNames[group.skill]}: ${group.name.toLowerCase()}`;
};

export async function generateMetadata({ params }: PageProps<"/practice/weak-spots/[group]">): Promise<Metadata> {
  return { title: `${titleOf((await params).group) ?? "Practise your weak spots"} · Route Sept` };
}

export default async function DrillPage({ params }: PageProps<"/practice/weak-spots/[group]">) {
  const user = await requireUser();
  const { group } = await params;
  const title = titleOf(group);
  if (!title) notFound();
  if (!(await hasPremium(user.id))) return <LockedDrills />;
  const questions = questionsOf(user.id, drillOf(await getMistakes(user.id), group, siteDay(new Date())));
  if (!questions.length) {
    return (
      <CardPage>
        <p className="font-bold text-muted">{title}</p>
        <h1>Nothing to practise here today</h1>
        <p>You have no mistakes left in this group, or you have answered them today. Those come back another day.</p>
        <Link href="/practice/weak-spots" prefetch={false} className="btn">
          Back to my weak spots
        </Link>
      </CardPage>
    );
  }
  return <Drill key={user.id} userId={user.id} group={group} title={title} questions={questions} />;
}
