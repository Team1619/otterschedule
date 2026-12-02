import { expect, test, type Locator } from "@playwright/test";
import { signInAs } from "./helpers";

test.use({ viewport: { width: 390, height: 844 } });

/** The row's box and scroll sizes, and the fade widths on each side (px). */
const measure = (row: Locator) =>
  row.evaluate((el) => {
    const s = getComputedStyle(el);
    const px = (name: string) => Number.parseFloat(s.getPropertyValue(name)) || 0;
    return {
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      scrollLeft: el.scrollLeft,
      scrollbar: (el as HTMLElement).offsetHeight - el.clientHeight,
      masked: s.maskImage.includes("gradient"),
      fades: { start: px("--chip-fade-start"), end: px("--chip-fade-end") },
    };
  });
const fades = async (row: Locator) => (await measure(row)).fades;

test("Coverage's subteam chips scroll sideways only, fade at the hidden edge, and keep the selected chip in view", async ({ page }) => {
  await signInAs(page, "member");
  await page.goto("/coverage?week=2027-02-01");
  const row = page.getByRole("navigation", { name: "Filter by subteam" });
  const chips = row.getByRole("link");

  // At the start: no vertical scrolling, no scrollbar, more chips to the right, fade on the right only.
  let m = await measure(row);
  expect(m.scrollHeight).toBe(m.clientHeight);
  expect(m.scrollbar).toBe(0);
  expect(m.scrollWidth).toBeGreaterThan(m.clientWidth);
  expect(m.masked).toBe(true);
  await expect.poll(() => fades(row)).toEqual({ start: 0, end: 32 });

  // It scrolls sideways, and then fades on both sides.
  await row.evaluate((el) => el.scrollBy({ left: 60, behavior: "instant" }));
  await expect.poll(() => fades(row)).toEqual({ start: 32, end: 32 });

  // A subteam far down the list: its chip is selected and scrolled into view.
  const last = chips.last();
  const name = (await last.innerText()).trim();
  await page.goto((await last.getAttribute("href"))!);
  const selected = row.getByRole("link", { name });
  await expect(selected).toHaveAttribute("aria-current", "true");
  await expect.poll(async () => (await measure(row)).scrollLeft).toBeGreaterThan(0);
  const box = (await row.boundingBox())!;
  const chip = (await selected.boundingBox())!;
  expect(chip.x).toBeGreaterThanOrEqual(box.x);
  expect(chip.x + chip.width).toBeLessThanOrEqual(box.x + box.width);
  m = await measure(row);
  expect(m.scrollHeight).toBe(m.clientHeight);
});

test("a focused chip at the edge keeps its whole focus ring inside the row", async ({ page }) => {
  await signInAs(page, "member");
  await page.goto("/coverage?week=2027-02-01");
  const row = page.getByRole("navigation", { name: "Filter by subteam" });
  const first = row.getByRole("link").first();
  await first.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab"); // focus by keyboard, so :focus-visible applies
  await expect(first).toBeFocused();
  const ring = await first.evaluate((el) => {
    const s = getComputedStyle(el);
    return Number.parseFloat(s.outlineWidth) + Number.parseFloat(s.outlineOffset);
  });
  expect(ring).toBeGreaterThan(0);
  const box = (await row.boundingBox())!;
  const chip = (await first.boundingBox())!;
  expect(chip.y - ring).toBeGreaterThanOrEqual(box.y);
  expect(chip.y + chip.height + ring).toBeLessThanOrEqual(box.y + box.height);
  expect(chip.x - ring).toBeGreaterThanOrEqual(box.x);
});
