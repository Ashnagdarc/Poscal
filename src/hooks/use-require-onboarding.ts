import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

/**
 * Landing routes send first-time visitors through onboarding before the app
 * shell, so every entry point behaves the same.
 */
export const useRequireOnboarding = () => {
  const navigate = useNavigate();
  const [isReady] = useState(() => Boolean(localStorage.getItem("hasSeenOnboarding")));

  useEffect(() => {
    if (!isReady) navigate("/welcome", { replace: true });
  }, [isReady, navigate]);

  return isReady;
};
