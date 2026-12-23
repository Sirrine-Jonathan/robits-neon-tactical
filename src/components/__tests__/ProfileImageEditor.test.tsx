import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React, { useState } from "react";
import ProfileImageEditor, { ProfileImages } from "../ProfileImageEditor";
import { PRESET_PATTERNS } from "../../profile/patterns";

/**
 * Regression: ship customization toggled between the current and
 * previous choice when save responses resolved out of order,
 * because async acks merged a stale `images` closure. Latest pick
 * must win regardless of ack order.
 */
describe("ProfileImageEditor latest-wins", () => {
  const requests: Array<{ body: any; respond: (data: any) => void }> = [];

  class FakeXHR {
    status = 200;
    responseText = "{}";
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    upload = { onprogress: null as any };
    open() {}
    setRequestHeader() {}
    send(body: string) {
      requests.push({
        body: JSON.parse(body),
        respond: (data: any) => {
          this.responseText = JSON.stringify(data);
          this.onload?.();
        },
      });
    }
  }

  afterEach(() => {
    requests.length = 0;
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("out-of-order preset acks never revert to the previous pattern", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXHR as any);
    const [first, second] = PRESET_PATTERNS;
    function Harness() {
      const [images, setImages] = useState<ProfileImages>({
        avatarUrl: null, patternPreset: null, robotShape: null,
        patternScale: null, patternBg: null, patternFg: null,
      });
      return (
        <>
          <div data-testid="current">{images.patternPreset ?? "none"}</div>
          <ProfileImageEditor token="t" username="Tester" images={images} onChange={setImages} />
        </>
      );
    }
    render(<Harness />);
    const radios = screen.getAllByRole("radio", { name: new RegExp(first.label, "i") });
    fireEvent.click(radios[0]);
    expect(screen.getByTestId("current").textContent).toBe(first.id);
    const radios2 = screen.getAllByRole("radio", { name: new RegExp(second.label, "i") });
    fireEvent.click(radios2[0]);
    expect(screen.getByTestId("current").textContent).toBe(second.id);
    expect(requests).toHaveLength(2);
    // Newer ack first, then the stale ack for the previous pick.
    await act(async () => { requests[1].respond({ patternPreset: second.id }); });
    await act(async () => { requests[0].respond({ patternPreset: first.id }); });
    expect(screen.getByTestId("current").textContent).toBe(second.id);
  });
});
