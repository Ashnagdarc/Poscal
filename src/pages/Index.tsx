import { ConnectedCalculator as Calculator } from "@/components/ConnectedCalculator";
import { useRequireOnboarding } from "@/hooks/use-require-onboarding";

const Index = () => {
  const isReady = useRequireOnboarding();

  if (!isReady) {
    return (
      <div className="flex min-h-full items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-foreground border-t-transparent" />
      </div>
    );
  }

  return <Calculator />;
};

export default Index;
