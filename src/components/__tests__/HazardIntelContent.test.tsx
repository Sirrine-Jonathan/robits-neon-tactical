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
    expect(screen.getByText(/Rotator \(Clockwise\)/)).toBeTruthy();
    expect(screen.queryByText(/Pusher|Scrambler/)).toBeNull();
  });

  it("public database (no props) shows default cards incl. Laser, never cards-off", () => {
    render(<HazardIntelContent />);
    expect(screen.queryByText("Cards are off in this game.")).toBeNull();
    expect(screen.getByText(/Left, Forward, Right, and Stay are always available/)).toBeTruthy();
    expect(screen.getByText("Laser")).toBeTruthy();
    expect(screen.getByText("Magnet Pull")).toBeTruthy();
  });

  it("describes magnets as immediate but once per turn", () => {
    render(<HazardIntelContent turnSequencing="INTERLEAVED" />);

    expect(screen.getAllByText(/After each register:/).length).toBeGreaterThan(0);
    expect(screen.getByText(/at most once per turn/i)).toBeTruthy();
  });

  it("shows the oil slick with black fill and white outline in every theme", () => {
    render(<HazardIntelContent />);
    const slick = screen.getByText("Oil Slick");
    const svg = slick.closest(".flex.gap-3")?.querySelector("svg");

    expect(svg?.getAttribute("fill")).toBe("#000000");
    expect(svg?.getAttribute("stroke")).toBe("#ffffff");
  });
});
