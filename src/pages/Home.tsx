import { useNavigate } from "react-router-dom";

import { HomeSummary } from "@/components/home/HomeSummary";
import { PageHeader } from "@/components/PageHeader";
import { UserAvatar } from "@/components/UserAvatar";
import { useAuth } from "@/contexts/AuthContext";
import { useSubscription } from "@/contexts/SubscriptionContext";
import { useRequireOnboarding } from "@/hooks/use-require-onboarding";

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
    <div className="min-h-full bg-background">
      <PageHeader
        title="Poscal"
        subtitle="Home"
        actions={
          <button
            onClick={() => navigate(user ? "/profile" : "/signin")}
            className="rounded-full transition-transform active:scale-95"
            aria-label={user ? "Open profile" : "Sign in"}
          >
            <UserAvatar
              size="sm"
              name={user?.full_name}
              email={user?.email}
              src={user?.avatar_url}
              pro={isPaid}
              className="rounded-xl"
            />
          </button>
        }
      />

      <main id="main-content" className="mx-auto w-full max-w-2xl px-6 pb-8 md:max-w-3xl">
        <HomeSummary />
      </main>
    </div>
  );
};

export default Home;
