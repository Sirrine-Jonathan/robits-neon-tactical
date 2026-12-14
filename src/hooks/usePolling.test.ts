import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePolling } from "./usePolling";

describe("usePolling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("calls the callback on each interval, not on mount", () => {
    const callback = vi.fn();
    renderHook(() => usePolling(callback, 5000));

    expect(callback).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(5000));
    expect(callback).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(10000));
    expect(callback).toHaveBeenCalledTimes(3);
  });

  it("does not poll while disabled", () => {
    const callback = vi.fn();
    renderHook(() => usePolling(callback, 5000, false));

    act(() => vi.advanceTimersByTime(20000));
    expect(callback).not.toHaveBeenCalled();
  });

  it("pauses while the tab is hidden and refetches when visible again", () => {
    const callback = vi.fn();
    renderHook(() => usePolling(callback, 5000));

    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    act(() => vi.advanceTimersByTime(15000));
    expect(callback).not.toHaveBeenCalled();

    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => false,
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("refetches on window focus", () => {
    const callback = vi.fn();
    renderHook(() => usePolling(callback, 60000));

    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("always calls the latest callback (no stale closure)", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(
      ({ cb }) => usePolling(cb, 5000),
      { initialProps: { cb: first } }
    );

    rerender({ cb: second });
    act(() => vi.advanceTimersByTime(5000));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("cleans up its interval on unmount", () => {
    const callback = vi.fn();
    const { unmount } = renderHook(() => usePolling(callback, 5000));

    unmount();
    act(() => vi.advanceTimersByTime(20000));
    expect(callback).not.toHaveBeenCalled();
  });
});
