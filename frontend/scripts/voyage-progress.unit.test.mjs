import assert from "node:assert/strict";
import test from "node:test";
import { voyageProgress } from "../src/features/student/home/voyageProgress.ts";

test("Tuesday reaches Tuesday itself, including a lesson later today, but not Wednesday", () => {
  assert.deepEqual(
    voyageProgress(["2026-11-16", "2026-11-17", "2026-11-18"], "2026-11-17"),
    { runs: [[0, 1]], lastIndex: 1 },
  );
});
test("rescheduled future gaps never get painted through", () => {
  assert.deepEqual(
    voyageProgress(
      ["2026-11-10", "2026-11-11", "2026-11-19", "2026-11-12", "2026-11-13"],
      "2026-11-17",
    ),
    {
      runs: [
        [0, 1],
        [3, 4],
      ],
      lastIndex: 4,
    },
  );
});
test("the mascot stays on the latest reached calendar date, including an isolated stop", () => {
  assert.deepEqual(
    voyageProgress(["2026-11-17", "2026-11-11", "2026-11-12"], "2026-11-17"),
    { runs: [[0, 2]], lastIndex: 0 },
  );
  assert.deepEqual(voyageProgress(["2026-11-17", "2026-11-19"], "2026-11-17"), {
    runs: [],
    lastIndex: 0,
  });
  assert.deepEqual(voyageProgress(["2026-11-18"], "2026-11-17"), {
    runs: [],
    lastIndex: -1,
  });
  assert.deepEqual(voyageProgress([], "2026-11-17"), {
    runs: [],
    lastIndex: -1,
  });
});
