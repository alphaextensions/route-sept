import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { memoryStorage } from "@/components/test-runner/test-storage";
import { readVersionId, stepOfVersion, versionId, versionIds } from "@/lib/course/versions";
import { laterVersions, latestBefore, latestVersion, versionTexts } from "./text-versions";
import { VersionsCompared } from "./Versions";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const show = (texts: string[], version: number, earlier: number) =>
  text(renderToStaticMarkup(
    <VersionsCompared texts={texts} version={version} earlier={earlier} task={{ task: 2, minWords: 3, maxWords: 9 }} checklist={["a", "b", "c"]} ticks={{ before: ["a", "gone"], after: ["a", "b"] }} />,
  ));

test("a version is named after its step, and the step is found again", () => {
  expect(versionIds("w1").slice(0, 3)).toEqual(["w1", "w1-v2", "w1-v3"]);
  for (const id of versionIds("w1")) expect(stepOfVersion(id)).toBe("w1");
  expect(versionId("w2", 9)).toBe("w2-v9");
  expect(versionIds("w1", 12).slice(0, 2)).toEqual(["w1", "w1-r12-v2"]);
  expect(readVersionId("w1-r12-v3")).toEqual({ step: "w1", run: 12, version: 3 });
});

test("a version written after an earlier sitting is not one of this sitting's, and is still found to be emptied", () => {
  const device = memoryStorage();
  const storage = learnerStorage("a", () => device);
  const at = (text: string) => ({ text, rev: 1, writer: null });
  const place = { lesson: "x01-writing", step: "w1", texts: { w1: at("new"), "w1-v2": at("old rewrite"), "w1-r2-v3": at(""), "w2-v2": at("another task") } };
  expect(latestVersion(versionTexts({ ...place, run: 2 }, storage))).toBe(1);
  storage.setItem("work:x01-writing:w1-r2-v2", JSON.stringify({ text: "own", rev: 1, seen: { text: "", rev: 0 } }));
  expect(versionTexts({ ...place, run: 2 }, storage).slice(0, 2)).toEqual(["new", "own"]);
  expect(laterVersions(place, storage)).toEqual(["w1-r2-v2", "w1-v2"]);
});

test("the newer of this device's text and the server's counts, and an empty one is no version", () => {
  const device = memoryStorage();
  const storage = learnerStorage("a", () => device);
  const keep = (id: string, text: string, rev: number, seen: number) => storage.setItem(`work:m01-l3:${id}`, JSON.stringify({ text, rev, seen: { text: "", rev: seen } }));
  const at = (text: string, rev: number) => ({ text, rev, writer: null });
  const place = { lesson: "m01-l3", step: "w1", texts: { w1: at("server", 5), "w1-v2": at("server 2", 1), "w1-v3": at("", 4) } };
  keep("w1", "old", 3, 3);
  keep("w1-v2", "typed offline", 2, 1);
  keep("w1-v3", "emptied since on another device", 2, 2);
  const all = versionTexts(place, storage);
  expect(all.slice(0, 4)).toEqual(["server", "typed offline", "", ""]);
  expect(latestVersion(all)).toBe(2);
  expect(latestVersion(versionTexts(place, null))).toBe(2);
  expect([latestBefore(all, 1), latestBefore(all, 2), latestBefore(["one", " ", "three"], 3)]).toEqual([0, 1, 1]);
  expect(latestVersion(["", ""])).toBe(1);
});

test("what is fixed, still there and new is said, with the words and the ticks, and never a score or a corrected text", () => {
  const html = show(["Donc je habite ici. Il est tres grand.", "Donc ici, tres grand, deja."], 2, 1);
  expect(html).toMatch(/Length: 8 words then, 5 now\. The task asks for 3 to 9\./);
  expect(html).toMatch(/Checklist: 1 of 3 ticked then, 2 now\./);
  expect(html).toMatch(/Fixed .*Not found any more: «\s?je habite\s?».*Still there .*Look again at «\s?tres\s?».*New .*Look again at «\s?deja\s?»/);
  expect(html).toContain("These checks catch only certain slips and don’t judge your text.");
  expect(html).not.toMatch(/NCLC|well done|great|better|j’habite ici|très grand/i);
});

test("with nothing fixed, or nothing found at all, it says just that", () => {
  const same = "Donc il est tres grand.";
  expect(show([same, same], 2, 1)).toContain("The tips for version 1 are all still there.");
  const clean = show(["Donc il est grand.", "Donc il est petit."], 2, 1);
  expect(clean).toContain("The checks found nothing in version 1.");
  expect(clean).toContain("The checks find nothing in version 2, which doesn’t mean it is right.");
});

test("a third version is compared with the second, and the first can still be read", () => {
  const html = show(["Le premier texte.", "Donc le deuxième.", "Donc le troisième."], 3, 2);
  expect(html).toContain("Version 2 and version 3");
  expect(html).toMatch(/See version 1 Le premier texte\./);
});
