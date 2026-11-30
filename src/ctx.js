import { TYPES, SETTINGS_DEFAULT } from './data/config.js';

export { SETTINGS_DEFAULT };
// Engine context for the signed-in user. `now` honours the demo clock offset.
// `lookup` resolves other records (closure rules, linked CAPA / CC); `created`
// collects linked records raised by the workflow during one action.
export function makeCtx(user, { settings = SETTINGS_DEFAULT, counters, now = new Date(), outbox = [], records = [] } = {}) {
  const created = [];
  return {
    user, now, settings: { ...SETTINGS_DEFAULT, ...settings }, outbox, created,
    lookup: (id) => created.find((r) => r.id === id) || records.find((r) => r.id === id) || null,
    nextNumber: (type, temp = false) => {
      const yy = String(now.getFullYear()).slice(2);
      const key = temp ? `${type}_tmp` : type;
      counters.num[key] ||= {};
      counters.num[key][yy] = (counters.num[key][yy] || 0) + 1;
      return `${TYPES[type].prefix}-${temp ? 'TMP-' : ''}${yy}-${String(counters.num[key][yy]).padStart(3, '0')}`;
    },
  };
}
