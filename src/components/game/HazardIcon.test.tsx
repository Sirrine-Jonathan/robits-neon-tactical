import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import HazardIcon from "../HazardIcon";
import CoinIcon from "../CoinIcon";
import React from "react";

describe("HazardIcon", () => {
  it("renders a conveyor belt", () => {
    const { container } = render(
      <HazardIcon type="CONVEYOR" dir={0} pos={{ x: 0, y: 0 }} />
    );
    expect(container.querySelector(".text-emerald-400")).toBeTruthy();
    expect(container.querySelector(".animate-conveyor-scroll")).toBeTruthy();
    // Chevrons scale with the tile: percentage sizing, no fixed px.
    const belt = container.querySelector('[data-testid="conveyor-belt"]');
    expect(belt?.className).toContain("h-[200%]");
    expect(belt?.innerHTML).not.toContain("16");
    expect(belt?.querySelector("svg")?.getAttribute("class")).toContain("h-[62%]");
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

  it("renders nothing for removed legacy hazard types", () => {
    for (const type of ["ROTATOR", "ROTATOR_CW", "ROTATOR_CCW", "PUSHER", "SCRAMBLER"]) {
      const { container } = render(<HazardIcon type={type as any} dir={1 as any} />);
      expect(container.firstChild).toBeNull();
    }
  });

  it("animates every remaining hazard type", () => {
    const cases: Array<[string, string]> = [
      ["WARP", ".hazard-anim-warp"],
      ["SLICK", ".hazard-anim-slick"],
      ["SHOCK", ".hazard-anim-shock"],
      ["MAGNET", ".hazard-anim-magnet"],
    ];
    for (const [type, selector] of cases) {
      const { container } = render(<HazardIcon type={type as any} />);
      expect(container.querySelector(selector)).toBeTruthy();
    }
    for (const type of ["INSTANT_ROTATOR_CW", "INSTANT_ROTATOR_CCW"]) {
      const { container } = render(
        <HazardIcon type={type as any} isOccupied={true} />
      );
      expect(container.querySelector("svg")?.getAttribute("class")).toContain(
        "animate-[spin_6s_linear_infinite"
      );
    }
    const { container, getByTestId } = render(
      <HazardIcon
        hazard={{ type: "COIN_SPAWNER", pos: { x: 0, y: 0 }, interval: 5, nextSpawnTurn: 3 }}
        turnCount={1}
      />
    );
    expect(getByTestId("spawner-pulse")).toBeTruthy();
    expect(container.querySelector(".hazard-anim-spawner")).toBeTruthy();
  });

  it("renders an oil slick with a black fill and white outline", () => {
    const { container } = render(<HazardIcon type="SLICK" />);
    const svg = container.querySelector("svg");

    expect(svg?.classList.contains("fill-black")).toBe(true);
    expect(svg?.classList.contains("stroke-white")).toBe(true);
    // One small drip falling straight down, on repeat. It is the
    // icon's own small drop element (exact same path), not a
    // generic drip shape.
    const drips = container.querySelectorAll(".slick-drip");
    expect(drips).toHaveLength(1);
    const iconDrop = svg?.querySelector("path")?.getAttribute("d");
    expect(iconDrop).toBeTruthy();
    expect(drips[0].querySelector("path")?.getAttribute("d")).toBe(iconDrop);
  });

  it("pulses warp nodes in succession instead of rotating", () => {
    const { container } = render(<HazardIcon type="WARP" />);
    const nodes = container.querySelectorAll(".hazard-anim-warp .warp-node");
    expect(nodes.length).toBeGreaterThan(2);
    const delays = Array.from(nodes).map((n) => (n as HTMLElement).style.animationDelay);
    expect(new Set(delays).size).toBe(nodes.length);
  });

  it("pulses the spawner ring inward", () => {
    const { getByTestId } = render(
      <HazardIcon
        hazard={{ type: "COIN_SPAWNER", pos: { x: 0, y: 0 }, interval: 5, nextSpawnTurn: 3 }}
        turnCount={1}
      />
    );
    expect(getByTestId("spawner-pulse").className).toContain("hazard-anim-spawner-ring");
    expect(getByTestId("spawner-pulse").className).not.toContain("animate-ping");
  });

  it("returns null for unknown hazard type", () => {
    // @ts-ignore
    const { container } = render(<HazardIcon type="UNKNOWN" />);
    expect(container.firstChild).toBeNull();
  });
});

describe("CoinIcon", () => {
  it("keeps the left coin in the foreground while they oscillate", () => {
    const { container } = render(<CoinIcon />);
    const left = container.querySelector(".hazard-anim-coin-a");
    const right = container.querySelector(".hazard-anim-coin-b");
    expect(left?.className).toContain("left-[6%]");
    expect(left?.className).toContain("z-[2]");
    expect(right?.className).toContain("right-[6%]");
    expect(right?.className).toContain("z-[1]");
  });
});
