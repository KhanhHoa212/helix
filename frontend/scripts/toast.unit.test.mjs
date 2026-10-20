import { test } from "node:test";
import assert from "node:assert/strict";
import { createQueuedToast } from "../src/shared/utils/toast.ts";

function setup() {
  const sent = [],
    dismissed = [];
  const transport = Object.fromEntries(
    ["message", "success", "info", "warning", "error", "loading"].map(
      (kind) => [
        kind,
        (title, options) => {
          sent.push({ kind, title, ...options });
          return options.id;
        },
      ],
    ),
  );
  transport.dismiss = (id) => {
    dismissed.push(id);
    return id ?? 0;
  };
  return { toast: createQueuedToast(transport), sent, dismissed };
}

test("burst shows three and preserves every overflow notification in FIFO order", () => {
  const { toast, sent } = setup();
  for (let i = 1; i <= 10; i++) toast.success(`Saved ${i}`);
  assert.deepEqual(
    sent.map((t) => t.title),
    ["Saved 1", "Saved 2", "Saved 3"],
  );
  for (let i = 0; i < 10; i++) {
    assert.equal(sent[i].title, `Saved ${i + 1}`);
    sent[i].onAutoClose(sent[i]);
  }
  assert.equal(sent.length, 10);
});

test("identical messages represent separate operations, not a deduplicated first toast", () => {
  const { toast, sent } = setup();
  const ids = Array.from({ length: 3 }, () => toast.success("Deleted"));
  assert.equal(new Set(ids).size, 3);
  assert.equal(sent.length, 3);
});

test("loading id updates in place, including when waiting for a slot", () => {
  const { toast, sent } = setup();
  toast.loading("Importing", { id: "import" });
  toast.success("Imported", { id: "import" });
  toast.info("Second");
  toast.info("Third");
  toast.loading("Waiting", { id: "queued" });
  toast.error("Validation failed", { id: "queued", duration: 9000 });
  assert.equal(sent.length, 4);
  sent[1].onDismiss(sent[1]);
  assert.equal(sent.at(-1).title, "Validation failed");
  assert.equal(sent.at(-1).duration, 9000);
});

test("old close callbacks cannot release a newer update or promote extra messages", () => {
  const { toast, sent } = setup();
  toast.info("First", { id: 1 });
  toast.info("Second");
  toast.info("Third");
  toast.info("Fourth");
  toast.success("Updated", { id: 1 });
  sent[0].onAutoClose(sent[0]);
  assert.equal(sent.length, 4);
  sent[3].onAutoClose(sent[3]);
  assert.equal(sent.at(-1).title, "Fourth");
  sent[3].onDismiss(sent[3]);
  assert.equal(sent.length, 5);
});

test("dismiss cancels waiting entries and dismiss all does not replay old messages", () => {
  const { toast, sent, dismissed } = setup();
  for (let i = 1; i <= 5; i++) toast.info(`${i}`, { id: i });
  toast.dismiss(4);
  sent[0].onDismiss(sent[0]);
  assert.equal(sent.at(-1).title, "5");
  toast.dismiss();
  sent[1].onAutoClose(sent[1]);
  toast.success("New");
  assert.equal(sent.length, 5);
  assert.deepEqual(dismissed, [4, undefined]);
});

test("action keeps its real handler, respects preventDefault, and releases its slot", () => {
  const { toast, sent } = setup();
  let clicks = 0;
  toast.info("Open item", {
    action: { label: "View", onClick: () => clicks++ },
  });
  toast.info("Second");
  toast.info("Third");
  toast.info("Fourth");
  sent[0].action.onClick({ defaultPrevented: true });
  assert.equal(clicks, 1);
  assert.equal(sent.length, 3);
  sent[0].action.onClick({ defaultPrevented: false });
  assert.equal(clicks, 2);
  assert.equal(sent.at(-1).title, "Fourth");
});

test("caller callbacks run, and even a throwing callback does not block the queue", () => {
  const { toast, sent } = setup();
  toast.error("First", {
    onDismiss: () => {
      throw new Error("caller");
    },
  });
  toast.info("Second");
  toast.info("Third");
  toast.info("Fourth");
  assert.throws(() => sent[0].onDismiss(sent[0]), /caller/);
  assert.equal(sent.at(-1).title, "Fourth");
});
