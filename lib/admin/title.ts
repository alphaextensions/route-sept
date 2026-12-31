import "server-only";
import type { Metadata } from "next";
import { requireStaff } from "./staff";

/** For `generateMetadata` of a staff page. A fixed title would stand on the "not found" page too, and tell anyone that the page exists. */
export const staffTitle = (title: string) => async (): Promise<Metadata> => {
  await requireStaff();
  return { title: `${title} · Staff · Route Sept` };
};
