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
    // Static outside the conveyor movement phase.
    expect(container.querySelector(".conveyor-panels-scroll")).toBeNull();
    expect(container.querySelector('[data-testid="conveyor-belt"]')?.getAttribute("data-conveyor-moving")).toBe("false");
    // SINGLE C8 scaled to the whole tile: one square riveted
    // panel fills the tile, one arrow per panel, tile-relative
    // SVG units so it scales with tile and zoom.
    const belt = container.querySelector('[data-testid="conveyor-belt"]');
    expect(belt?.getAttribute("viewBox")).toBe("0 0 100 100");
    const panels = container.querySelectorAll('[data-testid="conveyor-panel"]');
    expect(panels.length).toBe(3);
    const arrows = container.querySelectorAll('[data-testid="conveyor-arrow"]');
    expect(arrows.length).toBe(3);
    expect(arrows[0].getAttribute("fill")).toBe("#ffd34d");
  });

  it("conveyor scrolls only during the movement phase", () => {
    const { container } = render(
      <HazardIcon type="CONVEYOR" dir={1} pos={{ x: 2, y: 2 }} conveyorMoving />
    );
    expect(container.querySelector(".conveyor-panels-scroll")).toBeTruthy();
    expect(container.querySelector('[data-testid="conveyor-belt"]')?.getAttribute("data-conveyor-moving")).toBe("true");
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
    expect(container.querySelector("[data-testid=spawner-progress]")).toBeTruthy();
    expect(container.firstChild).toHaveProperty(
      "title",
      expect.stringContaining("in 3 turns")
    );
    expect(container.firstChild).toHaveProperty(
      "title",
      expect.stringContaining("collects it automatically")
    );
  });

  it("does not claim a 98-turn respawn for tutorial/test spawners", () => {
    const { container, getAllByTestId } = render(
      <HazardIcon hazard={{ type: "COIN_SPAWNER", pos: { x: 0, y: 0 }, interval: 99, nextSpawnTurn: 99 }} turnCount={1} hasCoin />
    );
    expect(container.firstChild).toHaveProperty("title", expect.stringContaining("No replacement coin"));
    expect((container.firstChild as HTMLElement).title).not.toContain("98");
    expect(getAllByTestId("spawner-progress-segment").length).toBeLessThanOrEqual(7);
  });

  it("shows when a spawner is waiting for its tile to clear", () => {
    const { getByText, container } = render(
      <HazardIcon
        type="COIN_SPAWNER"
        extra={{ interval: 5, waitingForClear: true }}
        turnCount={7}
      />
    );
    expect(container.querySelector("[data-testid=spawner-blocked-badge]")).toBeTruthy();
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
    expect(getByTestId("spawner-ring")).toBeTruthy();
    expect(getByTestId("spawner-progress")).toBeTruthy();
  });

  it("renders oil as big and half-size drips resting off-center, no stationary icon", () => {
    const { container, getByTestId, queryByTestId } = render(<HazardIcon type="SLICK" />);
    expect(queryByTestId("slick-icon-static")).toBeNull();
    const large = getByTestId("slick-drop-large") as HTMLElement;
    const small = getByTestId("slick-drop-small") as HTMLElement;
    expect(large.getAttribute("fill")).toBe("#000000");
    expect(large.getAttribute("stroke")).toBe("#ffffff");
    expect(small.getAttribute("fill")).toBe("#000000");
    expect(small.getAttribute("stroke")).toBe("#ffffff");
    expect(large.style.width).toBe("52%");
    expect(small.style.width).toBe("26%");
    expect(large.style.left).toBe("44%");
    expect(small.style.left).toBe("60%");
    expect(large.style.animationDelay).toBe("0s");
    expect(small.style.animationDelay).toBe("0.4s");
    expect(large.style.getPropertyValue("--slick-rest")).toBe("46.2%");
    expect(small.style.getPropertyValue("--slick-rest")).toBe("142.3%");
    expect(large.style.getPropertyValue("--slick-exit")).toBe("215%");
    expect(small.style.getPropertyValue("--slick-enter")).toBe("-120%");
    expect(container.querySelectorAll("svg")).toHaveLength(2);
  });

  it("pulses warp nodes in succession instead of rotating", () => {
    const { container } = render(<HazardIcon type="WARP" />);
    const nodes = container.querySelectorAll(".hazard-anim-warp .warp-node");
    expect(nodes.length).toBeGreaterThan(2);
    const delays = Array.from(nodes).map((n) => (n as HTMLElement).style.animationDelay);
    expect(new Set(delays).size).toBe(nodes.length);
    // Pair indicator lives in the tile corner (BoardTile), not
    // stamped over the zigzag.
    expect(container.querySelector('[data-testid="warp-pair-label"]')).toBeNull();
    expect(container.querySelector("text")).toBeNull();
  });

  it("SP15S spawner: segmented progress, one segment per reload turn", () => {
    const { getByTestId, getAllByTestId, rerender } = render(
      <HazardIcon
        hazard={{ type: "COIN_SPAWNER", pos: { x: 0, y: 0 }, interval: 4, nextSpawnTurn: 3 }}
        turnCount={1}
      />
    );
    const ring = getByTestId("spawner-ring");
    expect(ring.getAttribute("class")).toContain("-translate-x-1/2");
    expect(ring.getAttribute("class")).toContain("-translate-y-1/2");
    // 4 segments, 2 filled (2 elapsed), 2 unfilled = 2 turns left.
    const segments = getAllByTestId("spawner-progress-segment");
    expect(segments).toHaveLength(4);
    expect(segments.filter((seg) => seg.dataset.filled === "true")).toHaveLength(2);
    expect(segments[0].getAttribute("stroke")).toBe("var(--spawner-filled, #ffffff)");
    expect(getByTestId("spawner-progress-outline")).toBeTruthy();
    expect(getByTestId("spawner-progress").dataset.filledSegments).toBe("2");
    // Coin present is the coin state: every segment filled. A due
    // spawn (0 turns) looks exactly the same.
    rerender(
      <HazardIcon
        hazard={{ type: "COIN_SPAWNER", pos: { x: 0, y: 0 }, interval: 4, nextSpawnTurn: 3 }}
        turnCount={1}
        hasCoin
      />
    );
    expect(getByTestId("spawner-progress").dataset.filledSegments).toBe("4");
    rerender(
      <HazardIcon
        hazard={{ type: "COIN_SPAWNER", pos: { x: 0, y: 0 }, interval: 4, nextSpawnTurn: 1 }}
        turnCount={1}
      />
    );
    expect(getByTestId("spawner-progress").dataset.filledSegments).toBe("4");
  });

  it("returns null for unknown hazard type", () => {
    // @ts-ignore
    const { container } = render(<HazardIcon type="UNKNOWN" />);
    expect(container.firstChild).toBeNull();
  });
});

describe("CoinIcon", () => {
  it("K2: single rotating coin with a responsive shadow", () => {
    const { container, getByTestId } = render(<CoinIcon />);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector(".hazard-anim-coin-spin")).toBeTruthy();
    expect(getByTestId("coin-shadow").className).toContain("hazard-anim-coin-shadow");
  });

  it("on a spawner the coin is centered and motionless, no shadow", () => {
    const { container, queryByTestId, getByTestId } = render(<CoinIcon still />);
    expect(container.querySelector(".hazard-anim-coin-spin")).toBeNull();
    expect(queryByTestId("coin-shadow")).toBeNull();
    expect(getByTestId("coin-icon").dataset.still).toBe("true");
  });
});
