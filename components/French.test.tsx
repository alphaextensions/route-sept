import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { content } from "@/lib/content";
import outline from "@/content/course/course.json";
import { markQuoted, withFrench } from "./French";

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

/** The text without what is marked as French. */
const english = (text: string) => renderToStaticMarkup(<>{withFrench(text)}</>).replace(/<span lang="fr">.*?<\/span>/g, " ").replaceAll("&#x27;", "'");
/** Signs of French in an English text: an accent, or a small word that English doesn't have. Names and "café" are English too. */
const signs = (text: string) =>
  english(text)
    .replace(/(?<!\p{L})(?:Québec|Montréal|cafés?|Léa|Noël)(?!\p{L})/giu, " ")
    .match(/\p{L}*[àâçèéêëîïôùûœ]\p{L}*|(?<![\p{L}'’-])(?:le|la|les|du|des|qui|que|dont|lui|leur|avec|pour|dans|sur|une|ne|ce|vous|nous|je|avoir)(?![\p{L}'’-])/giu) ?? [];

test("titles, goals and notes of the course mark all the French they use", () => {
  const texts = outline.modules.flatMap(({ title, summary, lessons }) => [title, summary, ...lessons.flatMap((lesson) => [lesson.title, "goal" in lesson ? lesson.goal : ""])]);
  for (const name of readdirSync("content/course/lessons")) {
    const collect = (value: unknown, key: string): void => {
      if (typeof value === "string") {
        if (["note", "title", "body", "checklist", "ideas"].includes(key)) texts.push(value);
      } else if (Array.isArray(value)) value.forEach((item) => collect(item, key));
      else if (value) Object.entries(value).forEach(([name, item]) => collect(item, name));
    };
    collect(JSON.parse(readFileSync(`content/course/lessons/${name}`, "utf8")), "");
  }
  expect(texts.length).toBeGreaterThan(1_000);
  expect(texts.filter((text) => signs(text).length).map((text) => [text, signs(text)])).toEqual([]);
});

test("the words around it stay English", () => {
  const html = (text: string) => renderToStaticMarkup(<>{withFrench(text)}</>);
  expect(html("Linking with qui, que, dont, où")).toBe('Linking with <span lang="fr">qui, que, dont, où</span>');
  expect(html("le, la, les, lui, leur, y or en, in the right place")).toBe('<span lang="fr">le, la, les, lui, leur, y</span> or <span lang="fr">en</span>, in the right place');
  expect(html("Say « bien sûr » en route.")).toContain("en route");
});
