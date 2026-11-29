// AbortSignal.timeout/any are missing in older Safari and Chromium versions.
export const ENGINE_LOAD_TIMEOUT = 5 * 60_000;

function abortWithReason(controller: AbortController, reason: unknown): void {
	// Safari versions with AbortController but no AbortSignal.reason still need
	// to distinguish a timeout from a failed transfer.
	if (!("reason" in controller.signal)) {
		Object.defineProperty(controller.signal, "reason", { value: reason });
	}
	controller.abort(reason);
}

export function timeoutSignal(milliseconds: number): AbortSignal {
	const controller = new AbortController();
	const timer = setTimeout(() => {
		abortWithReason(
			controller,
			new DOMException("Loading timed out", "TimeoutError"),
		);
	}, milliseconds);
	controller.signal.addEventListener("abort", () => clearTimeout(timer), {
		once: true,
	});
	return controller.signal;
}

export function anySignal(signals: AbortSignal[]): AbortSignal {
	const controller = new AbortController();
	const listeners = new Map<AbortSignal, () => void>();
	const abort = (signal: AbortSignal) => {
		abortWithReason(controller, signal.reason);
		for (const [source, listener] of listeners)
			source.removeEventListener("abort", listener);
		listeners.clear();
	};
	for (const signal of signals) {
		if (signal.aborted) {
			abort(signal);
			break;
		}
		const listener = () => abort(signal);
		listeners.set(signal, listener);
		signal.addEventListener("abort", listener, { once: true });
	}
	return controller.signal;
}
