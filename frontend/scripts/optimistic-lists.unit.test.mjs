import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import {
  patchCachedLists,
  removeItem,
  replaceItem,
} from "../src/shared/api/optimistic.ts";

const rows = [
  { id: 1, status: "Draft" },
  { id: 2, status: "Draft" },
];

test("patches every cached page and plain list, keeping the total honest", () => {
  const client = new QueryClient();
  client.setQueryData(["assignments", "session", 1], { items: rows, totalCount: 2 });
  client.setQueryData(["assignments", "unassigned", 1], rows);
  client.setQueryData(["other"], rows);

  patchCachedLists(client, ["assignments"], removeItem(1));

  assert.deepEqual(client.getQueryData(["assignments", "session", 1]), {
    items: [rows[1]],
    totalCount: 1,
  });
  assert.deepEqual(client.getQueryData(["assignments", "unassigned", 1]), [rows[1]]);
  assert.equal(client.getQueryData(["other"]), rows);
});

test("undo puts the previous lists back when the server refuses", () => {
  const client = new QueryClient();
  const page = { items: rows, totalCount: 2 };
  client.setQueryData(["class-assignments", 7], page);

  const undo = patchCachedLists(
    client,
    ["class-assignments"],
    replaceItem(2, (row) => ({ ...row, status: "Published" })),
  );
  assert.equal(client.getQueryData(["class-assignments", 7]).items[1].status, "Published");

  undo();
  assert.deepEqual(client.getQueryData(["class-assignments", 7]), page);
});
