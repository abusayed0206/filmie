import assert from 'node:assert/strict';

// Offline demand model pinned to d4ffdfe. Each wave is a fresh cohort.
// All requests in a stage overlap. Successful writes land before the next stage.
function simulate({ users, regions, waves = 1, titles = 1, mix, hot = false, failure = 0 }) {
  const edge = new Set(), global = new Set();
  let requests = 0, hits = 0, regional = 0, isolated = 0, shared = 0;
  for (let wave = 0; wave < waves; wave++) {
    function stage(paths) {
      const pending = new Set(), jobs = new Set(), worldwide = new Set();
      for (let user = 0; user < users; user++) {
        const region = user % regions;
        const isolate = Math.floor(user / regions) % 4;
        for (const path of paths(wave * users + user)) {
          requests++;
          const key = region + '/' + path;
          if (!global.has(path) && !hot) worldwide.add(path);
          if (hot || edge.has(key)) {
            hits++;
            continue;
          }
          pending.add(key);
          jobs.add(isolate + '/' + key);
        }
      }
      regional += pending.size;
      isolated += jobs.size;
      shared += worldwide.size;
      if (!failure) {
        for (const key of pending) edge.add(key);
        for (const path of worldwide) global.add(path);
      }
    }
    for (let i = 0; i < 25; i += 5) stage(() => Array.from({ length: 5 }, (_, j) => 'tier' + (i + j)));
    stage(() => ['catalog']);
    for (let i = 0; i < titles; i++) {
      stage(id => ['title' + (mix === 'same' || (mix === 'mixed' && id % 10 < 8) ? i : (id + 1) * titles + i)]);
    }
  }
  assert.equal(requests, waves * users * (26 + titles));
  const misses = requests - hits;
  assert(shared <= regional && regional <= isolated && isolated <= misses);
  const attempts = isolated * (failure === 403 ? 2 : 1);
  return { users, waves, regions, mix, hot, failure, requests, hits, misses, isolated, regional, shared, attempts,
    failed: failure ? misses : 0 };
}

const rows = [];
for (const users of [100, 500]) {
  for (const regions of [1, 5]) {
    for (const mix of ['same', 'unique']) {
      const cold = simulate({ users, regions, mix });
      assert.equal(cold.shared, 26 + (mix === 'same' ? 1 : users));
      rows.push(cold, simulate({ users, regions, mix, hot: true }));
    }
  }
}
const million = { users: 500, regions: 5, titles: 24, waves: 40 };
for (const mix of ['same', 'mixed', 'unique']) {
  for (const hot of [false, true]) rows.push(simulate({ ...million, mix, hot }));
}
for (const failure of [429, 403]) rows.push(simulate({ ...million, mix: 'mixed', failure }));
console.table(rows);

// Illustrative exact counter for one minute, all fresh signed requests.
function limit(users, keys, regions) {
  const counts = new Map();
  let limited = 0;
  for (let user = 0; user < users; user++) {
    const key = (user % keys) + '/' + (user % regions);
    for (let i = 0; i < 27; i++) {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      if (count > 300) limited++;
    }
  }
  return { users, keys, regions, nonceCalls: users * 27, limited, admitted: users * 27 - limited };
}
console.table([limit(500, 500, 5), limit(500, 1, 1), limit(500, 1, 5)]);
for (const n of [75, 76, 77, 78, 100, 500]) {
  const keys = Object.fromEntries(Array.from({ length: n }, (_, i) => [i.toString(16).padStart(16, '0'), 'x'.repeat(43)]));
  console.log(n, 'synthetic installs, compact JSON bytes', Buffer.byteLength(JSON.stringify(keys)));
}
