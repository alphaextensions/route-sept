import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import GlobalError from "./global-error";

vi.mock("./globals.css", () => ({}));

test("is a whole page that says what happened without showing the error", () => {
  const html = renderToStaticMarkup(<GlobalError error={new Error("secret detail")} retry={() => {}} />);
  expect(html).toMatch(/^<html lang="en"/);
  expect(html).toContain("Something went wrong on our side. Please try again.");
  expect(html).toContain("Independent. Not affiliated with France Éducation international");
  expect(html).not.toContain("secret detail");
});
