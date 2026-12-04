import { expect, test } from "@playwright/test";
import {
  createMarkdownProject,
  openMarkdownFile,
  removeMarkdownProject,
  richTextEditor,
  writeProjectFile,
} from "./helpers";

test.describe("wide document mode", () => {
  let projectDir: string;

  test.beforeEach(() => {
    projectDir = createMarkdownProject("wide-mode");
  });

  test.afterEach(() => {
    removeMarkdownProject(projectDir);
  });

  test("widens the document column and persists across reloads", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1800, height: 900 });
    const filePath = writeProjectFile(
      projectDir,
      "wide.md",
      `# Wide\n\n${"A long paragraph of prose. ".repeat(60)}\n`,
    );

    await openMarkdownFile(page, filePath);
    const editor = richTextEditor(page);
    await expect(editor).toContainText("Wide");
    const narrowWidth = (await editor.boundingBox())?.width ?? 0;
    expect(narrowWidth).toBeLessThan(760);

    await page.getByTestId("document-wide-mode-toggle").click();
    await expect
      .poll(async () => (await editor.boundingBox())?.width)
      .toBeGreaterThan(1200);

    await page.reload();
    await expect(richTextEditor(page)).toContainText("Wide");
    await expect(page.getByTestId("document-wide-mode-toggle")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      (await richTextEditor(page).boundingBox())?.width ?? 0,
    ).toBeGreaterThan(1200);
  });
});
