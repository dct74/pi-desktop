import test from "node:test";
import assert from "node:assert/strict";

import {
	DEFAULT_VISIBLE_MESSAGES,
	HISTORY_BACKLOG_TRIGGER_PX,
	HISTORY_PAGE_SIZE,
	computeMessageWindow,
	mapCompactionIndexToWindow,
	shouldLoadEarlierMessages,
} from "../src/components/chat-view/history-window.ts";

test("short histories render in full", () => {
	assert.deepEqual(computeMessageWindow(0, 0), { startIndex: 0, hiddenCount: 0 });
	assert.deepEqual(computeMessageWindow(1, 0), { startIndex: 0, hiddenCount: 0 });
	assert.deepEqual(computeMessageWindow(DEFAULT_VISIBLE_MESSAGES, 0), { startIndex: 0, hiddenCount: 0 });
});

test("long histories start with the tail window", () => {
	assert.deepEqual(computeMessageWindow(DEFAULT_VISIBLE_MESSAGES + 1, 0), { startIndex: 1, hiddenCount: 1 });
	assert.deepEqual(computeMessageWindow(901, 0), {
		startIndex: 901 - DEFAULT_VISIBLE_MESSAGES,
		hiddenCount: 901 - DEFAULT_VISIBLE_MESSAGES,
	});
});

test("requesting more messages widens the window", () => {
	// `requestedVisible` is the total number of messages the caller wants on screen.
	assert.deepEqual(computeMessageWindow(901, DEFAULT_VISIBLE_MESSAGES + HISTORY_PAGE_SIZE), {
		startIndex: 901 - DEFAULT_VISIBLE_MESSAGES - HISTORY_PAGE_SIZE,
		hiddenCount: 901 - DEFAULT_VISIBLE_MESSAGES - HISTORY_PAGE_SIZE,
	});
});

test("window never exceeds the history and never goes negative", () => {
	assert.deepEqual(computeMessageWindow(50, 10_000), { startIndex: 0, hiddenCount: 0 });
	assert.deepEqual(computeMessageWindow(901, 10_000), { startIndex: 0, hiddenCount: 0 });
	assert.deepEqual(computeMessageWindow(-3, 0), { startIndex: 0, hiddenCount: 0 });
	assert.deepEqual(computeMessageWindow(500, -100), computeMessageWindow(500, 0));
});

test("compaction markers above the window are hidden, inside ones shift", () => {
	const window = computeMessageWindow(901, 0);
	assert.equal(mapCompactionIndexToWindow(null, window), null);
	assert.equal(mapCompactionIndexToWindow(0, window), null);
	assert.equal(mapCompactionIndexToWindow(window.startIndex - 1, window), null);
	assert.equal(mapCompactionIndexToWindow(window.startIndex, window), 0);
	assert.equal(mapCompactionIndexToWindow(900, window), 900 - window.startIndex);
});

test("auto-loads earlier messages only at the top of the scroll area", () => {
	const base = { hiddenCount: 120, loading: false };
	assert.equal(shouldLoadEarlierMessages({ ...base, scrollTop: 0 }), true);
	assert.equal(shouldLoadEarlierMessages({ ...base, scrollTop: 8 }), true);
	assert.equal(shouldLoadEarlierMessages({ ...base, scrollTop: 40 }), false);
	assert.equal(shouldLoadEarlierMessages({ ...base, scrollTop: 400 }), false);
	assert.equal(shouldLoadEarlierMessages({ hiddenCount: 0, loading: false, scrollTop: 0 }), false);
	assert.equal(shouldLoadEarlierMessages({ hiddenCount: 120, loading: true, scrollTop: 0 }), false);
});
