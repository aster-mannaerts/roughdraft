import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  createMarkdownProject,
  openMarkdownFile,
  removeMarkdownProject,
  richTextEditor,
  selectRichText,
  writeProjectFile,
} from "./helpers";

// Behaviour under test: wide mode widens the document column without breaking
// the review rail, the wide-table wrapper, or page-level overflow. The risk is
// purely geometric and viewport/theme dependent, so this is a browser test with
// real boundingBox assertions (slower, but the only layer that is predictive).

const paragraph = "Review feedback stays inline in the markdown file. ".repeat(
  14,
);
const columns = Array.from({ length: 30 }, (_, i) => `Column ${i + 1}`);
const tableRows = Array.from(
  { length: 3 },
  (_, r) =>
    `| ${columns.map((_, c) => `r${r + 1}c${c + 1} longer cell text`).join(" | ")} |`,
);
const fixture = [
  "# Wide fixture",
  "",
  `First {==anchor one==}{>>Comment one<<}{#c1} ${paragraph}`,
  "",
  `| ${columns.join(" | ")} |`,
  `| ${columns.map(() => "---").join(" | ")} |`,
  ...tableRows,
  "",
  `Second {==anchor two==}{>>Comment two<<}{#c2} ${paragraph}`,
  "",
  paragraph,
  "",
  `Third {==anchor three==}{>>Comment three<<}{#c3} ${paragraph}`,
  "",
  "---",
  "comments:",
  ...["c1", "c2", "c3"].flatMap((id) => [
    `  ${id}:`,
    "    by: Reviewer",
    '    at: "2026-12-04T10:00:00.000Z"',
  ]),
  "",
].join("\n");

const viewports = [
  { width: 2560, height: 1200, rail: true },
  { width: 1280, height: 800, rail: true },
  { width: 1000, height: 800, rail: false },
];

async function box(locator: Locator) {
  const b = await locator.first().boundingBox();
  if (!b) throw new Error("element has no bounding box");
  return b;
}

function anchor(page: Page, text: string) {
  return page
    .locator(".comment-anchor[data-comment-ids]")
    .filter({ hasText: text });
}

function tableWrapper(page: Page) {
  // No testid exists for the Tiptap table wrapper; the class is the contract.
  return page.locator(".tiptap .tableWrapper"); // selector-check-ignore
}

const anchorText: Record<string, string> = {
  c1: "anchor one",
  c2: "anchor two",
  c3: "anchor three",
};

async function assertLayoutSound(page: Page, rail: boolean) {
  const viewportWidth = page.viewportSize()?.width ?? 0;
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, "no page-level horizontal overflow").toBeLessThanOrEqual(0);

  const editor = await box(page.getByTestId("rich-text-editor"));
  const wrapper = await box(tableWrapper(page));
  expect(
    wrapper.x + wrapper.width,
    "table wrapper stays inside editor",
  ).toBeLessThanOrEqual(editor.x + editor.width + 1);
  const scrolls = await tableWrapper(page)
    .first()
    .evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(scrolls, "wide table scrolls inside its wrapper").toBe(true);

  if (!rail) {
    // Stacked layout: the rail is hidden; selecting an anchor shows that
    // comment in a list above the document card.
    await anchor(page, "anchor one").click();
    await expect(page.getByTestId("document-comment-fallback")).toBeVisible();
    const list = await box(page.getByTestId("document-comment-fallback"));
    const card = await box(page.getByTestId("document-content-card"));
    expect(
      list.y + list.height,
      "comment list above the card",
    ).toBeLessThanOrEqual(card.y + 1);
    expect(
      list.x + list.width,
      "comment list inside viewport",
    ).toBeLessThanOrEqual(viewportWidth);
    return;
  }
  for (const id of ["c1", "c2", "c3"]) {
    const thread = page.getByTestId(`comment-thread-${id}`);
    await expect(thread).toBeVisible();
    const t = await thread.boundingBox();
    if (!t) throw new Error(`thread ${id} has no box`);
    expect(t.x, `${id} thread right of document`).toBeGreaterThanOrEqual(
      editor.x + editor.width,
    );
    expect(t.x + t.width, `${id} thread inside viewport`).toBeLessThanOrEqual(
      viewportWidth,
    );
    const anchorBox = await box(anchor(page, anchorText[id] as string));
    // Both boxes are viewport-relative, so they share a coordinate space.
    expect(
      Math.abs(t.y - anchorBox.y),
      `${id} aligned with its anchor`,
    ).toBeLessThan(120);
  }
  const railBox = await box(page.getByTestId("document-review-rail"));
  expect(railBox.x, "rail does not overlap document").toBeGreaterThanOrEqual(
    editor.x + editor.width,
  );
}

test.describe("wide document mode", () => {
  let projectDir: string;
  let filePath: string;

  test.beforeEach(() => {
    projectDir = createMarkdownProject("wide-mode");
    filePath = writeProjectFile(projectDir, "wide.md", fixture);
  });

  test.afterEach(() => {
    removeMarkdownProject(projectDir);
  });

  for (const scheme of ["light", "dark"] as const) {
    for (const { width, height, rail } of viewports) {
      test(`${width}x${height} ${scheme}: narrow, wide, persists, rail and table sound`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme: scheme });
        await openMarkdownFile(page, filePath);
        const editor = richTextEditor(page);
        await expect(editor).toContainText("Wide fixture");
        await expect(anchor(page, "anchor one")).toBeVisible();

        const toggle = page.getByTestId("document-wide-mode-toggle");
        await expect(toggle).toHaveAttribute("aria-pressed", "false");
        const narrow = (await editor.boundingBox())?.width ?? 0;
        expect(narrow, "default is the narrow column").toBeLessThan(760);
        await assertLayoutSound(page, rail);

        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-pressed", "true");
        await expect
          .poll(async () => (await editor.boundingBox())?.width ?? 0)
          .toBeGreaterThan(narrow + 100);
        await expect(anchor(page, "anchor one")).toBeVisible();
        await page.waitForTimeout(400);
        await assertLayoutSound(page, rail);

        // selection popover with several comments present
        await selectRichText(page, "anchor two");
        const comment = page.getByTestId("selection-menu-action-comment");
        await expect(comment).toBeVisible();
        const pop = await comment.boundingBox();
        expect(pop).not.toBeNull();
        expect(
          (pop?.x ?? -1) >= 0 && (pop?.x ?? 0) + (pop?.width ?? 0) <= width,
        ).toBe(true);
        if (rail) {
          const c2 = await page.getByTestId("comment-thread-c2").boundingBox();
          const p = pop as NonNullable<typeof pop>;
          const overlaps =
            c2 &&
            p.x < c2.x + c2.width &&
            p.x + p.width > c2.x &&
            p.y < c2.y + c2.height &&
            p.y + p.height > c2.y;
          expect(
            overlaps,
            "selection popover does not cover the rail",
          ).toBeFalsy();
        }

        await page.reload();
        await expect(richTextEditor(page)).toContainText("Wide fixture");
        await expect(toggle).toHaveAttribute("aria-pressed", "true");
        await page.waitForTimeout(400);
        await assertLayoutSound(page, rail);

        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-pressed", "false");
        await expect
          .poll(async () => (await editor.boundingBox())?.width ?? 0)
          .toBeLessThan(760);
      });
    }
  }
});
