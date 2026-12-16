// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCommandState } from "./useCommandState";

const setup = (active = true) => renderHook(() => useCommandState({ startPlaying: () => false, active }));
const press = (key: string) => act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key })));

afterEach(() => {
  vi.useRealTimers();
});

describe("useCommandState: the dispatcher's decisions", () => {
  it("starts with every proposal waiting", () => {
    const { result } = setup();
    expect(result.current.pending).toEqual([0, 1, 2, 3, 4]);
    expect(result.current.approved).toBe(false);
    expect(result.current.late).toBe(false);
  });

  it("approving the reroute takes it off the queue and counts it", () => {
    const { result } = setup();
    act(() => result.current.review(0));
    act(() => result.current.decide(0, true));
    expect(result.current.approved).toBe(true);
    expect(result.current.pending).not.toContain(0);
    expect(result.current.handled).toBe(1);
    expect(result.current.toastShown).toBe(0);
  });

  it("rejecting it closes the review, keeps the truck late, and can be reconsidered", () => {
    const { result } = setup();
    act(() => result.current.review(0));
    act(() => result.current.decide(0, false));
    expect(result.current.reviewShown).toBeNull();
    expect(result.current.late).toBe(true);

    act(() => result.current.inspect());
    expect(result.current.panel).toBe("Rejected reroute");

    act(() => result.current.reconsider(0));
    expect(result.current.reviewShown).toBe(0);
    expect(result.current.pending).toContain(0);
  });

  it("undo puts a decision back and hides the toast", () => {
    const { result } = setup();
    act(() => result.current.decide(2, true));
    act(() => result.current.undo(2));
    expect(result.current.decided).toEqual({});
    expect(result.current.toastShown).toBeNull();
  });

  it("saved preferences apply to that proposal only", () => {
    const { result } = setup();
    act(() => result.current.savePrefs(0, { notify: false, email: true, note: "Call first" }));
    expect(result.current.prefsShown(0).notify).toBe(false);
    expect(result.current.prefsShown(1).notify).toBe(true);
  });

  it("the toast slides the review away, then goes", () => {
    vi.useFakeTimers();
    const { result } = setup();
    act(() => result.current.review(1));
    act(() => result.current.decide(1, true));
    act(() => void vi.advanceTimersByTime(1700));
    expect(result.current.reviewShown).toBeNull();
    expect(result.current.toastShown).toBe(1);
    act(() => void vi.advanceTimersByTime(3900));
    expect(result.current.toastShown).toBeNull();
  });

  it("reset clears every decision", () => {
    const { result } = setup();
    act(() => result.current.decide(0, true));
    act(() => result.current.reset());
    expect(result.current.pending).toEqual([0, 1, 2, 3, 4]);
    expect(result.current.epoch).toBe(1);
  });
});

describe("useCommandState: the replay", () => {
  it("plays the story and stops at 22 seconds", () => {
    vi.useFakeTimers();
    const { result } = setup();
    act(() => result.current.startReplay());
    expect(result.current.playing).toBe(true);
    expect(result.current.late).toBe(true);

    act(() => void vi.advanceTimersByTime(10_000));
    expect(result.current.reviewShown).toBe(0);
    act(() => void vi.advanceTimersByTime(4_000));
    expect(result.current.approved).toBe(true);
    act(() => void vi.advanceTimersByTime(8_000));
    expect(result.current.playing).toBe(false);
  });

  it("P plays it on the Command screen, Escape stops it", () => {
    const { result } = setup();
    press("p");
    expect(result.current.playing).toBe(true);
    press("Escape");
    expect(result.current.playing).toBe(false);
  });

  it("P does nothing while the planner is showing or a popup is open", () => {
    const hidden = setup(false);
    press("p");
    expect(hidden.result.current.playing).toBe(false);

    const { result } = setup();
    act(() => result.current.openPanel("Fleet"));
    press("p");
    expect(result.current.playing).toBe(false);
    press("Escape");
    expect(result.current.panel).toBe("");
  });
});
