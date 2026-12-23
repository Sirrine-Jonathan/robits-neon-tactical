import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { HazardIntelContent } from "../HazardIntelContent";

describe("HazardIntelContent", () => {
  it("uses explicit timing labels and covers instant rotators", () => {
    render(<HazardIntelContent />);

    expect(screen.getByText(/Execution opening:/)).toBeTruthy();
    expect(screen.getByText("On Move")).toBeTruthy();
    expect(screen.queryByText("Global Turn-end")).toBeNull();
    expect(screen.getByText(/Instant Rotator \(Clockwise\)/)).toBeTruthy();
    expect(screen.queryByText(/Pusher|Scrambler/)).toBeNull();
  });

  it("describes magnets as immediate but once per turn", () => {
    render(<HazardIntelContent turnSequencing="INTERLEAVED" />);

    expect(screen.getByText(/After each command:/)).toBeTruthy();
    expect(screen.getByText(/at most once per turn/i)).toBeTruthy();
  });

  it("shows the oil slick with theme-contrast fill and wall-line outline", () => {
    render(<HazardIntelContent />);
    const slick = screen.getByText("Oil Slick");
    const svg = slick.closest(".flex.gap-3")?.querySelector("svg");

    expect(svg?.getAttribute("fill")).toBe("var(--oil-fill, #ffffff)");
    expect(svg?.getAttribute("stroke")).toBe("var(--oil-stroke, #94a3b8)");
  });
});
