import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

const png = readFileSync(
  resolve(__dirname, '../packages/webapp/public/logo192.png'),
);

/**
 * Override the image preference for this page without changing the organization.
 */
async function setImagePreference(page: Page, enabled: boolean) {
  await page.route(
    '**/api/settings',
    /**
     * Append the test setting to the existing preferences.
     */
    async (route) => {
      const response = await route.fetch();
      const settings = await response.json();
      const preference = {
        group: 'items',
        key: 'item_images_enabled',
        value: enabled,
      };
      await route.fulfill({ response, json: [...settings, preference] });
    },
  );
}

/**
 * Build a library image in the API's wire format.
 */
function libraryImage(id: number, name: string) {
  return {
    id,
    type: 'other',
    origin_name: name,
    thumbnail_uri: '/logo192.png',
  };
}

/**
 * Serve the unlinked image library and keep new uploads in memory for this test.
 */
async function openItemForm(page: Page, path = '/items/new') {
  await setImagePreference(page, true);
  const images = [
    libraryImage(3, 'front.png'),
    libraryImage(2, 'rear.png'),
    libraryImage(1, 'extra.png'),
  ];
  await page.route(
    '**/api/items/images/unlinked*',
    /**
     * Simulate a successful upload and expose it to subsequent library requests.
     */
    async (route) => {
      if (route.request().method() === 'POST') {
        const cover = libraryImage(4, 'cover.png');
        images.unshift(cover);
        await route.fulfill({ json: { images: [cover] } });
        return;
      }
      await route.fulfill({ json: { images } });
    },
  );
  await page.goto(path);
  const row = page.getByRole('region', { name: 'Images' });
  const add = row.getByRole('button', { name: 'Upload image' });
  const dialog = page.getByRole('dialog', { name: 'Select images' });
  await expect(add).toBeVisible({ timeout: 30_000 });
  return { images: row, add, dialog };
}

/**
 * Choose a named image through the dialog's upload button.
 */
async function uploadCover(dialog: Locator) {
  const [chooser] = await Promise.all([
    dialog.page().waitForEvent('filechooser'),
    dialog.getByRole('button', { name: 'Upload image' }).click(),
  ]);
  // Reuse PNG content with a distinguishable filename.
  await chooser.setFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: png,
  });
}

/** Only confirmed selections should appear on the item form. */
test('searches unlinked images and discards cancelled selections', async ({
  page,
}) => {
  const { images, add, dialog } = await openItemForm(page);
  await add.click();
  const first = dialog.getByRole('button', { name: 'front.png' });
  const rear = dialog.getByRole('button', { name: 'rear.png' });
  await expect(first).toBeVisible();
  await dialog.getByPlaceholder('Search images').fill('rear');
  await expect(first).toHaveCount(0);
  await rear.click();
  await expect(rear).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(images.getByRole('img')).toHaveCount(0);
  await expect(page.getByText('Item name is a required field')).toHaveCount(0);

  await add.click();
  await expect(rear).toHaveAttribute('aria-pressed', 'false');
  await first.click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(images.getByAltText('front.png')).toBeVisible();
  await add.click();
  await expect(rear).toBeVisible();
  await expect(first).toHaveCount(0);
});

/** Cancel a fresh upload, then choose it from the refreshed library in list view. */
test('keeps cancelled uploads available for later selection', async ({
  page,
}) => {
  const { images, add, dialog } = await openItemForm(page);
  await add.click();
  await uploadCover(dialog);
  const cover = dialog.getByRole('button', { name: 'cover.png' });
  await expect(cover).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(images.getByRole('img')).toHaveCount(0);
  await add.click();
  await dialog.getByRole('button', { name: 'List view' }).click();
  await expect(cover).toHaveAttribute('aria-pressed', 'false');
  await cover.click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(images.getByAltText('cover.png')).toBeVisible();
});

