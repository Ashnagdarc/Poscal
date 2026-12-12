import { useRef, type ReactNode, type Ref } from "react";
import { motion } from "motion/react";
import { useLocation, useNavigate } from "react-router-dom";
import { CalendarDaysIcon } from "@/components/ui/calendar-days";
import { ChartLineIcon } from "@/components/ui/chart-line";
import { FileStackIcon } from "@/components/ui/file-stack";
import { HouseIcon } from "@/components/ui/house";
import { SettingsIcon } from "@/components/ui/settings";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

interface AnimatedIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}

interface NavItem {
  path: string;
  label: string;
  renderIcon: (ref: Ref<AnimatedIconHandle>) => ReactNode;
}

const iconClassName = "flex h-5 w-5 items-center justify-center";

// Guests get the summary shell and the free calculator; everything with data needs auth (MC-023).
const publicPaths = new Set(["/", "/calculator"]);

const navItems: NavItem[] = [
  {
    path: "/",
    label: "Home",
    renderIcon: (ref) => (
      <HouseIcon
        ref={ref}
        aria-hidden="true"
        data-animated-icon="nav-home"
        size={18}
        className={iconClassName}
      />
    ),
  },
  {
    path: "/calculator",
    label: "Calculate",
    renderIcon: (ref) => (
      <ChartLineIcon
        ref={ref}
        aria-hidden="true"
        data-animated-icon="nav-calculate"
        size={18}
        className={iconClassName}
      />
    ),
  },
  {
    path: "/calendar",
    label: "Calendar",
    renderIcon: (ref) => (
      <CalendarDaysIcon
        ref={ref}
        aria-hidden="true"
        data-animated-icon="nav-calendar"
        size={18}
        className={iconClassName}
      />
    ),
  },
  {
    path: "/journal",
    label: "Journal",
    renderIcon: (ref) => (
      <FileStackIcon
        ref={ref}
        aria-hidden="true"
        data-animated-icon="nav-journal"
        size={18}
        className={iconClassName}
      />
    ),
  },
  {
    path: "/settings",
    label: "Settings",
    renderIcon: (ref) => (
      <SettingsIcon
        ref={ref}
        aria-hidden="true"
        data-animated-icon="nav-settings"
        size={18}
        className={iconClassName}
      />
    ),
  },
];

interface BottomNavProps {
  persistent?: boolean;
}

export const BottomNav = ({ persistent = false }: BottomNavProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const activeIndex = navItems.findIndex(({ path }) => {
    if (path === "/calculator") {
      return location.pathname === "/calculator" || location.pathname.startsWith("/calculator/");
    }
    if (path === "/calendar") {
      return location.pathname === "/calendar" || location.pathname === "/news";
    }
    if (path === "/settings") {
      return (
        location.pathname === "/settings" || location.pathname === "/profile"
      );
    }
    return location.pathname === path;
  });

  // When a persistent nav is mounted at app shell level, suppress page-level nav instances.
  if (
    !persistent &&
    (window as Window & { __POSCAL_PERSISTENT_NAV_MOUNTED?: boolean })
      .__POSCAL_PERSISTENT_NAV_MOUNTED
  ) {
    return null;
  }

  if (persistent) {
    (
      window as Window & { __POSCAL_PERSISTENT_NAV_MOUNTED?: boolean }
    ).__POSCAL_PERSISTENT_NAV_MOUNTED = true;
  }

  const handleNav = (path: string) => {
    if (!user && !publicPaths.has(path)) {
      navigate(`/signin?returnTo=${encodeURIComponent(path)}&reason=protected`);
      return;
    }
    navigate(path);
  };

  // Home is the one ink page, so its nav has to disappear into the page behind it.
  const ink = location.pathname === "/";

  return (
    <nav
      className={cn(
        "z-40 shrink-0 px-3 pt-1.5 backdrop-blur-xl pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]",
        ink
          ? "bg-ink-surface/95 supports-[backdrop-filter]:bg-ink-surface/85"
          : "bg-background/95 supports-[backdrop-filter]:bg-background/85",
      )}
      role="navigation"
      aria-label="Main navigation"
    >
      <div className="mx-auto flex w-full max-w-md items-center justify-around">
        {navItems.map((item, index) => {
          const isActive = index === activeIndex;
          const locked = !user && !publicPaths.has(item.path);

          return (
            <BottomNavItem
              key={item.path}
              item={item}
              isActive={isActive}
              locked={locked}
              ink={ink}
              onNavigate={handleNav}
            />
          );
        })}
      </div>
    </nav>
  );
};

function BottomNavItem({
  item,
  isActive,
  locked,
  ink,
  onNavigate,
}: {
  item: NavItem;
  isActive: boolean;
  locked: boolean;
  ink: boolean;
  onNavigate: (path: string) => void;
}) {
  const iconRef = useRef<AnimatedIconHandle>(null);
  const startIconAnimation = () => iconRef.current?.startAnimation();
  const stopIconAnimation = () => iconRef.current?.stopAnimation();

  return (
    <motion.div className="relative flex flex-1 flex-col items-center">
      <motion.button
        type="button"
        onClick={() => onNavigate(item.path)}
        onMouseEnter={startIconAnimation}
        onMouseLeave={stopIconAnimation}
        onFocus={startIconAnimation}
        onBlur={stopIconAnimation}
        whileTap={{ scale: 0.96 }}
        aria-label={locked ? `${item.label} (sign in required)` : item.label}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "relative z-10 flex h-11 w-full flex-col items-center justify-center gap-1 rounded-full px-1 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          ink ? "focus-visible:ring-offset-ink-surface" : "focus-visible:ring-offset-background",
          isActive
            ? ink
              ? "bg-mint/20 text-mint"
              : "bg-mint/25 text-mint-foreground"
            : locked
              ? ink
                ? "text-ink-surface-foreground/30"
                : "text-muted-foreground/50"
              : ink
                ? "text-ink-surface-foreground/55 hover:text-ink-surface-foreground"
                : "text-muted-foreground hover:text-foreground",
        )}
      >
        {item.renderIcon(iconRef)}
        <span className="max-w-full truncate whitespace-nowrap text-[11px] font-semibold leading-none">
          {item.label}
        </span>
      </motion.button>
    </motion.div>
  );
}
