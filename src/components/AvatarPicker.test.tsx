import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AvatarPicker } from "@/components/AvatarPicker";
import { AVATAR_COUNT, avatarSrcFor } from "../../shared/avatars";

afterEach(cleanup);

describe("AvatarPicker", () => {
  it("offers exactly the bundled avatars and no upload control", () => {
    render(<AvatarPicker value={null} onSelect={vi.fn()} />);

    expect(screen.getAllByRole("option")).toHaveLength(AVATAR_COUNT);
    expect(document.querySelector("input[type=file]")).toBeNull();
  });

  it("reports the tile the user picks", async () => {
    const onSelect = vi.fn();
    render(<AvatarPicker value={null} onSelect={onSelect} />);

    await userEvent.click(screen.getByRole("option", { name: "Avatar 7" }));

    expect(onSelect).toHaveBeenCalledWith(7);
  });

  it("lets the user hand the choice back to auto-selection", async () => {
    const onSelect = vi.fn();
    render(<AvatarPicker value={9} onSelect={onSelect} />);

    await userEvent.click(screen.getByRole("button", { name: /auto/i }));

    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("marks the current choice as selected", () => {
    render(<AvatarPicker value={3} onSelect={vi.fn()} />);

    expect(screen.getByRole("option", { name: "Avatar 3" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("option", { name: "Avatar 4" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  it("shows each tile with its bundled image", () => {
    render(<AvatarPicker value={null} onSelect={vi.fn()} />);

    expect(screen.getByRole("option", { name: "Avatar 20" }).querySelector("img"))
      .toHaveAttribute("src", avatarSrcFor(AVATAR_COUNT));
  });
});
