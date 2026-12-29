import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import ErrorPage from "./error";

function findButton(node: ReactNode): ReactElement<{ onClick: () => void }> | undefined {
  if (Array.isArray(node)) return node.map(findButton).find(Boolean);
  if (!isValidElement<{ children?: ReactNode; onClick: () => void }>(node)) return undefined;
  return node.type === "button" ? node : findButton(node.props.children);
}

test("says what happened without showing the error", () => {
  const html = renderToStaticMarkup(<ErrorPage error={new Error("secret detail")} retry={() => {}} />);
  expect(html).toContain("Something went wrong on our side. Please try again.");
  expect(html).not.toContain("secret detail");
});

test("the button tries again", () => {
  const retry = vi.fn();
  findButton(ErrorPage({ error: new Error(), retry }))!.props.onClick();
  expect(retry).toHaveBeenCalledOnce();
});
