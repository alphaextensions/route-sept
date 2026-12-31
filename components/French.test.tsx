import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { content } from "@/lib/content";
import { markQuoted } from "./French";

const html = (script: string, why: string) => renderToStaticMarkup(<>{markQuoted(script, why)}</>).replaceAll("\u00a0", " ");

test("marks the words that the explanation quotes, whatever their capitals", () => {
  expect(html("Non, je viens plutôt lundi.", "He says « Je viens plutôt lundi ».")).toBe("Non, <mark>je viens plutôt lundi</mark>.");
});

test("a shortened quote marks each part, and only whole words", () => {
  expect(html("Chacun dépose un plat et se sert. Unique !", "« Chacun dépose… et se sert » and « un ».")).toBe(
    "<mark>Chacun dépose</mark> <mark>un</mark> plat <mark>et se sert</mark>. Unique !",
  );
});

test("nothing is marked when nothing is quoted", () => {
  expect(html("Bonjour.", "She greets him.")).toBe("Bonjour.");
});

test("every explanation that quotes its recording or text marks something in it", () => {
  const unmarked = [
    ...content.listening.map(({ id, why, script }) => ({ id, why, source: script.map(({ text }) => text).join("\n") })),
    ...content.reading.map(({ id, why, text }) => ({ id, why, source: text })),
  ]
    .filter(({ why }) => why.includes("«"))
    .filter(({ source, why }) => !html(source, why).includes("<mark>"));
  expect(unmarked.map(({ id }) => id)).toEqual([]);
});
