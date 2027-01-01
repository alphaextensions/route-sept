"use server";

import { redirect } from "next/navigation";
import { partPath } from "@/components/check/parts";
import { requireUser } from "@/lib/auth";
import { beginCheck } from "@/lib/checks/service";

/** Begins an initial test, or finds the one that is open, and goes to the part whose turn it is. */
export async function begin() {
  const user = await requireUser();
  const { current } = await beginCheck(user.id);
  redirect(current ? partPath(current) : "/start");
}
