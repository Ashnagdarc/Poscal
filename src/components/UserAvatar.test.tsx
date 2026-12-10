import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { UserAvatar } from "@/components/UserAvatar";
import { AVATAR_COUNT, avatarSrcFor, autoAvatarIndex } from "../../shared/avatars";

afterEach(cleanup);

describe("UserAvatar", () => {
  it("shows the preset the user chose", () => {
    render(<UserAvatar userId="ks7dfky11xc9333z9qxyv5z7ss8a9jw6" preset={7} />);

    expect(screen.getByRole("img")).toHaveAttribute("src", avatarSrcFor(7));
  });

  it("auto-selects a stable avatar when nobody has chosen one", () => {
    render(<UserAvatar userId="ks7dfky11xc9333z9qxyv5z7ss8a9jw6" preset={null} />);

    expect(screen.getByRole("img")).toHaveAttribute(
      "src",
      avatarSrcFor(autoAvatarIndex("ks7dfky11xc9333z9qxyv5z7ss8a9jw6")),
    );
  });

  it("prefers a stored preset over the auto pick", () => {
    const userId = "ks7dfky11xc9333z9qxyv5z7ss8a9jw6";
    const auto = autoAvatarIndex(userId);
    const chosen = auto === AVATAR_COUNT ? 1 : auto + 1;

    render(<UserAvatar userId={userId} preset={chosen} />);

    expect(screen.getByRole("img")).toHaveAttribute("src", avatarSrcFor(chosen));
  });

  it("falls back to initials when there is no identity at all", () => {
    render(<UserAvatar name="Trader One" email="trader@example.com" />);

    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("TO")).toBeInTheDocument();
  });
});
