import Link from "next/link";
import { Fragment } from "react";
import { withFrench } from "@/components/French";

/** English text of a lesson: what it quotes in French is marked as French, and pages of this site become links. */
export function LessonText({ children }: { children: string }) {
  return withFrench(children).map((part, i) =>
    typeof part !== "string" ? (
      part
    ) : (
      <Fragment key={i}>
        {part.split(/((?<![\p{L}\p{N}/])\/(?:start|today|review|progress)(?![\p{L}\p{N}/-]))/u).map((piece, j) =>
          j % 2 ? (
            <Link key={j} href={piece} prefetch={false} className="font-bold text-spruce underline underline-offset-4">
              {piece}
            </Link>
          ) : (
            piece
          ),
        )}
      </Fragment>
    ),
  );
}
