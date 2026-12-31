import { expect, test } from "vitest";
import { z } from "zod";
import { formKey } from "./form-key";

test("the same form has the same name, and any other form another one", () => {
  const names = [
    formKey("premium.give", "ann", undefined), formKey("premium.give", "ann", 1), formKey("premium.give", "ann", 2),
    formKey("premium.give", "ben", 1), formKey("premium.end", "ann", 1),
  ];
  expect(new Set(names).size).toBe(names.length);
  expect(formKey("premium.give", "ann", 1)).toBe(names[1]);
  for (const name of names) expect(z.uuid().safeParse(name).success).toBe(true);
});
