import { expect, test } from "@playwright/test";
import {
  createMarkdownProject,
  openMarkdownFile,
  readProjectFile,
  removeMarkdownProject,
  richTextEditor,
  writeProjectFile,
} from "./helpers";

test.describe("tables with pipes", () => {
  let projectDir: string;

  test.beforeEach(() => {
    projectDir = createMarkdownProject("table-pipes");
  });

  test.afterEach(() => {
    removeMarkdownProject(projectDir);
  });

  test("shows escaped-pipe tables and keeps following blocks across saves", async ({
    page,
  }) => {
    const filePath = writeProjectFile(
      projectDir,
      "tables.md",
      [
        "| App | Notes |",
        "| --- | --- |",
        "| Foo | a \\|\\| b |",
        "",
        "<!-- source note -->",
        "",
        "### Next",
        "",
        "| Key | Val |",
        "| --- | --- |",
        "| One | Two |",
        "",
        "```html",
        "<!-- code -->",
        "```",
        "",
        "Last line",
        "",
      ].join("\n"),
    );
    const editor = richTextEditor(page);

    // Saving drops blank lines around headings, so damage shows after a reload.
    // Typed text is saved as a suggestion, hence the loose match on it.
    for (const addition of ["first", "second"]) {
      await openMarkdownFile(page, filePath, "rich-text");
      await expect(editor.getByRole("table")).toHaveCount(2);
      const cell = editor.getByRole("cell", { name: "a || b" });
      await expect(cell).toBeVisible();
      expect((await cell.boundingBox())?.height).toBeGreaterThan(10);
      await expect(
        editor.getByRole("heading", { name: "Next", exact: true }),
      ).toBeVisible();

      await editor.getByText("Last line").click();
      await page.keyboard.press("End");
      await page.keyboard.type(addition);
      await expect
        .poll(() => readProjectFile(projectDir, "tables.md"))
        .toContain(addition);
    }

    const saved = readProjectFile(projectDir, "tables.md");
    expect(saved).toContain("| Foo | a \\|\\| b |\n");
    expect(saved).toContain("<!-- source note -->\n### Next\n| Key | Val |\n");
    expect(saved).toContain("```html\n<!-- code -->\n```\n");
  });
});
