import { afterEach, beforeEach, expect, it } from 'vitest';
import { effectScope } from 'vue';
import { VISION_KEY, useVision } from './useVision';

const root = document.documentElement;
let scope = effectScope();
const open = () => scope.run(() => useVision())!;

beforeEach(() => {
  localStorage.clear();
  scope = effectScope();
});
afterEach(() => scope.stop());

it('включается, меняет настройки, помнит их и выключается без следа', () => {
  const { vision, toggle, change } = open();
  expect(vision.value).toBeNull();
  toggle();
  expect(root.dataset.vision).toBe('150');
  change({ size: '200' });
  change({ spacing: 'wide' });
  expect(open().vision.value).toEqual({ size: '200', spacing: 'wide' });
  toggle();
  expect(root.dataset.vision).toBeUndefined();
  expect(root.dataset.visionSpacing).toBeUndefined();
  expect(localStorage.getItem(VISION_KEY)).toBeNull();
});

it.each(['{oops', '{"size":"900"}', '"200"', '[]'])('повреждённая настройка %s — обычная версия', (saved) => {
  localStorage.setItem(VISION_KEY, saved);
  expect(open().vision.value).toBeNull();
});
