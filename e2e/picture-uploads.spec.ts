import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { signInAs, signInAsId, withDb } from "./helpers";

// Pictures over the old 1 MB limit, like a phone photo: shrunk in the browser, re-encoded on the
// server, stored without their metadata. Fake people and generated images only.

/** A 1600 × 1200 JPEG of random pixels (they compress badly), with a camera make and a location. */
async function phonePhoto() {
  const w = 1600;
  const h = 1200;
  const pixels = Buffer.from(Array.from({ length: w * h * 3 }, () => Math.floor(Math.random() * 256)));
  const buffer = await sharp(pixels, { raw: { width: w, height: h, channels: 3 } })
    .withExif({ IFD0: { Make: "FakePhone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "45/1 30/1 0/1" } })
    .jpeg({ quality: 95 })
    .toBuffer();
  expect(buffer.length).toBeGreaterThan(1024 * 1024);
  return buffer;
}

async function aMember(offset: number) {
  const p = (
    await withDb((db) =>
      db.query(`select id from "Person" where kind = 'MEMBER' and active and not "isAdmin" order by "displayName" limit 1 offset $1`, [offset]),
    )
  ).rows[0] as { id: string };
  await withDb((db) => db.query(`delete from "PersonPhoto" where "personId" = $1`, [p.id]));
  await withDb((db) => db.query(`update "Person" set "photoOptOut" = false where id = $1`, [p.id]));
  return p;
}

const stored = async (personId: string) =>
  (await withDb((db) => db.query(`select "contentType", length(data) as bytes, position('FakePhone'::bytea in data) as make from "PersonPhoto" where "personId" = $1`, [personId])))
    .rows[0] as { contentType: string; bytes: number; make: number } | undefined;

const pictureForm = (page: Page) => page.locator("form", { has: page.locator('input[name="photo"]') });

test("Admin → People: a picture over 1 MB is shrunk before upload, saved and shown, without its EXIF", async ({ page }) => {
  const p = await aMember(3);
  try {
    await signInAs(page, "admin");
    await page.goto(`/admin/people/${p.id}`);
    const form = pictureForm(page);
    const input = form.locator('input[type="file"]');
    await input.setInputFiles({ name: "IMG_0042.jpg", mimeType: "image/jpeg", buffer: await phonePhoto() });
    await page.getByTestId("photo-save").click();
    // The browser replaces the file with a small one before it is sent.
    await expect.poll(() => input.evaluate((el: HTMLInputElement) => el.files?.[0]?.size ?? 0)).toBeLessThan(300 * 1024);
    await form.getByRole("button", { name: "Upload a picture" }).click();
    await expect(form.getByRole("status")).toHaveText("Picture saved.");

    const row = await stored(p.id);
    expect(row).toMatchObject({ contentType: "image/webp", make: 0 });
    expect(row!.bytes).toBeLessThan(300 * 1024);
    await page.reload();
    const img = page.locator(`img[src^="/people/${p.id}/photo"]`).first();
    await expect(img).toBeVisible();
    expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(512);
  } finally {
    await withDb((db) => db.query(`delete from "PersonPhoto" where "personId" = $1`, [p.id]));
  }
});

test("Settings: a picture over 1 MB that the browser does not shrink is re-encoded by the server", async ({ page }) => {
  const p = await aMember(4);
  try {
    await signInAsId(page, p.id);
    await page.goto("/settings");
    const profile = page.getByTestId("settings-profile");
    // A type the browser step leaves alone, so the full 1.5 MB or so goes to the server.
    const buffer = await phonePhoto();
    const input = profile.locator('input[type="file"]');
    await input.setInputFiles({ name: "photo.bin", mimeType: "application/octet-stream", buffer });
    expect(await input.evaluate((el: HTMLInputElement) => el.files?.[0]?.size)).toBe(buffer.length);
    await profile.getByRole("button", { name: "Upload a picture" }).click();
    await expect(profile.getByRole("status")).toHaveText("Picture saved.");
    await expect(page.getByTestId("viewer-name").getByTestId("avatar-photo")).toBeVisible();
    expect(await stored(p.id)).toMatchObject({ contentType: "image/webp", make: 0 });
  } finally {
    await withDb((db) => db.query(`delete from "PersonPhoto" where "personId" = $1`, [p.id]));
  }
});

const storedSize = async (personId: string) => {
  const row = (await withDb((db) => db.query(`select data from "PersonPhoto" where "personId" = $1`, [personId]))).rows[0] as { data: Buffer } | undefined;
  if (!row) return undefined;
  const { width, height } = await sharp(row.data).metadata();
  return { width, height };
};

test("Settings: crop, turn, straighten and zoom a picture before upload; the stored picture is a 512 px square", async ({ page }) => {
  const p = await aMember(5);
  try {
    await signInAsId(page, p.id);
    await page.goto("/settings");
    const profile = page.getByTestId("settings-profile");
    const input = profile.locator('input[type="file"]');
    await input.setInputFiles({ name: "IMG_0043.jpg", mimeType: "image/jpeg", buffer: await phonePhoto() });

    const editor = page.getByTestId("photo-editor");
    await expect(editor).toBeVisible();
    await editor.getByTestId("photo-turn-right").click();
    await editor.getByRole("slider", { name: "Rotation" }).fill("12");
    await expect(editor.getByRole("slider", { name: "Rotation" })).toHaveAttribute("aria-valuetext", "12 degrees");
    await editor.getByRole("slider", { name: "Zoom" }).fill("180");
    await expect(editor.getByRole("slider", { name: "Zoom" })).toHaveAttribute("aria-valuetext", "180 percent");
    // The keyboard moves the picture and zooms too.
    await editor.getByTestId("photo-frame").focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("+");
    await expect(editor.getByRole("slider", { name: "Zoom" })).toHaveAttribute("aria-valuetext", "190 percent");
    await page.getByTestId("photo-save").click();
    await expect(editor).toHaveCount(0);

    await expect(profile.getByTestId("photo-preview")).toBeVisible();
    const chosen = await input.evaluate((el: HTMLInputElement) => ({ type: el.files?.[0]?.type, size: el.files?.[0]?.size ?? 0 }));
    expect(["image/webp", "image/jpeg"]).toContain(chosen.type);
    await profile.getByRole("button", { name: "Upload a picture" }).click();
    await expect(profile.getByRole("status")).toHaveText("Picture saved.");
    expect(await storedSize(p.id)).toEqual({ width: 512, height: 512 });
  } finally {
    await withDb((db) => db.query(`delete from "PersonPhoto" where "personId" = $1`, [p.id]));
  }
});

test("Settings: Cancel in the picture editor keeps the current picture", async ({ page }) => {
  const p = await aMember(6);
  try {
    await signInAsId(page, p.id);
    await page.goto("/settings");
    const profile = page.getByTestId("settings-profile");
    const input = profile.locator('input[type="file"]');
    await input.setInputFiles({ name: "first.jpg", mimeType: "image/jpeg", buffer: await phonePhoto() });
    await page.getByTestId("photo-save").click();
    await profile.getByRole("button", { name: "Upload a picture" }).click();
    await expect(profile.getByRole("status")).toHaveText("Picture saved.");
    const before = (await withDb((db) => db.query(`select md5(data) as sum from "PersonPhoto" where "personId" = $1`, [p.id]))).rows[0];

    await input.setInputFiles({ name: "second.jpg", mimeType: "image/jpeg", buffer: await phonePhoto() });
    await page.getByTestId("photo-cancel").click();
    await expect(page.getByTestId("photo-editor")).toHaveCount(0);
    expect(await input.evaluate((el: HTMLInputElement) => el.files?.length ?? 0)).toBe(0);
    await page.reload();
    await expect(page.getByTestId("viewer-name").getByTestId("avatar-photo")).toBeVisible();
    const after = (await withDb((db) => db.query(`select md5(data) as sum from "PersonPhoto" where "personId" = $1`, [p.id]))).rows[0];
    expect(after).toEqual(before);
  } finally {
    await withDb((db) => db.query(`delete from "PersonPhoto" where "personId" = $1`, [p.id]));
  }
});
