/**
 * Message timeline windowing.
 *
 * Long sessions used to hand every message to Lit at once, which made opening a
 * 900-message session take seconds. The timeline now renders a trailing window
 * of messages and grows it backwards on demand; all session-level logic
 * (compaction markers, workflows, fork ids) still indexes the full array, so
 * callers translate through the offsets computed here.
 */

export const DEFAULT_VISIBLE_MESSAGES = 60;
export const HISTORY_PAGE_SIZE = 60;
/** How close to the top of the scroll area triggers the next page. */
export const HISTORY_BACKLOG_TRIGGER_PX = 32;

export interface MessageWindow {
	/** Index into the full message array of the first rendered message. */
	startIndex: number;
	/** How many earlier messages are currently not rendered. */
	hiddenCount: number;
}

export function computeMessageWindow(totalMessages: number, requestedVisible: number): MessageWindow {
	const total = Number.isFinite(totalMessages) ? Math.max(0, Math.floor(totalMessages)) : 0;
	const requested = Number.isFinite(requestedVisible) ? Math.floor(requestedVisible) : 0;
	const wanted = Math.max(DEFAULT_VISIBLE_MESSAGES, requested);
	const startIndex = total - Math.min(total, wanted);
	return { startIndex, hiddenCount: startIndex };
}

/** Compaction markers anchored to the full array must be re-based onto the window. */
export function mapCompactionIndexToWindow(
	absoluteIndex: number | null,
	window: MessageWindow,
): number | null {
	if (absoluteIndex === null) return null;
	if (absoluteIndex < window.startIndex) return null;
	return absoluteIndex - window.startIndex;
}

/** Scrolling to the top pulls in the next page, unless a load is already running. */
export function shouldLoadEarlierMessages(params: {
	hiddenCount: number;
	loading: boolean;
	scrollTop: number;
	triggerPx?: number;
}): boolean {
	if (params.loading) return false;
	if (params.hiddenCount <= 0) return false;
	const trigger = params.triggerPx ?? HISTORY_BACKLOG_TRIGGER_PX;
	return params.scrollTop <= trigger;
}
