import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Level } from "./Level";

test.each([
  [3, "Below NCLC 4"],
  [4, "Roughly NCLC 4"],
  [7, 'Roughly <span class="text-maple">NCLC 7</span>'],
  [9, "Roughly NCLC 9"],
  [10, "NCLC 10 or higher"],
])("level %i", (nclc, html) => {
  expect(renderToStaticMarkup(<Level nclc={nclc} />)).toBe(html);
});
