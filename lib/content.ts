import "server-only";
import { examContent, type ExamContent } from "@/content/schema";
import raw from "@/content/tcf-canada.json";
import type { Paper } from "@/lib/exam/types";

export const content: ExamContent = examContent.parse(raw);

export type Item = ExamContent["listening"][number] | ExamContent["reading"][number];

function byId(items: Item[]) {
  return new Map(items.map((item) => [item.id, item]));
}

const papers = { L: byId(content.listening), R: byId(content.reading) };

export function getItem(paper: Paper, id: string): Item | undefined {
  return papers[paper].get(id);
}
