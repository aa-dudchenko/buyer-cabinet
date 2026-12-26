import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import BaseButton from './BaseButton.vue';
import FilterTabs from './FilterTabs.vue';
import ToastRegion from './ToastRegion.vue';

it('BaseButton: без href — кнопка, не отправляющая формы; с href — ссылка', () => {
  const button = mount(BaseButton, { props: { variant: 'primary' }, slots: { default: 'Да' } });
  expect(button.element.tagName).toBe('BUTTON');
  expect(button.attributes('type')).toBe('button');
  const link = mount(BaseButton, { props: { variant: 'quiet', href: 'tel:+7' }, attrs: { download: 'a.pdf' } });
  expect(link.element.tagName).toBe('A');
  expect(link.attributes()).toMatchObject({ href: 'tel:+7', download: 'a.pdf' });
  expect(link.attributes('type')).toBeUndefined();
});

it('BaseButton: заблокированная кнопка не срабатывает', async () => {
  const onClick = vi.fn();
  const button = mount(BaseButton, { props: { variant: 'secondary' }, attrs: { disabled: true, onClick } });
  await button.trigger('click');
  expect(onClick).not.toHaveBeenCalled();
});

it('FilterTabs: выбранная вкладка помечена, клик сообщает новую', async () => {
  const tabs = mount(FilterTabs, {
    props: { modelValue: 'a', label: 'Показать', tabs: [{ id: 'a', label: 'Все', count: 2 }, { id: 'b', label: 'Часть', count: 1 }] },
  });
  const [first, second] = tabs.findAll('button');
  expect(first!.attributes('aria-pressed')).toBe('true');
  await second!.trigger('click');
  expect(tabs.emitted('update:modelValue')).toEqual([['b']]);
});

it('ToastRegion: живой регион есть и без сообщения', () => {
  const region = mount(ToastRegion, { props: { toast: null } });
  expect(region.find('[role="status"][aria-live="polite"]').exists()).toBe(true);
  expect(region.text()).toBe('');
});
