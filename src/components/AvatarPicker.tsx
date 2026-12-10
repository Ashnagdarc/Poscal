import { useRef, useState } from "react";
import { Check, Shuffle } from "lucide-react";
import { AVATAR_COUNT, avatarSrcFor } from "../../shared/avatars";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Tiles per row, so the arrow keys walk the grid the way it is read. */
const COLUMNS = 4;

type AvatarPickerProps = {
  value: number | null;
  onSelect: (preset: number | null) => void;
  pending?: boolean;
  className?: string;
};

const clampTile = (index: number) => Math.min(AVATAR_COUNT, Math.max(1, index));

export const AvatarPicker = ({
  value,
  onSelect,
  pending = false,
  className,
}: AvatarPickerProps) => {
  const tiles = useRef<Array<HTMLButtonElement | null>>([]);
  const [pointing, setPointing] = useState<number | null>(null);
  const shown = pointing ?? value ?? 1;

  const focusTile = (index: number) => {
    setPointing(index);
    tiles.current[clampTile(index) - 1]?.focus();
  };

  const handleKeyDown = (index: number) => (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const steps: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: COLUMNS,
      ArrowUp: -COLUMNS,
    };

    if (event.key in steps) {
      event.preventDefault();
      focusTile(index + steps[event.key]);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      focusTile(1);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      focusTile(AVATAR_COUNT);
    }
  };

  return (
    <div className={cn("space-y-4", className)}>
      <div className="flex items-center gap-4">
        <img
          src={avatarSrcFor(shown)}
          alt={`Previewing avatar ${shown} of ${AVATAR_COUNT}`}
          className="h-20 w-20 rounded-full bg-secondary ring-1 ring-border"
        />
        <div className="min-w-0">
          <p role="status" className="text-[13px] font-medium text-muted-foreground">
            Avatar {shown} of {AVATAR_COUNT}
          </p>
          <p className="mt-1 text-[13px] leading-snug text-foreground/80">
            {value ? `Your pick: avatar ${value}` : "Poscal picks for you until you choose"}
          </p>
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label="Poscal avatars"
        aria-busy={pending}
        className="grid grid-cols-4 gap-3"
      >
        {Array.from({ length: AVATAR_COUNT }, (_, i) => i + 1).map((index) => (
          <button
            key={index}
            ref={(node) => {
              tiles.current[index - 1] = node;
            }}
            type="button"
            role="radio"
            aria-checked={value === index}
            aria-label={`Avatar ${index} of ${AVATAR_COUNT}`}
            tabIndex={index === (value ?? 1) ? 0 : -1}
            disabled={pending}
            onFocus={() => setPointing(index)}
            onClick={() => onSelect(index)}
            onKeyDown={handleKeyDown(index)}
            className={cn(
              "relative aspect-square rounded-full ring-1 transition-[transform,box-shadow] active:scale-95",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              value === index
                ? "ring-brand focus-visible:ring-brand"
                : "ring-border hover:ring-brand/60 focus-visible:ring-brand",
              pending && "disabled:cursor-not-allowed disabled:opacity-60",
            )}
          >
            <span className="absolute inset-0 overflow-hidden rounded-full">
              <img
                src={avatarSrcFor(index)}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </span>
            {value === index ? (
              <span
                aria-hidden="true"
                className="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-brand-foreground ring-2 ring-background"
              >
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
            ) : null}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-full justify-start gap-2"
          disabled={pending}
          onClick={() => onSelect(null)}
        >
          <Shuffle className="h-4 w-4 shrink-0" aria-hidden="true" />
          Let Poscal choose
        </Button>
        <p className="text-[13px] leading-snug text-muted-foreground">
          The auto pick comes from your account, so it stays the same on every device.
        </p>
      </div>
    </div>
  );
};
