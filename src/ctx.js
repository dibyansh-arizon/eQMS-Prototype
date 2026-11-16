import { TYPES, SETTINGS_DEFAULT } from './data/config.js';

export { SETTINGS_DEFAULT };
// Engine context for the signed-in user. `now` honours the demo clock offset.
export function makeCtx(user, { settings = SETTINGS_DEFAULT, counters, now = new Date(), outbox = [] } = {}) {
  return {
    user, now, settings, outbox,
    nextNumber: (type) => {
      const yy = String(now.getFullYear()).slice(2);
      counters.num[type] ||= {};
      counters.num[type][yy] = (counters.num[type][yy] || 0) + 1;
      return `${TYPES[type].prefix}-${yy}-${String(counters.num[type][yy]).padStart(3, '0')}`;
    },
  };
}
