import { useState } from "react";
import { X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "convex/react";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "../../convex/_generated/api";

const DISMISS_KEY = "poscal:first100-prompt-dismissed";

/**
 * Greets an opener with the relaunch offer. Stays silent for anyone who
 * already holds a seat, and goes away for good once the hundred are gone.
 */
export function First100Prompt() {
  const location = useLocation();
  const { user } = useAuth();
  const signedIn = Boolean(user?.email);
  const seats = useQuery(api.first100.seatMap);
  const held = useQuery(api.first100.mySeat, signedIn ? {} : "skip");
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY) === "1");

  if (dismissed) return null;
  if (location.pathname === "/first100") return null;
  if (signedIn && held === undefined) return null;
  if (held && held.status !== "none") return null;
  if (!seats || seats.seatsLeft === 0) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
  };

  return (
    <div className="fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] z-40 px-4">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-border bg-background/95 p-4 shadow-soft backdrop-blur supports-[backdrop-filter]:bg-background/85">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">
              The first 100 get a free week of Pro
            </p>
            <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
              <span className="tabular-nums">{seats.seatsLeft}</span> seats left. Claim one with
              the address you will sign up with.
            </p>
          </div>
          <button
            type="button"
            onClick={dismiss}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-label="Dismiss the free Pro offer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <Link
          to="/first100"
          className="mt-3 flex h-11 w-full items-center justify-center rounded-xl bg-brand text-sm font-semibold text-brand-foreground transition-all active:scale-[0.98]"
        >
          Claim my seat
        </Link>
      </div>
    </div>
  );
}