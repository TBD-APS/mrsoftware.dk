import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

const source = await readFile(new URL('../../commercial/src/scripts/inline-field.mjs', import.meta.url), 'utf8');

// Loads the click-to-edit field on a blank page. Without field-sizing, the script
// fallback that grows a text area runs, as in browsers that lack the CSS property.
async function load(page, { fieldSizing = true } = {}) {
  await page.setContent('<!doctype html><html lang="en"><body><form></form></body></html>');
  await page.addScriptTag({ type: 'module', content: `${fieldSizing ? '' : 'CSS.supports = () => false;\n'}${source}\nwindow.inline = { inlineField };` });
  await page.waitForFunction(() => window.inline);
}

test('a field given no value is empty, unchanged, and Cancel keeps it empty', async ({ page }) => {
  await load(page);
  const state = await page.evaluate(() => {
    const { field, input, cancel } = window.inline.inlineField({ id: 'name', label: 'Name', value: null });
    document.querySelector('form').append(field);
    const dirty = field.dataset.dirty;
    cancel.click();
    return { dirty, value: input.value, saved: input.dataset.savedValue };
  });
  expect(state).toEqual({ dirty: 'false', value: '', saved: '' });
});

test('Escape cancels a change, and leaves the key to the page when nothing changed', async ({ page }) => {
  await load(page);
  await page.evaluate(() => {
    const { field } = window.inline.inlineField({ id: 'name', label: 'Name', value: 'Saved' });
    document.querySelector('form').append(field);
    document.addEventListener('keydown', event => { if (event.key === 'Escape') window.escapePrevented = event.defaultPrevented; });
  });
  const input = page.locator('#name');
  await input.press('Escape');
  expect(await page.evaluate(() => window.escapePrevented)).toBe(false);
  await input.fill('Changed');
  await input.press('Escape');
  expect(await page.evaluate(() => window.escapePrevented)).toBe(true);
  await expect(input).toHaveValue('Saved');
});

test('Escape reverts an edit that only differs from the saved text in a way the field ignores', async ({ page }) => {
  await load(page);
  await page.evaluate(() => {
    const { field } = window.inline.inlineField({ id: 'name', label: 'Name', value: 'Saved', normalizeValue: text => text.trim().toLowerCase() });
    document.querySelector('form').append(field);
  });
  const input = page.locator('#name');
  await input.fill(' SAVED ');
  await expect(page.locator('.inline-field')).toHaveAttribute('data-dirty', 'false');
  await input.press('Escape');
  await expect(input).toHaveValue('Saved');
});

test('Escape on an unchanged text area whose saved text has CRLF line breaks is left to the page', async ({ page }) => {
  await load(page);
  await page.evaluate(() => {
    const { field } = window.inline.inlineField({ id: 'body', label: 'Body', value: 'One\r\nTwo', multiline: true });
    document.querySelector('form').append(field);
    document.addEventListener('keydown', event => { if (event.key === 'Escape') window.escapePrevented = event.defaultPrevented; });
  });
  await page.locator('#body').press('Escape');
  expect(await page.evaluate(() => window.escapePrevented)).toBe(false);
});

test('without field-sizing, a long text drawn before it is on the page grows to fit once shown', async ({ page }) => {
  await load(page, { fieldSizing: false });
  const size = await page.evaluate(async () => {
    const { field, input } = window.inline.inlineField({ id: 'body', label: 'Body', value: 'One\nTwo\nThree\nFour', multiline: true });
    // Let the first fit run while the field is still detached.
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    document.querySelector('form').append(field);
    await new Promise(resolve => setTimeout(resolve, 100));
    return { shown: input.clientHeight, needed: input.scrollHeight };
  });
  expect(size.shown).toBeGreaterThanOrEqual(size.needed);
});
