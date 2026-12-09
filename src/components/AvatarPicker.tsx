import { AVATAR_COUNT, avatarSrcFor } from "../../shared/avatars";
import { cn } from "@/lib/utils";

type AvatarPickerProps = {
  value: number | null;
  onSelect: (preset: number | null) => void;
  className?: string;
};

export const AvatarPicker = ({ value, onSelect, className }: AvatarPickerProps) => {
  return (
    <div className={cn("space-y-3", className)}>
      <div
        role="listbox"
        aria-label="Poscal avatars"
        className="grid grid-cols-5 gap-2 sm:grid-cols-10"
      >
        {Array.from({ length: AVATAR_COUNT }, (_, i) => i + 1).map((index) => (
          <button
            key={index}
            type="button"
            role="option"
            aria-selected={value === index}
            aria-label={`Avatar ${index}`}
            onClick={() => onSelect(index)}
            className={cn(
              "aspect-square overflow-hidden rounded-full border-2 bg-secondary transition-transform active:scale-95",
              value === index
                ? "border-brand"
                : "border-transparent hover:border-brand/40",
            )}
          >
            <img
              src={avatarSrcFor(index)}
              alt={`Avatar ${index}`}
              className="h-full w-full object-cover"
            />
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => onSelect(null)}
        className="text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
      >
        Let Poscal auto-select one
      </button>
    </div>
  );
};
