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
});
