import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";

import poscalLogo from "@/assets/poscal-logo.png";
import poscalLogoLight from "@/assets/poscal-logo-light.png";
import { AuthField, authInputClassName } from "@/components/auth/AuthField";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { api } from "../../convex/_generated/api";

type Notice = { tone: "good" | "bad"; text: string; seat?: number };

const bankedUntil = (ms: number) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(ms);

/**
 * The relaunch offer: a public seat list that works before anyone has an
 * account, and a week that only starts when they spend it.
 */
const First100 = () => {
  const { user } = useAuth();
  const signedIn = Boolean(user?.email);
  const seats = useQuery(api.first100.seatMap);
  const held = useQuery(api.first100.mySeat, signedIn ? {} : "skip");
  const claimSeat = useMutation(api.first100.claim);
  const redeemWeek = useMutation(api.first100.redeem);

  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [bankedMs, setBankedMs] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const seatsLeft = seats?.seatsLeft ?? null;
  const soldOut = seatsLeft === 0;
  const heldSeat = held?.status === "reserved" ? held.seat : null;
  const spentUntil =
    bankedMs ?? (held?.status === "redeemed" ? held.creditedUntilMs : null);

  const reserve = async () => {
    setBusy(true);
    try {
      const result = await claimSeat({ email: email.trim(), company: company || undefined });
      if (result.reason === "reserved") {
        setNotice({ tone: "good", text: `Seat #${result.seat} is yours.`, seat: result.seat });
      } else if (result.reason === "duplicate") {
        setNotice({
          tone: "good",
          text: `That address already reserved Seat #${result.seat}.`,
          seat: result.seat,
        });
      } else if (result.reason === "full") {
        setNotice({ tone: "bad", text: "All 100 seats are gone." });
      } else if (result.reason === "throttled") {
        setNotice({ tone: "bad", text: "That was quick. Try again in a moment." });
      } else {
        setNotice({ tone: "bad", text: "Enter a valid email address." });
      }
    } catch {
      setNotice({ tone: "bad", text: "We could not save that. Try again." });
    } finally {
      setBusy(false);
    }
  };

  const spend = async () => {
    setBusy(true);
    try {
      const result = await redeemWeek({});
      if (result.reason === "redeemed" || result.reason === "already") {
        if (result.creditedUntilMs) setBankedMs(result.creditedUntilMs);
        setNotice({ tone: "good", text: "Your week is banked to this account." });
      } else {
        setNotice({ tone: "bad", text: "No seat matches this address yet." });
      }
    } catch {
      setNotice({ tone: "bad", text: "Verify your email address, then try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-dvh bg-background px-5 py-10">
      <div className="mx-auto w-full max-w-md">
        <img
          src={poscalLogo}
          alt="Poscal"
          className="h-7 w-auto object-contain dark:hidden"
        />
        <img
          src={poscalLogoLight}
          alt="Poscal"
          className="hidden h-7 w-auto object-contain dark:block"
        />
        <p className="mt-4 text-[13px] font-semibold uppercase tracking-wide text-brand">
          Poscal is back
        </p>
        <h1 className="mt-2 font-display text-2xl font-semibold leading-snug text-foreground">
          The first 100 get a free week of Pro
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-secondary-foreground">
          When Pro opens in 2027, the hundred people who claim first get seven days on us.
          Reserve a seat now with the address you will sign up with.
        </p>

        <section className="mt-6 rounded-3xl bg-secondary px-5 py-5">
          {soldOut ? (
            <p className="font-display text-2xl font-semibold leading-snug text-foreground">
              All 100 seats are gone.
            </p>
          ) : (
            <>
              <p className="font-display text-4xl font-semibold leading-none tracking-tight tabular-nums text-foreground">
                {seatsLeft === null ? "—" : seatsLeft}
              </p>
              <p className="mt-2 text-[13px] font-medium text-secondary-foreground">
                seats left of 100
              </p>
            </>
          )}
        </section>

        {spentUntil ? (
          <p className="mt-4 rounded-2xl border border-brand/30 bg-brand/10 px-4 py-3 text-[15px] font-semibold text-foreground">
            Banked until {bankedUntil(spentUntil)}
          </p>
        ) : null}

        {heldSeat !== null ? (
          <button
            type="button"
            onClick={spend}
            disabled={busy}
            className="mt-4 h-14 w-full rounded-2xl bg-brand text-base font-semibold text-brand-foreground transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            Redeem my week
          </button>
        ) : null}

        {!soldOut && spentUntil === null && heldSeat === null ? (
          <form
            className="mt-4 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void reserve();
            }}
          >
            <AuthField id="promo-email" label="Email address">
              <input
                id="promo-email"
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setNotice(null);
                }}
                placeholder="you@example.com"
                autoComplete="email"
                inputMode="email"
                required
                className={authInputClassName}
              />
            </AuthField>

            <div aria-hidden="true" className="hidden h-0 overflow-hidden">
              <label htmlFor="promo-company">Company</label>
              <input
                id="promo-company"
                name="company"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={company}
                onChange={(event) => setCompany(event.target.value)}
              />
            </div>

            <button
              type="submit"
              disabled={busy || email.trim().length === 0}
              className="h-14 w-full rounded-2xl bg-brand text-base font-semibold text-brand-foreground transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Reserve my seat
            </button>
          </form>
        ) : null}

        <div aria-live="polite" role="status" className={cn("mt-4", notice ? "" : "sr-only")}>
          {notice ? (
            <p
              className={cn(
                "rounded-2xl px-4 py-3 text-[15px] font-medium",
                notice.tone === "good"
                  ? "bg-secondary text-foreground"
                  : "border border-destructive/40 bg-destructive/10 text-destructive",
              )}
            >
              {notice.text}
              {notice.seat ? (
                <span className="mt-1 block text-[13px] font-medium text-secondary-foreground">
                  Sign up with that address, then come back here to redeem the week.
                </span>
              ) : null}
            </p>
          ) : (
            <span className="sr-only">Nothing to report yet.</span>
          )}
        </div>

        <p className="mt-6 text-[13px] leading-relaxed text-secondary-foreground">
          We use this address to hold your seat and to tell you when Pro opens. No newsletter,
          no resale, and one seat per address.
        </p>
        <p className="mt-3 text-[13px] text-secondary-foreground">
          {signedIn ? (
            <Link to="/journal" className="font-semibold text-brand underline-offset-4 underline">
              Back to your journal
            </Link>
          ) : (
            <>
              Already trading here?{" "}
              <Link to="/signin" className="font-semibold text-brand underline-offset-4 underline">
                Sign in
              </Link>{" "}
              to redeem.
            </>
          )}
        </p>
      </div>
    </main>
  );
};

export default First100;
