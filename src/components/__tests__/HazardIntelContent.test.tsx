import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { HazardIntelContent } from "../HazardIntelContent";

describe("HazardIntelContent", () => {
  it("uses explicit timing labels and covers instant rotators", () => {
    render(<HazardIntelContent />);

    expect(screen.getByText(/Execution opening:/)).toBeTruthy();
    expect(screen.getByText("On Move")).toBeTruthy();
    expect(screen.getByText("Global Turn-end")).toBeTruthy();
    expect(screen.getByText(/Instant Rotator \(Clockwise\)/)).toBeTruthy();
    expect(screen.getByText(/end of the turn/i)).toBeTruthy();
  });

  it("describes magnets as end-of-turn only", () => {
    render(<HazardIntelContent turnSequencing="INTERLEAVED" />);

    expect(screen.getByText(/never sticks a robot in place/i)).toBeTruthy();
    expect(screen.queryByText(/After each robot command/i)).toBeNull();
  });

  it("shows the oil slick with a black fill and white outline", () => {
    render(<HazardIntelContent />);
    const slick = screen.getByText("Oil Slick");
    const svg = slick.closest(".flex.gap-3")?.querySelector("svg");

    expect(svg?.classList.contains("fill-black")).toBe(true);
    expect(svg?.classList.contains("stroke-white")).toBe(true);
  });
});
