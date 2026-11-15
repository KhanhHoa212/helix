import { test } from "node:test";
import assert from "node:assert/strict";
import { collectPagedItems } from "../src/shared/api/collectPagedItems.ts";

test("aggregated coursework reads beyond the first 100 records", async () => {
  const calls = [];
  const result = await collectPagedItems(async (page) => {
    calls.push(page);
    return {
      items: page === 1 ? Array.from({ length: 100 }, (_, i) => i) : [100],
      totalCount: 101,
    };
  });
  assert.equal(result.length, 101);
  assert.deepEqual(calls, [1, 2]);
});
test("a later API failure rejects the whole overview instead of pretending it is complete", async () => {
  await assert.rejects(
    collectPagedItems(async (page) => {
      if (page === 2) throw new Error("outage");
      return { items: [1], totalCount: 2 };
    }),
    /outage/,
  );
});
test("inconsistent paging fails explicitly instead of looping or showing incomplete data", async () => {
  await assert.rejects(
    collectPagedItems(async (page) => ({
      items: page === 1 ? [1] : [],
      totalCount: 2,
    })),
    /list changed/,
  );
});
