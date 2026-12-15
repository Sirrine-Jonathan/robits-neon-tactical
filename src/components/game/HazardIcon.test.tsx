import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import HazardIcon from "../HazardIcon";
import React from "react";

describe("HazardIcon", () => {
  it("renders a conveyor belt", () => {
    const { container } = render(
      <HazardIcon type="CONVEYOR" dir={0} pos={{ x: 0, y: 0 }} />
    );
    expect(container.querySelector(".text-emerald-400")).toBeTruthy();
    expect(container.querySelector(".animate-conveyor-scroll")).toBeTruthy();
  });

  it("shows turns until the next spawn and explains occupancy", () => {
    const { getByText, container } = render(
      <HazardIcon
        hazard={{
          type: "COIN_SPAWNER",
          pos: { x: 0, y: 0 },
          interval: 5,
          nextSpawnTurn: 10,
        }}
        turnCount={7}
      />
    );
    expect(getByText("T3")).toBeTruthy();
    expect(container.firstChild).toHaveProperty(
      "title",
      expect.stringContaining("in 3 turns")
    );
    expect(container.firstChild).toHaveProperty(
      "title",
      expect.stringContaining("collects it automatically")
    );
  });

  it("shows when a spawner is waiting for its tile to clear", () => {
    const { getByText, container } = render(
      <HazardIcon
        type="COIN_SPAWNER"
        extra={{ interval: 5, waitingForClear: true }}
        turnCount={7}
      />
    );
    expect(getByText("CLEAR")).toBeTruthy();
    expect(container.firstChild).toHaveProperty(
      "title",
      expect.stringContaining("Waiting for this tile to clear")
    );
  });

  it("renders a counterclockwise legacy rotator from the hazard", () => {
    const { container } = render(
      <HazardIcon
        hazard={{
          type: "ROTATOR",
          pos: { x: 0, y: 0 },
          clockwise: false,
        }}
      />
    );
    expect(container.querySelector("svg.lucide-refresh-ccw")).toBeTruthy();
  });

  it("renders an oil slick with a black fill and white outline", () => {
    const { container } = render(<HazardIcon type="SLICK" />);
    const svg = container.querySelector("svg");

    expect(svg?.classList.contains("fill-black")).toBe(true);
    expect(svg?.classList.contains("stroke-white")).toBe(true);
  });

  it("renders a pusher with rotation", () => {
    const { container } = render(<HazardIcon type="PUSHER" dir={1} />);
    const svg = container.querySelector("svg");
    expect(svg?.style.transform).toContain("rotate(0deg)"); // 1*90 - 90
  });

  it("returns null for unknown hazard type", () => {
    // @ts-ignore
    const { container } = render(<HazardIcon type="UNKNOWN" />);
    expect(container.firstChild).toBeNull();
  });
});
