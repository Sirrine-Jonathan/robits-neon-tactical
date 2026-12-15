import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { HazardIntelContent } from "../HazardIntelContent";

describe("HazardIntelContent", () => {
  it("uses explicit timing labels and covers instant rotators", () => {
    render(<HazardIntelContent />);

    expect(screen.getByText(/Execution opening:/)).toBeTruthy();
    expect(screen.getByText("On Move")).toBeTruthy();
    expect(screen.getByText("Magnet Sweep (Turn-order dependent)")).toBeTruthy();
    expect(screen.getByText("Global Turn-end")).toBeTruthy();
    expect(screen.getByText(/Instant Rotator \(Clockwise\)/)).toBeTruthy();
    expect(screen.getByText(/before its own sequence/i)).toBeTruthy();
    expect(screen.getByText(/In SEQUENTIAL mode/i)).toBeTruthy();
    expect(screen.getByText(/In INTERLEAVED mode/i)).toBeTruthy();
  });

  it("describes magnet timing for the configured turn-sequencing mode", () => {
    render(<HazardIntelContent turnSequencing="INTERLEAVED" />);

    expect(screen.getByText(/After each robot command:/)).toBeTruthy();
    expect(screen.getByText(/between its commands/i)).toBeTruthy();
  });

  it("shows the oil slick with a black fill and white outline", () => {
    render(<HazardIntelContent />);
    const slick = screen.getByText("Oil Slick");
    const svg = slick.closest(".flex.gap-3")?.querySelector("svg");

    expect(svg?.classList.contains("fill-black")).toBe(true);
    expect(svg?.classList.contains("stroke-white")).toBe(true);
  });
});
