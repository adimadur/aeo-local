/**
 * Bounded-concurrency map. Runs `fn` over `items` with at most `limit`
 * promises in flight at once. Results array preserves input order.
 *
 * Workers each pull the next index off a shared cursor — so slow items
 * don't block fast ones and overall wall time approaches
 * `ceil(items.length / limit) × avg(item_time)`.
 */
export async function pMap<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, i: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (true) {
      const i = cursor++;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
    }
  }
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    worker,
  );
  await Promise.all(workers);
  return results;
}
