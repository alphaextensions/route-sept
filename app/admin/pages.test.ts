import { readdirSync } from "node:fs";
import { expect, test, vi } from "vitest";

const { service, requireStaff } = vi.hoisted(() => ({ service: vi.fn(), requireStaff: vi.fn() }));
vi.mock("@/lib/admin/staff", () => ({ requireStaff }));
vi.mock("@/lib/course/progress", () => ({ getProgress: service }));
vi.mock("@/lib/admin/service", () => ({
  ACCESS_FILTERS: ["all"], PER_PAGE: 25, LATEST: 20, getOverview: service, getLearner: service, lessonResults: service, listAudit: service,
  listLearners: service, listReports: service, listRequests: service, openReportsOf: service, stepResults: service,
}));
vi.mock("./actions", () => ({}));

const files = readdirSync(new URL(".", import.meta.url), { recursive: true, encoding: "utf8" }).filter((name) => /(page|layout)\.tsx$/.test(name));

// The layout's own check doesn't run when someone goes from page to page, or asks for one part of a page.
test("every staff page, its title and the layout ask who it is before they read anything", async () => {
  expect(files).toHaveLength(9);
  requireStaff.mockRejectedValue(new Error("not found"));
  const props = { params: Promise.resolve({ id: "5b1f7c1e-3a53-4c83-9d0b-1f0f6f0f8a11", lesson: "m01-l1" }), searchParams: Promise.resolve({}) };
  for (const file of files) {
    const { default: render, generateMetadata, metadata } = await import(/* @vite-ignore */ `./${file}`);
    await expect(render(props), file).rejects.toThrow("not found");
    expect(metadata, file).toBeUndefined();
    if (file.endsWith("page.tsx")) await expect(generateMetadata(props), file).rejects.toThrow("not found");
  }
  expect(service).not.toHaveBeenCalled();
});
