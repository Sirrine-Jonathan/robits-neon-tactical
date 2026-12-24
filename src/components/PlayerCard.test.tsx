import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PlayerCard from "./PlayerCard";

const renderCard = (props: React.ComponentProps<typeof PlayerCard>) =>
  render(
    <MemoryRouter>
      <PlayerCard linkProfile={false} {...props} />
    </MemoryRouter>
  );

describe("PlayerCard HOST/BOT tags", () => {
  it("shows both tags on the name line for a bot host, HOST first", () => {
    const { container } = renderCard({ username: "ALPHA", isHost: true, isBot: true });
    const host = screen.getByLabelText("ALPHA, host");
    const bot = screen.getByLabelText("ALPHA, bot player");
    expect(host.textContent).toBe("HOST");
    expect(bot.textContent).toBe("BOT");
    // Same parent row as the name, in name -> HOST -> BOT order.
    const row = host.parentElement!;
    expect(bot.parentElement).toBe(row);
    expect(row.textContent).toBe("ALPHAHOSTBOT");
    expect(row.className).toContain("flex-nowrap");
    // Tags never shrink or wrap; the name truncates instead.
    for (const tag of [host, bot]) {
      expect(tag.className).toContain("shrink-0");
      expect(tag.className).toContain("whitespace-nowrap");
      expect(tag.className).toContain("text-[9px]");
    }
    const name = container.querySelector(".truncate")!;
    expect(name.textContent).toBe("ALPHA");
    expect(name.className).toContain("min-w-0");
  });

  it("uses theme tag tokens, distinct for host vs bot", () => {
    renderCard({ username: "ALPHA", isHost: true, isBot: true });
    const host = screen.getByLabelText("ALPHA, host") as HTMLElement;
    const bot = screen.getByLabelText("ALPHA, bot player") as HTMLElement;
    expect(host.style.color).toBe("var(--tag-host-fg)");
    expect(host.style.backgroundColor).toBe("var(--tag-host-bg)");
    expect(bot.style.color).toBe("var(--tag-bot-fg)");
    expect(bot.style.backgroundColor).toBe("var(--tag-bot-bg)");
  });

  it("shows only the applicable tag, and none by default", () => {
    const { rerender } = renderCard({ username: "Jonathan", isHost: true });
    expect(screen.getByLabelText("Jonathan, host")).toBeTruthy();
    expect(screen.queryByLabelText("Jonathan, bot player")).toBeNull();
    rerender(
      <MemoryRouter>
        <PlayerCard username="Jonathan" linkProfile={false} />
      </MemoryRouter>
    );
    expect(screen.queryByLabelText("Jonathan, host")).toBeNull();
    expect(screen.queryByLabelText("Jonathan, bot player")).toBeNull();
  });

  it("keeps the (you) suffix after the tags", () => {
    renderCard({ username: "Enirrisky", isHost: true, nameSuffix: "(you)" });
    const row = screen.getByLabelText("Enirrisky, host").parentElement!;
    expect(row.textContent).toBe("EnirriskyHOST(you)");
  });

  it("constrains a long centered name so HOST/BOT tags cannot clip", () => {
    const { container } = renderCard({
      username: "ROBITS_TEST_1221C",
      isHost: true,
      centerContent: true,
    });
    const host = screen.getByLabelText("ROBITS_TEST_1221C, host");
    const row = host.parentElement!;
    expect(row.className).toContain("w-full");
    expect(row.className).toContain("min-w-0");
    expect(row.className).toContain("max-w-full");
    // Text column is flex-1/min-w-0 even when centered (was flex-none,
    // which sized to the full name and pushed HOST out of the card).
    const column = row.parentElement!;
    expect(column.className).toContain("flex-[0_1_auto]");
    expect(column.className).toContain("min-w-0");
    expect(column.className).toContain("max-w-full");
    expect(column.className).not.toContain("flex-none");
    const name = container.querySelector(".truncate")!;
    expect(name.getAttribute("title")).toBe("ROBITS_TEST_1221C");
    expect(host.className).toContain("shrink-0");
  });

  it("keeps both tags for a long bot-host name", () => {
    renderCard({ username: "A_VERY_LONG_BOT_HOST_NAME", isHost: true, isBot: true, centerContent: true });
    expect(screen.getByLabelText("A_VERY_LONG_BOT_HOST_NAME, host").textContent).toBe("HOST");
    expect(screen.getByLabelText("A_VERY_LONG_BOT_HOST_NAME, bot player").textContent).toBe("BOT");
  });
});
