/** List entries allowed in one request, added up over the whole body. Real flows have far fewer. */
export const MAX_LIST_ENTRIES = 20_000;
/** Fields allowed in any one object of a request. The largest object in a real flow has a few dozen. */
export const MAX_OBJECT_FIELDS = 2_000;

/**
 * True when the lists in `value` hold more than `limit` entries together. Checked before a body
 * is validated, because the validator looks at and reports on every entry.
 */
export function hasTooManyEntries(value: unknown, limit = MAX_LIST_ENTRIES): boolean {
  let entries = 0;
  const todo = [value];
  while (todo.length > 0) {
    const next = todo.pop();
    if (Array.isArray(next)) {
      entries += next.length;
      if (entries > limit) return true;
    } else if (!next || typeof next !== 'object') continue;
    for (const child of Object.values(next as object)) if (child && typeof child === 'object') todo.push(child);
  }
  return false;
}

/** True when any object in `value` has more than `limit` fields. For the same reason as above. */
export function hasTooManyFields(value: unknown, limit = MAX_OBJECT_FIELDS): boolean {
  const todo = [value];
  while (todo.length > 0) {
    const next = todo.pop();
    if (!next || typeof next !== 'object') continue;
    const children = Object.values(next);
    if (!Array.isArray(next) && children.length > limit) return true;
    for (const child of children) if (child && typeof child === 'object') todo.push(child);
  }
  return false;
}
