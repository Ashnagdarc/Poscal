import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AvatarPicker } from "@/components/AvatarPicker";
import { AVATAR_COUNT, avatarSrcFor } from "../../shared/avatars";

afterEach(cleanup);

const renderPicker = (props: Partial<Parameters<typeof AvatarPicker>[0]> = {}) =>
  render(
    <AvatarPicker
      value={null}
      onSelect={vi.fn()}
      {...props}
    />,
  );

const previewImage = () => screen.getByRole("img", { name: /^Previewing avatar/ });

describe("AvatarPicker", () => {
  it("offers exactly the bundled avatars and no upload control", () => {
    renderPicker();

    expect(screen.getAllByRole("radio")).toHaveLength(AVATAR_COUNT);
    expect(document.querySelector("input[type=file]")).toBeNull();
  });

  it("names each tile by its place in the set", () => {
    renderPicker();

    expect(screen.getByRole("radio", { name: `Avatar 7 of ${AVATAR_COUNT}` })).toBeInTheDocument();
  });

  it("reports the tile the user picks", async () => {
    const onSelect = vi.fn();
    renderPicker({ onSelect });

    await userEvent.click(screen.getByRole("radio", { name: `Avatar 7 of ${AVATAR_COUNT}` }));

    expect(onSelect).toHaveBeenCalledWith(7);
  });

  it("lets the user hand the choice back to Poscal", async () => {
    const onSelect = vi.fn();
    renderPicker({ value: 9, onSelect });

    await userEvent.click(screen.getByRole("button", { name: /Let Poscal choose/i }));

    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("marks the current choice as selected", () => {
    renderPicker({ value: 3 });

    expect(screen.getByRole("radio", { name: `Avatar 3 of ${AVATAR_COUNT}` })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("radio", { name: `Avatar 4 of ${AVATAR_COUNT}` })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("shows each tile with its bundled image", () => {
    renderPicker();

    expect(
      screen.getByRole("radio", { name: `Avatar 20 of ${AVATAR_COUNT}` }).querySelector("img"),
    ).toHaveAttribute("src", avatarSrcFor(AVATAR_COUNT));
  });

  it("previews the tile the keyboard is pointing at", async () => {
    renderPicker({ value: 1 });

    await userEvent.tab();
    await userEvent.keyboard("{ArrowRight}");

    expect(previewImage()).toHaveAttribute("src", avatarSrcFor(2));
    expect(screen.getByRole("status")).toHaveTextContent(`Avatar 2 of ${AVATAR_COUNT}`);
  });

  it("walks a full row with the down arrow", async () => {
    renderPicker({ value: 1 });

    await userEvent.tab();
    await userEvent.keyboard("{ArrowDown}");

    expect(previewImage()).toHaveAttribute("src", avatarSrcFor(5));
  });

  it("keeps only the current choice in the tab order", () => {
    renderPicker({ value: 6 });

    const tabbable = screen
      .getAllByRole("radio")
      .filter((tile) => tile.getAttribute("tabindex") === "0");

    expect(tabbable).toHaveLength(1);
    expect(tabbable[0]).toHaveAccessibleName(`Avatar 6 of ${AVATAR_COUNT}`);
  });

  it("blocks repeat picks while a save is in flight", () => {
    renderPicker({ value: 2, pending: true });

    expect(screen.getByRole("radiogroup")).toHaveAttribute("aria-busy", "true");

    const tiles = within(screen.getByRole("radiogroup"))
      .getAllByRole("radio")
      .filter((tile) => (tile as HTMLButtonElement).disabled);

    expect(tiles).toHaveLength(AVATAR_COUNT);
  });
});