/** Exercise the ordered gallery without front or rear selectors on the new item form. */
test('manages thumbnails above the item details', async ({ page }) => {
  const { images, add, dialog } = await openItemForm(page);
  await expect(page.getByRole('tab', { name: 'Images' })).toHaveCount(0);
  const basic = page.locator('[data-section-id="primary"]');
  await expect(basic.getByRole('region', { name: 'Images' })).toBeVisible();
  const tile = await add.boundingBox();
  const heading = await basic
    .getByRole('heading', { name: 'Basic details' })
    .boundingBox();
  expect(tile!.x).toBe(heading!.x);
  expect(tile!.y + tile!.height).toBeLessThan(heading!.y);

  await add.click();
  for (const name of ['front.png', 'rear.png', 'extra.png']) {
    await dialog.getByRole('button', { name }).click();
  }
  const done = dialog.getByRole('button', { name: 'Done' });
  await done.click();
  await expect(images.getByRole('img')).toHaveCount(3);
  await expect(images.getByRole('combobox')).toHaveCount(0);
  await expect(images.getByRole('img').first()).toHaveAttribute(
    'alt',
    'front.png',
  );
  await images.getByRole('button', { name: 'Replace front.png' }).click();
  await uploadCover(dialog);
  await expect(
    dialog.getByRole('button', { name: 'cover.png' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await done.click();
  await expect(images.getByAltText('cover.png')).toBeVisible();
  await expect(images.getByAltText('front.png')).toHaveCount(0);
  await images.getByRole('button', { name: 'Remove rear.png' }).click();
  await expect(
    images.getByRole('button', { name: 'Replace extra.png' }),
  ).toHaveCount(1);
  await expect(images.getByRole('img')).toHaveCount(2);
  await expect(images.getByRole('img').first()).toHaveAttribute(
    'alt',
    'cover.png',
  );
  await images.getByRole('button', { name: 'Remove cover.png' }).click();
  await expect(images.getByRole('img').first()).toHaveAttribute(
    'alt',
    'extra.png',
  );
});

/**
 * Open an editable item with saved front, rear and additional images.
 */
async function openSavedItem(page: Page) {
  const item = {
    id: 42,
    name: 'Desk',
    type: 'service',
    unit: 'piece',
    sellable: false,
    purchasable: false,
    images: [
      { ...libraryImage(5, 'original.png'), type: 'front' },
      { ...libraryImage(7, 'back.png'), type: 'rear' },
      libraryImage(6, 'side.png'),
    ],
  };
  await page.route(
    '**/api/items/42',
    /**
     * Serve a saved item and intercept updates without changing the organization.
     */
    (route) =>
      route.fulfill({
        json: route.request().method() === 'PUT' ? { id: item.id } : item,
      }),
  );
  return openItemForm(page, '/items/42/edit');
}

/**
 * Save the edit and return the request body in the API's wire format.
 */
async function saveItemEdit(page: Page) {
  const [request] = await Promise.all([
    page.waitForRequest(
      /**
       * Capture the item update after confirmation.
       */
      (req) => req.method() === 'PUT' && req.url().endsWith('/api/items/42'),
    ),
    page.getByRole('button', { name: 'Edit', exact: true }).click(),
  ]);
  return request.postDataJSON();
}

/** Verify that replacing the first photo sends its new ID first and unlinks both old pictures. */
test('saves image links and removals without resending previews', async ({
  page,
}) => {
  const { images, dialog } = await openSavedItem(page);
  await images.getByRole('button', { name: 'Remove side.png' }).click();
  await images.getByRole('button', { name: 'Replace original.png' }).click();
  await dialog.getByRole('button', { name: 'front.png' }).click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  const body = await saveItemEdit(page);
  expect(body.image_links).toEqual([{ id: 3, type: 'other' }]);
  expect(body.removed_image_ids).toEqual([6, 5]);
  expect(body.image_order).toEqual([3, 7]);
  expect(body).not.toHaveProperty('image_draft');
  expect(body).not.toHaveProperty('images');
});

/** Restore a replaced picture, then promote it by removing the thumbnails before it. */
test('keeps the first remaining image as the list thumbnail', async ({
  page,
}) => {
  const { images, dialog } = await openSavedItem(page);
  await images.getByRole('button', { name: 'Replace side.png' }).click();
  await dialog.getByRole('button', { name: 'rear.png' }).click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await images.getByRole('button', { name: 'Remove rear.png' }).click();
  await images.getByRole('button', { name: 'Remove original.png' }).click();
  await images.getByRole('button', { name: 'Remove back.png' }).click();
  await expect(images.getByRole('img')).toHaveAttribute('alt', 'side.png');
  const body = await saveItemEdit(page);
  expect(body.image_order).toEqual([6]);
  expect(body.removed_image_ids).toEqual([5, 7]);
  expect(body).not.toHaveProperty('image_links');
});

/** Reorder just the saved pictures without relinking them. */
test('moves a focused thumbnail with the arrow keys', async ({ page }) => {
  const { images } = await openSavedItem(page);
  const original = images.getByRole('group', { name: /original\.png/ });
  await original.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(original).toBeFocused();
  await expect(original).toHaveAttribute('title', 'original.png');
  await expect(images.getByRole('img').last()).toHaveAttribute(
    'alt',
    'original.png',
  );
  const body = await saveItemEdit(page);
  expect(body.image_order).toEqual([7, 6, 5]);
  expect(body).not.toHaveProperty('image_links');
  expect(body).not.toHaveProperty('removed_image_ids');
});

/** Drag a new upload ahead of saved pictures without uploading or linking them again. */
test('saves the dragged order of new and saved thumbnails', async ({
  page,
}) => {
  const { images, add, dialog } = await openSavedItem(page);
  let uploads = 0;
  page.on(
    'request',
    /**
     * Count both library uploads and direct uploads to this item.
     */
    (request) => {
      if (
        request.method() === 'POST' &&
        /\/api\/items\/(?:42\/)?images\b/.test(request.url())
      ) {
        uploads++;
      }
    },
  );
  await add.click();
  await uploadCover(dialog);
  await expect(
    dialog.getByRole('button', { name: 'cover.png' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Done' }).click();
  const thumbnails = images.getByRole('img');
  await expect(thumbnails).toHaveCount(4);
  await expect(thumbnails.last()).toHaveAttribute('alt', 'cover.png');
  const start = await thumbnails.last().boundingBox();
  const end = await thumbnails.first().boundingBox();
  await page.mouse.move(
    start!.x + start!.width / 2,
    start!.y + start!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(end!.x + end!.width / 2, end!.y + end!.height / 2, {
    steps: 20,
  });
  await page.mouse.up();

  await expect(dialog).toBeHidden();
  await expect(thumbnails).toHaveCount(4);
  const names = ['cover.png', 'original.png', 'back.png', 'side.png'];
  for (const [index, name] of names.entries()) {
    await expect(thumbnails.nth(index)).toHaveAttribute('alt', name);
  }
  const body = await saveItemEdit(page);
  expect(body.image_order).toEqual([4, 5, 7, 6]);
  expect(body.image_links).toEqual([{ id: 4, type: 'other' }]);
  expect(body.removed_image_ids ?? []).toEqual([]);
  expect(uploads).toBe(1);
});

/** Wait for the details before checking that no upload control was mounted. */
test('hides the uploader when item images are disabled', async ({ page }) => {
  await setImagePreference(page, false);
  await page.goto('/items/new');
  await expect(page.getByRole('tab', { name: 'Basic' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('region', { name: 'Images' })).toHaveCount(0);
});
