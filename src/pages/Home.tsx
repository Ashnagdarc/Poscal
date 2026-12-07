import { useNavigate } from "react-router-dom";
import { Bell, CalendarDays } from "lucide-react";

import { HomeSummary } from "@/components/home/HomeSummary";
import { UserAvatar } from "@/components/UserAvatar";
import { useAuth } from "@/contexts/AuthContext";
import { useSubscription } from "@/contexts/SubscriptionContext";
import { useRequireOnboarding } from "@/hooks/use-require-onboarding";

const chromeButtonClassName =
  "flex h-11 w-11 items-center justify-center rounded-full bg-chip text-chip-foreground transition active:scale-95";

const Home = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isPaid } = useSubscription();
  const isReady = useRequireOnboarding();

  if (!isReady) {
    return (
      <div className="flex min-h-full items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-foreground border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col bg-background">
      <header className="mx-auto flex w-full max-w-2xl items-center justify-between px-6 pb-2 pt-[max(3rem,env(safe-area-inset-top))] md:max-w-3xl">
        <button
          onClick={() => navigate(user ? "/profile" : "/signin")}
          aria-label={user ? "Open profile" : "Sign in"}
          className="transition active:scale-95"
        >
          <UserAvatar
            size="sm"
            name={user?.full_name}
            email={user?.email}
            src={user?.avatar_url}
            pro={isPaid}
            className="rounded-full ring-2 ring-mint/60"
          />
        </button>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => navigate("/calendar")}
            aria-label="Open the economic calendar"
            className={chromeButtonClassName}
          >
            <CalendarDays className="h-[18px] w-[18px]" />
          </button>
          {user ? (
            <button
              onClick={() => navigate("/notifications")}
              aria-label="Open notifications"
              className={chromeButtonClassName}
            >
              <Bell className="h-[18px] w-[18px]" />
            </button>
          ) : null}
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-6 md:max-w-3xl"
      >
        <HomeSummary />
      </main>
    </div>
  );
};

export default Home;
