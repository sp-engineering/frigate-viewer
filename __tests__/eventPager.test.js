/* eslint-env jest */
const assert = require('node:assert/strict');
const {EventPager, PAGE_SIZE} = require('../views/camera-events/eventPager.ts');

const row = (id, time) => ({id, start_time: time});
const cursor = 1700000000.123456;
const page = Array.from({length: PAGE_SIZE}, (_, i) =>
  row(String(i), cursor + (PAGE_SIZE - i - 1)),
);

test('ignores concurrent requests and preserves fractional time', async () => {
  const pager = new EventPager();
  const requests = [];
  const fetchPage = async before => {
    requests.push(before);
    return before === undefined ? page : [];
  };
  const first = pager.next(fetchPage);
  const duplicate = pager.next(fetchPage);
  assert.deepEqual(await first, page);
  assert.equal(await duplicate, undefined);
  const more = pager.next(fetchPage);
  const repeated = pager.next(fetchPage);
  assert.deepEqual(await more, []);
  assert.equal(await repeated, undefined);
  assert.equal(await pager.next(fetchPage), undefined);
  assert.deepEqual(requests, [undefined, cursor]);
});

test('deduplicates by ID across pages and sorts newest first', async () => {
  const pager = new EventPager();
  const unique = page.slice(1);
  const first = await pager.next(async () => [page[1], ...unique].reverse());
  assert.deepEqual(first, unique);
  const a = row('a', cursor - 1);
  const b = row('b', cursor - 2);
  const c = row('c', cursor - 2);
  const second = await pager.next(async () => [
    b,
    row(page[1].id, cursor - 3),
    row('too-new', cursor + 1),
    row('boundary', cursor),
    a,
    b,
    c,
  ]);
  assert.deepEqual(second, [a, b, c]);
  assert.equal(await pager.next(assert.fail), undefined);
});

test('stops on a full page that ignores the cursor', async () => {
  const pager = new EventPager();
  await pager.next(async () => page);
  assert.deepEqual(await pager.next(async () => page), []);
  assert.equal(await pager.next(assert.fail), undefined);
});

test('retries failed or malformed pages without losing rows', async () => {
  const pager = new EventPager();
  await pager.next(async () => page);
  const next = row('next', cursor - 1);
  await assert.rejects(pager.next(() => Promise.reject(new Error('offline'))));
  for (const invalid of [{error: true}, [next, row('bad', NaN)], [null]]) {
    await assert.rejects(
      pager.next(async () => invalid),
      /Invalid events/,
    );
  }
  const retry = await pager.next(async before => {
    assert.equal(before, cursor);
    return [next];
  });
  assert.deepEqual(retry, [next]);
});

test('refresh isolates the cursor, lock and set of IDs', async () => {
  const previous = new EventPager();
  await previous.next(async () => page);
  const pending = previous.next(async () => []);
  const refreshed = new EventPager();
  const first = await refreshed.next(async before => {
    assert.equal(before, undefined);
    return page;
  });
  await pending;
  assert.deepEqual(first, page);
});
