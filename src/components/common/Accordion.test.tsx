import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Accordion } from "./Accordion.tsx";

describe("Accordion", () => {
  it("never shrinks in a scrolling sidebar and has no inner scroll region", () => {
    const { container } = render(
      <Accordion title="Game Info" defaultOpen>
        <p>content</p>
      </Accordion>
    );
    // shrink-0 keeps the title row at full height when sibling
    // accordions are open; the sidebar scrolls instead.
    expect(container.firstElementChild?.className).toContain("shrink-0");
    const region = screen.getByRole("region", { name: "Game Info" });
    expect(region.className).not.toContain("overflow-y-auto");
    expect(region.className).not.toContain("max-h-");
    expect(screen.getByRole("button", { name: /Game Info/ })).toBeTruthy();
  });
});
