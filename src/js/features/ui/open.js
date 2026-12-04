// =============================================================================
// Открытие панелей новых систем через навигацию ядра (ui.open / ui.back)
// =============================================================================

import { bus, EVENTS } from '../core/bus.js';

/** Открыть панель, созданную createPanel(). Работает и в меню, и на паузе. */
export function openPanel(api, tab) {
  const ui = typeof window !== 'undefined' ? window.ui : null;
  const id = api.root.id;
  if (ui?.open) ui.open(id);
  else api.root.classList.remove('hidden');
  if (tab) api.select(tab);
  else if (api.active) api.refresh();
  else if (api._tabs?.length) api.select(api._tabs[0].id);
  bus.emit(EVENTS.UI_OPEN, { id });
}

/** Перерисовать панель, если она сейчас открыта. */
export function refreshIfOpen(api) {
  if (api && !api.root.classList.contains('hidden')) api.refresh();
}
