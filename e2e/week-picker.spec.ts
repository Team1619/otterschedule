import { expect, test, type Page } from "@playwright/test";
import { clearSignups, signInAs, signInAsId, withDb } from "./helpers";

/** A member without a lead role. */
async function aMember() {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `select p.id from "Person" p join "SubteamMembership" m on m."personId" = p.id and m."isPrimary"
       where p.kind = 'MEMBER' and m.role = 'NONE' order by p."displayName" offset 1 limit 1`,
    );
    return rows[0] as { id: string };
  });
}

const picker = (page: Page) => page.getByTestId("week-picker-dialog");
/** A day by its full name, which may go on with its marks (", signed up"). */
const day = (page: Page, name: string) => picker(page).getByRole("button", { name: new RegExp(`^${name}(,|$)`) });

// The season runs from Saturday, Jan 9 to Tuesday, May 4, 2027; Sign up opens on kickoff week.
test("Sign up: the week label opens a picker; any day several weeks ahead goes to its week", async ({ page }) => {
  const a = await aMember();
  await clearSignups([a.id]);
  try {
    await signInAsId(page, a.id);
    // Signed up for Tuesday, Feb 2: the picker marks it.
    await page.goto("/my-shifts?week=2027-02-01");
    await page.locator('[data-date="2027-02-02"]').getByTestId("shift").first().getByTestId("sign-up").getByRole("button").click();
    await expect(page.locator('[data-date="2027-02-02"]').getByTestId("shift").first()).toHaveAttribute("data-state", "signed-up");

    await page.goto("/my-shifts?week=2027-01-04");
    await expect(page.getByTestId("week-label")).toHaveText("Jan 4 – Jan 10");
    await page.getByTestId("week-picker").click();
    await expect(picker(page)).toBeVisible();
    await expect(page.getByTestId("picker-month")).toHaveText("January 2027");
    // Before kickoff is outside the season; the week shown is marked.
    await expect(picker(page).locator('[data-day="2027-01-08"]')).toHaveAttribute("aria-disabled", "true");
    await expect(picker(page).locator('[data-day="2027-01-08"]')).toHaveAccessibleName("Friday, January 8, the week shown, outside the season");
    await expect(page.getByRole("button", { name: "Previous month" })).toBeDisabled();
    // Focus opens on the week's first day in the season.
    await expect(picker(page).locator('[data-day="2027-01-09"]')).toBeFocused();

    await page.getByRole("button", { name: "Next month" }).click();
    await expect(page.getByTestId("picker-month")).toHaveText("February 2027");
    await expect(day(page, "Tuesday, February 2, signed up")).toBeVisible();
    await day(page, "Saturday, February 20").click();
    await expect(page).toHaveURL(/\/my-shifts\?week=2027-02-15$/);
    await expect(page.getByTestId("week-label")).toHaveText("Feb 15 – Feb 21");
    await expect(picker(page)).toBeHidden();
  } finally {
    await clearSignups([a.id]);
  }
});

test("week picker: jump to a month of the season, keyboard, and Escape", async ({ page }) => {
  const a = await aMember();
  await signInAsId(page, a.id);
  await page.goto("/my-shifts?week=2027-01-11");
  await page.getByTestId("week-picker").click();

  // Straight to a month of the season.
  await page.getByTestId("picker-month").click();
  const months = page.getByTestId("picker-months");
  await expect(months.getByRole("button")).toHaveText(["January 2027", "February 2027", "March 2027", "April 2027", "May 2027"]);
  await months.getByRole("button", { name: "April 2027" }).click();
  await expect(page.getByTestId("picker-month")).toHaveText("April 2027");
  await expect(picker(page).locator('[data-day="2027-04-01"]')).toBeFocused();

  // Arrow keys move between days and across months; Page Up goes back a month.
  await page.keyboard.press("ArrowDown"); // Apr 8
  await page.keyboard.press("ArrowRight"); // Apr 9
  await expect(picker(page).locator('[data-day="2027-04-09"]')).toBeFocused();
  await page.keyboard.press("PageUp"); // Mar 9
  await expect(page.getByTestId("picker-month")).toHaveText("March 2027");
  await expect(picker(page).locator('[data-day="2027-03-09"]')).toBeFocused();
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowLeft"); // Mar 1
  await page.keyboard.press("ArrowLeft"); // Feb 28
  await expect(page.getByTestId("picker-month")).toHaveText("February 2027");
  await expect(picker(page).locator('[data-day="2027-02-28"]')).toBeFocused();

  // Escape closes and gives focus back to the label.
  await page.keyboard.press("Escape");
  await expect(picker(page)).toBeHidden();
  await expect(page.getByTestId("week-picker")).toBeFocused();
  await expect(page).toHaveURL(/week=2027-01-11$/);

  // Enter picks the focused day.
  await page.getByTestId("week-picker").click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/week=2027-01-18$/);
});

test("week picker: a modal on phones, and the same picker for a planner editing someone's week", async ({ page }) => {
  const a = await aMember();
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAsId(page, a.id);
  await page.goto("/my-shifts?week=2027-01-11");
  await page.getByTestId("week-picker").click();
  await expect(picker(page)).not.toHaveAttribute("data-docked");
  await expect(picker(page)).toContainText("Choose a week");
  await picker(page).getByRole("button", { name: "Cancel" }).click();
  await expect(picker(page)).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs(page, "planner");
  await page.goto(`/planner/people/${a.id}?week=2027-01-11`);
  await page.getByTestId("week-picker").click();
  await expect(picker(page)).toHaveAttribute("data-docked", "true");
  await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("button", { name: "Next month" }).click();
  await day(page, "Monday, March 1").click();
  await expect(page).toHaveURL(new RegExp(`/planner/people/${a.id}\\?week=2027-03-01$`));
  await expect(page.getByTestId("week-label")).toHaveText("Mar 1 – Mar 7");
});
