import type { Metadata } from "next";
import { Overview } from "@/components/check/Overview";
import { requireUser } from "@/lib/auth";
import { latestCheck } from "@/lib/checks/service";
import { levelMinutes } from "@/lib/exam/sets";
import { begin } from "./actions";

export const metadata: Metadata = { title: "Initial test · Route Sept" };

export default async function StartPage({ searchParams }: PageProps<"/start">) {
  const user = await requireUser();
  const check = await latestCheck(user.id);
  return (
    <Overview
      check={check}
      minutes={{ listening: levelMinutes("L"), reading: levelMinutes("R"), writing: 8, speaking: 3 }}
      timeUp={(await searchParams).time === "up"}
      begin={begin}
    />
  );
}
