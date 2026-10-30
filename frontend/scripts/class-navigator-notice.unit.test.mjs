import assert from "node:assert/strict";
import test from "node:test";
import { getClassNavigatorNotice } from "../src/features/coordinator/utils/classNavigatorNotice.ts";

const firstPage = { pageNumber: 1, items: [{ id: 1 }, { id: 2 }] };
const secondPage = { pageNumber: 2, items: [{ id: 11 }] };
const base = {
  selectedClassId: 1,
  pageNumber: 1,
  page: firstPage,
  loading: false,
  failed: false,
};

for (const selectedClassId of [null, 0, -1, 1.5, NaN]) {
  test(`No workspace notice for an absent/invalid selection: ${selectedClassId}`, () => {
    assert.equal(getClassNavigatorNotice({ ...base, selectedClassId }), null);
  });
}

test("A selected class on the displayed page needs no outside notice", () => {
  assert.equal(getClassNavigatorNotice(base), null);
});

test("Moving to another page keeps selection and reports outside only after its data resolves", () => {
  assert.equal(
    getClassNavigatorNotice({
      ...base,
      pageNumber: 2,
      page: null,
      loading: true,
    }),
    "checking",
  );
  assert.equal(
    getClassNavigatorNotice({ ...base, pageNumber: 2, page: secondPage }),
    "outside",
  );
  assert.equal(getClassNavigatorNotice(base), null);
});

test("A mismatched cached page is not used to assert membership in the requested page", () => {
  assert.equal(getClassNavigatorNotice({ ...base, pageNumber: 2 }), "checking");
});

test("A failed list request is not misreported as a filtered-out selection", () => {
  assert.equal(
    getClassNavigatorNotice({ ...base, page: null, failed: true }),
    "unavailable",
  );
  assert.equal(
    getClassNavigatorNotice({ ...base, failed: true }),
    "unavailable",
  );
});

test("Retrying an unavailable page shows checking then the resolved membership", () => {
  assert.equal(
    getClassNavigatorNotice({ ...base, loading: true, failed: true }),
    "checking",
  );
  assert.equal(getClassNavigatorNotice(base), null);
});

test("Empty filtered results do not close the selected workspace", () => {
  assert.equal(
    getClassNavigatorNotice({ ...base, page: { pageNumber: 1, items: [] } }),
    "outside",
  );
});

test("Selecting a class on the displayed page removes the previous outside notice", () => {
  const input = { ...base, pageNumber: 2, page: secondPage };
  assert.equal(getClassNavigatorNotice(input), "outside");
  assert.equal(
    getClassNavigatorNotice({ ...input, selectedClassId: 11 }),
    null,
  );
});

test("Selection changes do not reuse the previous class's visibility result", () => {
  assert.equal(
    getClassNavigatorNotice({ ...base, selectedClassId: 11 }),
    "outside",
  );
  assert.equal(getClassNavigatorNotice({ ...base, selectedClassId: 2 }), null);
});

test("Missing data without a confirmed result remains unknown rather than outside", () => {
  assert.equal(getClassNavigatorNotice({ ...base, page: null }), "checking");
});
