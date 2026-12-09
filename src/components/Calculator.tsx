import { useState, useMemo, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  TrendingDown,
  TrendingUp,
  ChevronRight,
  Target,
  X,
} from "lucide-react";
import { NumPad } from "./NumPad";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { PageHeader } from "./PageHeader";
import { UserAvatar } from "./UserAvatar";
import {
  CurrencyGrid,
  FEATURED_CURRENCY_PAIRS,
  CurrencyPair,
  detectPipDecimal,
} from "./CurrencyGrid";
import { StopLossSelector } from "./StopLossSelector";
import { useCurrency } from "@/contexts/CurrencyContext";
import type { User } from "@/contexts/AuthContext";
import { pipsToPrices, pricesToPips } from "@/lib/calculatorModeSync";
import { getStopLossUnitLabel } from "@/lib/instrumentSpecs";
import {
  calculatePositionSize,
  getInstrumentSpec,
  isCrossPair,
  requiredAccountCurrencyUsdPair,
  requiredConversionPair,
  requiresEntryForPipValue,
} from "@/lib/positionSizeCalculator";
import { useAutoMarketPrices } from "@/hooks/use-auto-market-prices";
import { toast } from "sonner";
import {
  loadBrokerProfileSnapshot,
  resolveAutomaticBrokerProfile,
  type BrokerProfileSnapshot,
} from "@/lib/trading/brokerProfiles";

// Account code is loaded only when saving outside maintenance mode.
const saveJournalEntry = async (...args: Parameters<typeof import("@/lib/calculatorHistory").saveJournalEntry>) =>
  (await import("@/lib/calculatorHistory")).saveJournalEntry(...args);
const createJournalEntry = async (...args: Parameters<typeof import("@/lib/convexJournal").createJournalEntry>) =>
  (await import("@/lib/convexJournal")).createJournalEntry(...args);

export interface HistoryItem {
  id: string;
  pair: string;
  direction?: 'buy' | 'sell';
  balance: number;
  risk: number;
  stopLoss: number;
  takeProfit: number;
  positionSize: number;
  riskReward: number;
  timestamp: Date;
}

const normalizePrefillSymbol = (symbol: string) => {
  const normalized = symbol.trim().toUpperCase().replace(/-/g, "/");
  if (normalized.includes("/")) return normalized;
  if (normalized.length === 6) return `${normalized.slice(0, 3)}/${normalized.slice(3)}`;
  return normalized;
};

const getDirectionFromOrderType = (orderType: string | null): "buy" | "sell" => {
  if (!orderType) return "buy";
  const normalized = orderType
    .trim()
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/-/g, "_")
    .toLowerCase();

  return normalized.startsWith("sell") ? "sell" : "buy";
};

const normalizeOrderType = (value: string | null): "buy" | "sell" | "buy_limit" | "sell_limit" | "buy_stop" | "sell_stop" | null => {
  if (!value) return null;

  const normalized = value
    .trim()
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/-/g, "_")
    .toLowerCase();

  switch (normalized) {
    case "buy":
    case "sell":
    case "buy_limit":
    case "sell_limit":
    case "buy_stop":
    case "sell_stop":
      return normalized;
    default:
      return null;
  }
};

interface CalculatorProps {
  user?: User | null;
  isPaid?: boolean;
  activeJournalId?: string | null;
  accountMaintenance?: boolean;
}

export const Calculator = ({
  user = null,
  isPaid = false,
  activeJournalId = null,
  accountMaintenance = false,
}: CalculatorProps = {}) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [brokerSnapshot, setBrokerSnapshot] = useState<BrokerProfileSnapshot | null>(null);
  const [accountBalance, setAccountBalance] = useState("");
  const [tradeDirection, setTradeDirection] = useState<'buy' | 'sell'>('buy');
  const [riskPercent, setRiskPercent] = useState(1);
  const [stopLossPips, setStopLossPips] = useState("");
  const [takeProfitPips, setTakeProfitPips] = useState("");
  const [calculationMode, setCalculationMode] = useState<"pips" | "price">("pips");
  const [entryPrice, setEntryPrice] = useState("");
  const [stopLossPrice, setStopLossPrice] = useState("");
  const [takeProfitPrice, setTakeProfitPrice] = useState("");
  const [conversionRate, setConversionRate] = useState("");
  const [accountCcyRate, setAccountCcyRate] = useState("");
  const [selectedPair, setSelectedPair] = useState<CurrencyPair>(FEATURED_CURRENCY_PAIRS[0]);
  
  // UI State
  type NumPadField =
    | "balance"
    | "takeProfit"
    | "entryPrice"
    | "stopLossPrice"
    | "takeProfitPrice"
    | "conversionRate"
    | "accountCcyRate";
  const [showNumPad, setShowNumPad] = useState<NumPadField | null>(null);
  const [showCurrencyGrid, setShowCurrencyGrid] = useState(false);
  const [showStopLossSelector, setShowStopLossSelector] = useState(false);
  const [numPadValue, setNumPadValue] = useState("");

  const { currency } = useCurrency();
  const [isSavingToJournal, setIsSavingToJournal] = useState(false);
  const isJournalLogFlow = searchParams.get("journalLog") === "1";
  const journalLogDate = searchParams.get("journalDate");
  const riskDisplayCurrency = currency;

  const needsEntryForPipValue = requiresEntryForPipValue(selectedPair.symbol);
  const selectedIsCross = isCrossPair(selectedPair.symbol);
  const conversionPair = selectedIsCross
    ? requiredConversionPair(selectedPair.symbol)
    : null;
  const accountCcyPair = requiredAccountCurrencyUsdPair(currency.code);
  // When cross and account FX need the same pair, one field is enough.
  const accountFxSharesCrossField =
    Boolean(accountCcyPair) && Boolean(conversionPair) && accountCcyPair === conversionPair;
  const needsSeparateAccountFx =
    Boolean(accountCcyPair) && !accountFxSharesCrossField;

  const {
    prices: autoMarketPrices,
    allPrices: autoAllPrices,
    isLoading: autoRatesLoading,
    isError: autoRatesError,
  } = useAutoMarketPrices([
    conversionPair,
    accountCcyPair,
    needsEntryForPipValue ? selectedPair.symbol : null,
  ]);

  const userMarketPrices = useMemo(() => {
    const prices: Record<string, number> = { ...(autoMarketPrices ?? {}) };
    if (conversionPair) {
      const rate = parseFloat(conversionRate);
      if (Number.isFinite(rate) && rate > 0) {
        prices[conversionPair] = rate;
      }
    }
    if (accountCcyPair && !accountFxSharesCrossField) {
      const rate = parseFloat(accountCcyRate);
      if (Number.isFinite(rate) && rate > 0) {
        prices[accountCcyPair] = rate;
      }
    }
    return Object.keys(prices).length > 0 ? prices : null;
  }, [
    autoMarketPrices,
    conversionPair,
    conversionRate,
    accountCcyPair,
    accountCcyRate,
    accountFxSharesCrossField,
  ]);

  const hasAutoConversionRate = Boolean(
    conversionPair && autoMarketPrices && autoMarketPrices[conversionPair],
  );
  const hasAutoAccountFxRate = Boolean(
    accountCcyPair && autoMarketPrices && autoMarketPrices[accountCcyPair],
  );
  const showConversionRateField =
    selectedIsCross && Boolean(conversionPair) && !hasAutoConversionRate;
  const showAccountFxField =
    needsSeparateAccountFx && Boolean(accountCcyPair) && !hasAutoAccountFxRate;

  // USD/XXX pip value needs a mid; prefer typed entry, else live mid.
  const effectiveEntryPrice = useMemo(() => {
    const typed = parseFloat(entryPrice);
    if (Number.isFinite(typed) && typed > 0) return typed;
    if (needsEntryForPipValue && autoAllPrices) {
      const live = autoAllPrices[selectedPair.symbol];
      if (Number.isFinite(live) && live > 0) return live;
    }
    return null;
  }, [entryPrice, needsEntryForPipValue, autoAllPrices, selectedPair.symbol]);
  
  const [showCustomRisk, setShowCustomRisk] = useState(false);
  const [customRiskInput, setCustomRiskInput] = useState("");

  useEffect(() => {
    let cancelled = false;
    void loadBrokerProfileSnapshot()
      .then((snapshot) => {
        if (!cancelled) setBrokerSnapshot(snapshot);
      })
      .catch(() => {
        // Broker data is optional. Poscal Standard remains the fallback.
        if (!cancelled) setBrokerSnapshot(null);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const automaticBrokerResolution = useMemo(
    () => resolveAutomaticBrokerProfile(
      brokerSnapshot,
      selectedPair.symbol,
      5,
    ),
    [brokerSnapshot, selectedPair.symbol],
  );

  useEffect(() => {
    setConversionRate("");
  }, [conversionPair]);

  useEffect(() => {
    setAccountCcyRate("");
  }, [accountCcyPair]);

  useEffect(() => {
    // Price mode keeps the stop the user typed. Only pip mode derives prices,
    // including when buy/sell flips the stop to the correct side of entry.
    if (calculationMode !== "pips") return;

    const spec = getInstrumentSpec(selectedPair.symbol);
    const entry = parseFloat(entryPrice);
    const stopPips = parseFloat(stopLossPips);
    if (!spec || !Number.isFinite(entry) || !Number.isFinite(stopPips)) return;

    const converted = pipsToPrices({
      spec,
      direction: tradeDirection,
      entryPrice: entry,
      stopLossPips: stopPips,
      takeProfitPips: parseFloat(takeProfitPips) || null,
    });

    setStopLossPrice(converted.stopLossPrice);
    if (converted.takeProfitPrice) {
      setTakeProfitPrice(converted.takeProfitPrice);
    }
  }, [calculationMode, tradeDirection, selectedPair.symbol, entryPrice, stopLossPips, takeProfitPips]);

  useEffect(() => {
    const symbol = searchParams.get("symbol");
    const entry = searchParams.get("entry");
    const sl = searchParams.get("stopLoss");
    const tp = searchParams.get("takeProfit");
    const slPips = searchParams.get("stopLossPips");
    const tpPips = searchParams.get("takeProfitPips");
    const balance = searchParams.get("balance");
    const risk = searchParams.get("risk");
    const orderType = searchParams.get("orderType");

    if (!symbol) return;
    if (!sl && !slPips) return;

    const normalizedSymbol = normalizePrefillSymbol(symbol);
    setSelectedPair({
      symbol: normalizedSymbol,
      pipDecimal: detectPipDecimal(normalizedSymbol),
    });
    setTradeDirection(getDirectionFromOrderType(orderType));
    if (balance) setAccountBalance(balance);
    if (risk) setRiskPercent(parseFloat(risk) || riskPercent);

    if (sl) {
      setCalculationMode("price");
      setEntryPrice(entry ?? "");
      setStopLossPrice(sl);
      setTakeProfitPrice(tp ?? "");
      return;
    }

    setCalculationMode("pips");
    if (entry) setEntryPrice(entry);
    setStopLossPips(slPips ?? "");
    setTakeProfitPips(tpPips ?? "");
  }, [searchParams]);

  const riskPresets = [0.5, 1, 2, 3];

  // Load saved settings
  useEffect(() => {
    const savedRisk = localStorage.getItem("defaultRisk");
    if (savedRisk) setRiskPercent(parseFloat(savedRisk));

    // Apply saved theme
    const savedTheme = localStorage.getItem("theme");
    if (savedTheme === "dark") {
      document.documentElement.classList.add("dark");
    }
  }, []);

  const calculation = useMemo(() => {
    const balance = parseFloat(accountBalance) || 0;
    return calculatePositionSize({
      symbol: selectedPair.symbol,
      accountBalance: balance,
      riskPercent,
      stopLossPips: calculationMode === "pips" ? parseFloat(stopLossPips) || null : null,
      takeProfitPips: calculationMode === "pips" ? parseFloat(takeProfitPips) || null : null,
      entryPrice:
        calculationMode === "price"
          ? parseFloat(entryPrice) || null
          : effectiveEntryPrice,
      stopLossPrice: calculationMode === "price" ? parseFloat(stopLossPrice) || null : null,
      takeProfitPrice: calculationMode === "price" ? parseFloat(takeProfitPrice) || null : null,
      direction: calculationMode === "price" ? tradeDirection : null,
      marketPrices: userMarketPrices,
      accountCurrency: currency.code,
      instrumentSpecOverride: automaticBrokerResolution?.override ?? null,
    });
  }, [
    accountBalance,
    riskPercent,
    stopLossPips,
    takeProfitPips,
    calculationMode,
    entryPrice,
    effectiveEntryPrice,
    stopLossPrice,
    takeProfitPrice,
    tradeDirection,
    selectedPair,
    userMarketPrices,
    currency.code,
    automaticBrokerResolution,
  ]);

  const stopLossUnit = getStopLossUnitLabel(selectedPair.symbol);

  const syncPipFieldsFromPrices = (
    nextEntry = entryPrice,
    nextStopLoss = stopLossPrice,
    nextTakeProfit = takeProfitPrice,
  ) => {
    const spec = getInstrumentSpec(selectedPair.symbol);
    const entry = parseFloat(nextEntry);
    const stop = parseFloat(nextStopLoss);
    if (!spec || !Number.isFinite(entry) || !Number.isFinite(stop)) return;

    const converted = pricesToPips({
      spec,
      entryPrice: entry,
      stopLossPrice: stop,
      takeProfitPrice: parseFloat(nextTakeProfit) || null,
    });

    setStopLossPips(String(converted.stopLossPips));
    if (converted.takeProfitPips) {
      setTakeProfitPips(String(converted.takeProfitPips));
    }
  };

  const syncPriceFieldsFromPips = (
    nextStopLossPips = stopLossPips,
    nextTakeProfitPips = takeProfitPips,
    nextEntry = entryPrice,
  ) => {
    const spec = getInstrumentSpec(selectedPair.symbol);
    const entry = parseFloat(nextEntry);
    const stopPips = parseFloat(nextStopLossPips);
    if (!spec || !Number.isFinite(entry) || !Number.isFinite(stopPips)) return;

    const converted = pipsToPrices({
      spec,
      direction: tradeDirection,
      entryPrice: entry,
      stopLossPips: stopPips,
      takeProfitPips: parseFloat(nextTakeProfitPips) || null,
    });

    setStopLossPrice(converted.stopLossPrice);
    if (converted.takeProfitPrice) {
      setTakeProfitPrice(converted.takeProfitPrice);
    }
  };

  const handleCalculationModeChange = (mode: "pips" | "price") => {
    if (mode === calculationMode) return;

    if (mode === "price") {
      const entry = parseFloat(entryPrice);
      const stopPips = parseFloat(stopLossPips);
      if (Number.isFinite(entry) && Number.isFinite(stopPips)) {
        syncPriceFieldsFromPips(stopLossPips, takeProfitPips, entryPrice);
      } else if (Number.isFinite(entry) && Number.isFinite(parseFloat(stopLossPrice))) {
        syncPipFieldsFromPrices();
      } else if (Number.isFinite(stopPips) && !Number.isFinite(entry)) {
        toast.message("Set entry price to sync pip values into prices");
      }
    } else {
      const entry = parseFloat(entryPrice);
      const stop = parseFloat(stopLossPrice);
      if (Number.isFinite(entry) && Number.isFinite(stop)) {
        syncPipFieldsFromPrices();
      }
    }

    setCalculationMode(mode);
  };

  const saveToHistory = async () => {
    if (accountMaintenance) return;
    if (!calculation.isValid || calculation.positionSize <= 0 || isSavingToJournal) return;
    if (user?.id && !activeJournalId) {
      toast.error("Create a journal before saving. Calculations attach to the active journal.");
      return;
    }

    const savedPotentialProfit =
      calculation.potentialProfitAccount > 0 ? calculation.potentialProfitAccount : null;

    const source = "manual" as const;
    const signalId = null;
    const prefilledOrderType = normalizeOrderType(searchParams.get("orderType"));
    const orderType = prefilledOrderType ?? tradeDirection;
    // Persist entry whenever the user typed one (Price mode, or Pips mode for USD-base pairs).
    const resolvedEntryPrice =
      parseFloat(entryPrice)
      || effectiveEntryPrice
      || null;
    const resolvedStopLossPrice = calculationMode === "price" ? parseFloat(stopLossPrice) || null : null;
    const resolvedTakeProfitPrice = calculationMode === "price" ? parseFloat(takeProfitPrice) || null : null;

    if (isJournalLogFlow) {
      if (!user?.id || !activeJournalId) {
        toast.error("Create or select a journal first.");
        return;
      }

      setIsSavingToJournal(true);
      try {
        const entryDate =
          journalLogDate && /^\d{4}-\d{2}-\d{2}$/.test(journalLogDate)
            ? new Date(`${journalLogDate}T12:00:00`).toISOString()
            : new Date().toISOString();

        const trade = await createJournalEntry(user.id, {
          journal_id: activeJournalId,
          pair: selectedPair.symbol,
          direction: tradeDirection,
          status: "open",
          entry_price: resolvedEntryPrice,
          exit_price: null,
          stop_loss: parseFloat(stopLossPrice) || null,
          take_profit: parseFloat(takeProfitPrice) || null,
          position_size: calculation.positionSize,
          risk_percent: riskPercent,
          pnl: null,
          notes: null,
          tags: null,
          market_condition: null,
          entry_date: entryDate,
          exit_date: null,
        });

        toast.success("Trade created. Add your charts and notes.");
        navigate(`/journal/trade/${trade.id}`);
      } catch (error) {
        console.error("[journal-log] Failed to create trade from calculator", error);
        toast.error("Could not create the journal trade.");
      } finally {
        setIsSavingToJournal(false);
      }
      return;
    }

    const newItem: HistoryItem = {
      id: Date.now().toString(),
      pair: selectedPair.symbol,
      direction: tradeDirection,
      balance: parseFloat(accountBalance),
      risk: riskPercent,
      stopLoss: calculation.stopLossPips,
      takeProfit: calculationMode === "pips"
        ? parseFloat(takeProfitPips) || 0
        : calculation.rewardToRisk > 0 ? calculation.stopLossPips * calculation.rewardToRisk : 0,
      positionSize: calculation.positionSize,
      riskReward: calculation.rewardToRisk,
      timestamp: new Date()
    };

    setIsSavingToJournal(true);
    try {
      await saveJournalEntry({
        ...newItem,
        riskAmount: calculation.riskAmount,
        symbol: selectedPair.symbol,
        orderType,
        entryPrice: resolvedEntryPrice,
        stopLossPrice: resolvedStopLossPrice,
        takeProfitPrice: resolvedTakeProfitPrice,
        lotSize: calculation.positionSize,
        actualRisk: calculation.actualRisk,
        potentialProfit: savedPotentialProfit,
        accountCurrency: currency.code,
        journalId: activeJournalId,
        source,
        signalId,
      }, user?.id);
      toast.success("Saved to journal");
    } catch (error) {
      console.error("[calculator-history] Failed to save to Convex, falling back to local history", error);
      await saveJournalEntry({
        ...newItem,
        riskAmount: calculation.riskAmount,
        symbol: selectedPair.symbol,
        orderType,
        entryPrice: resolvedEntryPrice,
        stopLossPrice: resolvedStopLossPrice,
        takeProfitPrice: resolvedTakeProfitPrice,
        lotSize: calculation.positionSize,
        actualRisk: calculation.actualRisk,
        potentialProfit: savedPotentialProfit,
        accountCurrency: currency.code,
        journalId: activeJournalId,
        source,
        signalId,
      });
      toast.success("Saved to journal");
    } finally {
      setIsSavingToJournal(false);
    }
  };

  const formatNumber = (num: number, decimals: number = 2) => {
    if (num === 0) return "—";
    return num.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  };

  const openNumPad = (type: NumPadField) => {
    const values: Record<NumPadField, string> = {
      balance: accountBalance,
      takeProfit: calculationMode === "pips" ? takeProfitPips : takeProfitPrice,
      entryPrice,
      stopLossPrice,
      takeProfitPrice,
      conversionRate,
      accountCcyRate,
    };
    setNumPadValue(values[type]);
    setShowNumPad(type);
  };

  const handleNumPadDone = () => {
    let nextEntry = entryPrice;
    let nextStopLoss = stopLossPrice;
    let nextTakeProfit = takeProfitPrice;
    let nextStopLossPips = stopLossPips;
    let nextTakeProfitPips = takeProfitPips;

    switch (showNumPad) {
      case "balance":
        setAccountBalance(numPadValue);
        break;
      case "takeProfit":
        if (calculationMode === "pips") {
          nextTakeProfitPips = numPadValue;
          setTakeProfitPips(numPadValue);
        } else {
          nextTakeProfit = numPadValue;
          setTakeProfitPrice(numPadValue);
        }
        break;
      case "entryPrice":
        nextEntry = numPadValue;
        setEntryPrice(numPadValue);
        break;
      case "stopLossPrice":
        nextStopLoss = numPadValue;
        setStopLossPrice(numPadValue);
        break;
      case "takeProfitPrice":
        nextTakeProfit = numPadValue;
        setTakeProfitPrice(numPadValue);
        break;
      case "conversionRate":
        setConversionRate(numPadValue);
        break;
      case "accountCcyRate":
        setAccountCcyRate(numPadValue);
        break;
      case null:
        break;
      default: {
        const _exhaustive: never = showNumPad;
        void _exhaustive;
        break;
      }
    }

    if (showNumPad === "entryPrice" || showNumPad === "stopLossPrice" || showNumPad === "takeProfitPrice") {
      syncPipFieldsFromPrices(nextEntry, nextStopLoss, nextTakeProfit);
    } else if (showNumPad === "takeProfit" && calculationMode === "pips") {
      syncPriceFieldsFromPips(nextStopLossPips, nextTakeProfitPips, nextEntry);
    }

    setShowNumPad(null);
    setNumPadValue("");
  };

  const numPadLabel = {
    balance: "Account Balance",
    takeProfit: calculationMode === "pips" ? "Take Profit" : "Take Profit Price",
    entryPrice: "Entry Price",
    stopLossPrice: "Stop-Loss Price",
    takeProfitPrice: "Take Profit Price",
    conversionRate: conversionPair
      ? `${conversionPair} conversion rate`
      : "Conversion rate",
    accountCcyRate: accountCcyPair
      ? `${accountCcyPair} (account FX)`
      : "Account currency FX",
  }[showNumPad ?? "balance"];

  const numPadSuffix = showNumPad === "balance"
    ? currency.code
    : showNumPad === "takeProfit" && calculationMode === "pips"
      ? stopLossUnit
      : "";

  const toggleClass = (active: boolean) =>
    `h-11 flex-1 rounded-xl text-sm font-semibold transition-colors active:scale-[0.98] ${
      active ? "bg-brand text-brand-foreground" : "bg-secondary text-foreground"
    }`;

  return (
    <div className="min-h-full bg-background">
      <PageHeader
        title="Poscal"
        subtitle="Position size"
        actions={accountMaintenance ? undefined : (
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
              preset={user?.avatar_preset}
              userId={user?.id}
              pro={isPaid}
              className="rounded-xl"
            />
          </button>
        )}
      />

      <main id="main-content" className="mx-auto w-full max-w-2xl px-6 pb-8 md:max-w-3xl">
        {/* Result first — hero outcome */}
        <section className="animate-scale-in mb-6">
          <div className="rounded-3xl bg-foreground px-6 py-7 text-background">
            <p className="mb-1 text-center text-sm font-medium opacity-60">Position size</p>
            <p className="text-center font-display text-5xl font-bold tracking-tight">
              <AnimatedNumber value={calculation.positionSize} />
            </p>
            <p className="mt-1 text-center text-lg font-medium opacity-80">lots</p>

            <div className="my-5 h-px bg-background/20" />

            <div className="grid grid-cols-2 gap-4">
              <div className="text-center">
                <p className="mb-1 text-xs font-medium opacity-60">
                  Risk ({riskDisplayCurrency.code})
                </p>
                <p className="text-lg font-semibold">
                  <AnimatedNumber
                    value={calculation.actualRisk || calculation.riskAmount}
                    decimals={0}
                    prefix={riskDisplayCurrency.symbol}
                  />
                </p>
              </div>
              <div className="text-center">
                <p className="mb-1 text-xs font-medium opacity-60">Units</p>
                <p className="text-lg font-semibold">
                  <AnimatedNumber value={calculation.units} decimals={0} />
                </p>
              </div>
            </div>

            {calculation.rewardToRisk > 0 && (
              <>
                <div className="my-5 h-px bg-background/20" />
                <div className="grid grid-cols-2 gap-4">
                  <div className="text-center">
                    <div className="mb-1 flex items-center justify-center gap-1">
                      <Target className="h-3 w-3 opacity-60" />
                      <p className="text-xs font-medium opacity-60">R:R</p>
                    </div>
                    <p className="text-lg font-semibold">
                      <AnimatedNumber value={calculation.rewardToRisk} decimals={1} prefix="1:" />
                    </p>
                  </div>
                  <div className="text-center">
                    <p className="mb-1 text-xs font-medium opacity-60">
                      Potential ({riskDisplayCurrency.code})
                    </p>
                    <p className="text-lg font-semibold">
                      <AnimatedNumber
                        value={calculation.potentialProfitAccount}
                        decimals={0}
                        prefix={`+${riskDisplayCurrency.symbol}`}
                      />
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>

          {calculation.reason && !calculation.isValid && (
            <p className="mt-3 rounded-xl bg-secondary px-4 py-3 text-center text-xs text-muted-foreground">
              {calculation.reason}
            </p>
          )}

          {calculation.isValid && calculation.positionSize > 0 && calculation.spec && (
            <details className="mt-3 rounded-xl bg-secondary px-4 py-3 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-semibold text-foreground">
                How this was calculated
              </summary>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                <span>Price distance</span>
                <span className="text-right font-medium text-foreground">
                  {formatNumber(calculation.priceDistance, 4)}
                </span>
                <span>Ticks to stop</span>
                <span className="text-right font-medium text-foreground">
                  {formatNumber(calculation.ticksToStop, 2)}
                </span>
                <span>Tick size</span>
                <span className="text-right font-medium text-foreground">
                  {calculation.spec.tickSize}
                </span>
                <span>Tick value / lot</span>
                <span className="text-right font-medium text-foreground">
                  {`$${formatNumber(calculation.tickValue, 2)}`}
                </span>
                <span>Risk / 1 lot</span>
                <span className="text-right font-medium text-foreground">
                  {`$${formatNumber(calculation.lossPerLotUsd, 2)}`}
                </span>
                <span>Contract size</span>
                <span className="text-right font-medium text-foreground">
                  {formatNumber(calculation.spec.contractSize, 0)}
                </span>
                <span>Volume step</span>
                <span className="text-right font-medium text-foreground">
                  {calculation.spec.lotStep}
                </span>
                <span>Specification</span>
                <span className="text-right font-medium text-foreground">
                  {calculation.specSource === "broker-profile"
                    ? "Automatic broker consensus"
                    : calculation.specSource === "poscal-fallback"
                      ? "Poscal Standard"
                      : calculation.specSource}
                </span>
              </div>
              {calculation.spec.brokerSpecific && calculation.specSource === "poscal-fallback" ? (
                <p className="mt-3 border-t border-border/60 pt-3 leading-relaxed">
                  No complete broker consensus is available for this instrument, so Poscal Standard is being used.
                </p>
              ) : null}
            </details>
          )}

          <button
            onClick={saveToHistory}
            disabled={accountMaintenance || !calculation.isValid || calculation.positionSize <= 0 || isSavingToJournal}
            className="mt-3 h-12 w-full rounded-xl bg-brand font-semibold text-brand-foreground transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {accountMaintenance
              ? "Journaling temporarily unavailable"
              : isSavingToJournal
              ? "Saving..."
              : isJournalLogFlow
                ? "Create Journal Trade"
                : "Save to Journal"}
          </button>

          {calculation.wasMinLotClamped && (
            <p className="mt-3 rounded-xl bg-secondary px-4 py-3 text-center text-xs text-muted-foreground">
              Minimum lot ({formatNumber(calculation.spec?.minLot ?? 0.01)} lots) raises actual risk to{" "}
              {riskDisplayCurrency.symbol}
              {formatNumber(calculation.actualRisk, 0)}, above the{" "}
              {riskDisplayCurrency.symbol}
              {formatNumber(calculation.riskAmount, 0)} you set.
            </p>
          )}

          {calculation.wasMaxLotClamped && (
            <p className="mt-3 rounded-xl bg-secondary px-4 py-3 text-center text-xs text-muted-foreground">
              Position size is capped at {formatNumber(calculation.spec?.maxLot ?? 100, 0)} lots. Actual risk is{" "}
              {riskDisplayCurrency.symbol}
              {formatNumber(calculation.actualRisk, 0)}, below the{" "}
              {riskDisplayCurrency.symbol}
              {formatNumber(calculation.riskAmount, 0)} you set.
            </p>
          )}
        </section>

        {/* Primary inputs — one grouped composition */}
        <section className="animate-slide-up space-y-1 overflow-hidden rounded-2xl bg-secondary">
          <button
            onClick={() => setShowCurrencyGrid(true)}
            className="flex w-full items-center justify-between px-4 py-3.5 transition-colors active:bg-secondary/80"
          >
            <div className="text-left">
              <p className="text-xs text-muted-foreground">Pair</p>
              <p className="text-base font-bold text-foreground">{selectedPair.symbol}</p>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground" />
          </button>
          <div className="mx-4 h-px bg-border/60" />
          <button
            onClick={() => openNumPad("balance")}
            className="flex w-full items-center justify-between px-4 py-3.5 transition-colors active:bg-secondary/80"
          >
            <div className="text-left">
              <p className="text-xs text-muted-foreground">Account balance</p>
              <p className="text-base font-bold text-foreground">
                {accountBalance
                  ? `${currency.symbol}${parseFloat(accountBalance).toLocaleString()}`
                  : "Tap to enter"}
              </p>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground" />
          </button>
        </section>

        <section className="mt-5 animate-slide-up" style={{ animationDelay: "40ms" }}>
          <p className="mb-2 ml-1 text-xs text-muted-foreground">Risk %</p>
          <div className="flex gap-2">
            {riskPresets.map((preset) => (
              <button
                key={preset}
                onClick={() => {
                  setRiskPercent(preset);
                  setShowCustomRisk(false);
                }}
                className={toggleClass(riskPercent === preset && !showCustomRisk)}
              >
                {preset}%
              </button>
            ))}
            <button
              onClick={() => setShowCustomRisk(true)}
              className={toggleClass(showCustomRisk || !riskPresets.includes(riskPercent))}
            >
              {showCustomRisk || !riskPresets.includes(riskPercent) ? `${riskPercent}%` : "Custom"}
            </button>
          </div>
          {showCustomRisk && (
            <div className="mt-3 flex gap-2">
              <input
                type="number"
                value={customRiskInput}
                onChange={(e) => setCustomRiskInput(e.target.value)}
                placeholder="Enter risk %"
                className="h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-brand/30"
                autoFocus
                min="0.1"
                max="100"
                step="0.1"
              />
              <button
                onClick={() => {
                  const value = parseFloat(customRiskInput);
                  if (value > 0 && value <= 100) {
                    setRiskPercent(value);
                    setShowCustomRisk(false);
                    setCustomRiskInput("");
                  }
                }}
                disabled={!customRiskInput || parseFloat(customRiskInput) <= 0}
                className="h-11 rounded-xl bg-foreground px-5 text-sm font-semibold text-background transition-all active:scale-95 disabled:opacity-50"
              >
                Set
              </button>
            </div>
          )}
        </section>

        <section className="mt-5 grid grid-cols-2 gap-4 animate-slide-up" style={{ animationDelay: "60ms" }}>
          <div>
            <p className="mb-2 ml-1 text-xs text-muted-foreground">Direction</p>
            <div className="flex gap-2">
              <button onClick={() => setTradeDirection("buy")} className={toggleClass(tradeDirection === "buy")}>
                Buy
              </button>
              <button onClick={() => setTradeDirection("sell")} className={toggleClass(tradeDirection === "sell")}>
                Sell
              </button>
            </div>
          </div>
          <div>
            <p className="mb-2 ml-1 text-xs text-muted-foreground">SL input</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleCalculationModeChange("pips")}
                className={toggleClass(calculationMode === "pips")}
              >
                Pips
              </button>
              <button
                type="button"
                onClick={() => handleCalculationModeChange("price")}
                className={toggleClass(calculationMode === "price")}
              >
                Price
              </button>
            </div>
          </div>
        </section>

        <section className="mt-5 animate-slide-up" style={{ animationDelay: "80ms" }}>
          {calculationMode === "pips" ? (
            <div className="grid grid-cols-2 gap-3">
              {needsEntryForPipValue && !effectiveEntryPrice && (
                <button
                  type="button"
                  onClick={() => openNumPad("entryPrice")}
                  className="col-span-2 flex flex-col items-start rounded-2xl bg-secondary p-4 transition-all active:scale-[0.98]"
                >
                  <div className="mb-1 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-foreground" />
                    <p className="text-xs text-muted-foreground">
                      Entry / mid (required for pip value)
                    </p>
                  </div>
                  <p className="text-lg font-bold text-foreground">{entryPrice || "—"}</p>
                </button>
              )}
              {showConversionRateField && (
                <button
                  type="button"
                  onClick={() => openNumPad("conversionRate")}
                  className="col-span-2 flex flex-col items-start rounded-2xl bg-secondary p-4 transition-all active:scale-[0.98]"
                >
                  <div className="mb-1 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-foreground" />
                    <p className="text-xs text-muted-foreground">
                      {conversionPair} rate
                      {accountFxSharesCrossField
                        ? ` (cross + ${currency.code} account FX)`
                        : " (required for USD pip value)"}
                    </p>
                  </div>
                  <p className="text-lg font-bold text-foreground">{conversionRate || "—"}</p>
                </button>
              )}
              {showAccountFxField && (
                <button
                  type="button"
                  onClick={() => openNumPad("accountCcyRate")}
                  className="col-span-2 flex flex-col items-start rounded-2xl bg-secondary p-4 transition-all active:scale-[0.98]"
                >
                  <div className="mb-1 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-foreground" />
                    <p className="text-xs text-muted-foreground">
                      {accountCcyPair} rate (convert {currency.code} risk → USD)
                    </p>
                  </div>
                  <p className="text-lg font-bold text-foreground">{accountCcyRate || "—"}</p>
                </button>
              )}
              <button
                onClick={() => setShowStopLossSelector(true)}
                className="flex flex-col items-start rounded-2xl bg-secondary p-4 transition-all active:scale-[0.98]"
              >
                <div className="mb-1 flex items-center gap-2">
                  <TrendingDown className="h-4 w-4 text-destructive" />
                  <p className="text-xs text-muted-foreground">Stop loss</p>
                </div>
                <p className="text-lg font-bold text-foreground">
                  {stopLossPips ? `${stopLossPips} ${stopLossUnit}` : "—"}
                </p>
              </button>
              <button
                onClick={() => openNumPad("takeProfit")}
                className="flex flex-col items-start rounded-2xl bg-secondary p-4 transition-all active:scale-[0.98]"
              >
                <div className="mb-1 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-brand" />
                  <p className="text-xs text-muted-foreground">Take profit</p>
                </div>
                <p className="text-lg font-bold text-foreground">
                  {takeProfitPips ? `${takeProfitPips} ${stopLossUnit}` : "—"}
                </p>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => openNumPad("entryPrice")}
                className="flex flex-col items-start rounded-2xl bg-secondary p-4 transition-all active:scale-[0.98]"
              >
                <div className="mb-1 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-foreground" />
                  <p className="text-xs text-muted-foreground">Entry</p>
                </div>
                <p className="text-lg font-bold text-foreground">{entryPrice || "—"}</p>
              </button>
              <button
                onClick={() => openNumPad("stopLossPrice")}
                className="flex flex-col items-start rounded-2xl bg-secondary p-4 transition-all active:scale-[0.98]"
              >
                <div className="mb-1 flex items-center gap-2">
                  <TrendingDown className="h-4 w-4 text-destructive" />
                  <p className="text-xs text-muted-foreground">Stop loss</p>
                </div>
                <p className="text-lg font-bold text-foreground">{stopLossPrice || "—"}</p>
              </button>
              <button
                onClick={() => openNumPad("takeProfitPrice")}
                className="col-span-2 flex flex-col items-start rounded-2xl bg-secondary p-4 transition-all active:scale-[0.98]"
              >
                <div className="mb-1 flex items-center gap-2">
                  <Target className="h-4 w-4 text-brand" />
                  <p className="text-xs text-muted-foreground">Take profit</p>
                </div>
                <p className="text-lg font-bold text-foreground">{takeProfitPrice || "—"}</p>
              </button>
              {showConversionRateField && (
                <button
                  type="button"
                  onClick={() => openNumPad("conversionRate")}
                  className="col-span-2 flex flex-col items-start rounded-2xl bg-secondary p-4 transition-all active:scale-[0.98]"
                >
                  <div className="mb-1 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-foreground" />
                    <p className="text-xs text-muted-foreground">
                      {conversionPair} rate
                      {accountFxSharesCrossField
                        ? ` (cross + ${currency.code} account FX)`
                        : " (required for USD pip value)"}
                    </p>
                  </div>
                  <p className="text-lg font-bold text-foreground">{conversionRate || "—"}</p>
                </button>
              )}
              {showAccountFxField && (
                <button
                  type="button"
                  onClick={() => openNumPad("accountCcyRate")}
                  className="col-span-2 flex flex-col items-start rounded-2xl bg-secondary p-4 transition-all active:scale-[0.98]"
                >
                  <div className="mb-1 flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-foreground" />
                    <p className="text-xs text-muted-foreground">
                      {accountCcyPair} rate (convert {currency.code} risk → USD)
                    </p>
                  </div>
                  <p className="text-lg font-bold text-foreground">{accountCcyRate || "—"}</p>
                </button>
              )}
            </div>
          )}
        </section>

        <p className="mt-4 px-1 text-xs text-muted-foreground">
          {calculation.spec
            ? [
                calculation.spec.displayName,
                calculation.isValid && calculation.pipValue > 0
                  ? `${calculation.pipValue.toLocaleString("en-US", { maximumFractionDigits: 4 })} / ${stopLossUnit}`
                  : null,
                calculation.stopLossPips > 0
                  ? `SL ${formatNumber(calculation.stopLossPips, 1)} ${stopLossUnit}`
                  : null,
              ].filter(Boolean).join(" · ")
            : calculation.reason ?? "Unsupported instrument"}
          {calculation.warning ? ` · ${calculation.warning}` : ""}
          {hasAutoConversionRate && conversionPair && autoMarketPrices?.[conversionPair]
            ? ` · ${conversionPair} ${autoMarketPrices[conversionPair].toLocaleString("en-US", { maximumFractionDigits: 4 })}`
            : ""}
        </p>
        {autoRatesLoading && (selectedIsCross || needsSeparateAccountFx || needsEntryForPipValue) && (
          <p className="mt-2 px-1 text-xs text-muted-foreground">
            Loading live conversion rates…
          </p>
        )}
        {showConversionRateField && !autoRatesLoading && (
          <p className="mt-2 px-1 text-xs text-amber-600 dark:text-amber-400">
            {autoRatesError
              ? `Could not load ${conversionPair}. Enter it manually to size this cross.`
              : `Enter a ${conversionPair} conversion rate to size this cross in USD.`}
          </p>
        )}
        {showAccountFxField && !autoRatesLoading && (
          <p className="mt-2 px-1 text-xs text-amber-600 dark:text-amber-400">
            Account currency is {currency.code}. Type the {accountCcyPair} rate. Sizing stays blocked until that rate is entered.
          </p>
        )}
      </main>

      {/* NumPad Overlay */}
      {showNumPad && (
        <NumPad
          value={numPadValue}
          onChange={setNumPadValue}
          onDone={handleNumPadDone}
          label={numPadLabel}
          suffix={numPadSuffix}
        />
      )}

      {/* Currency Grid Overlay */}
      {showCurrencyGrid && (
        <CurrencyGrid
          selectedPair={selectedPair}
          onSelect={setSelectedPair}
          onBack={() => setShowCurrencyGrid(false)}
        />
      )}

      {/* Stop Loss Selector Modal */}
      {showStopLossSelector && (
        <div className="fixed inset-0 bg-background z-50 flex flex-col animate-slide-up">
          {/* Header */}
          <header className="pt-12 pb-4 px-6 border-b border-border">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold text-foreground">Select Stop Loss</h1>
                <p className="text-sm text-muted-foreground mt-1">
                  Risk: {riskDisplayCurrency.symbol}{formatNumber((parseFloat(accountBalance) || 0) * riskPercent / 100, 0)} {riskDisplayCurrency.code} ({riskPercent}%)
                </p>
              </div>
              <button
                onClick={() => setShowStopLossSelector(false)}
                className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center transition-all active:scale-95"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </header>

          {/* Stop Loss List */}
          <div className="flex-1 overflow-hidden">
            <StopLossSelector
              symbol={selectedPair.symbol}
              unitLabel={stopLossUnit}
              selectedStopLoss={parseFloat(stopLossPips) || null}
              onSelect={(sl) => {
                setStopLossPips(sl.toString());
                syncPriceFieldsFromPips(sl.toString(), takeProfitPips, entryPrice);
                setShowStopLossSelector(false);
              }}
              accountBalance={parseFloat(accountBalance) || 0}
              riskPercent={riskPercent}
              entryPrice={effectiveEntryPrice}
              marketPrices={userMarketPrices}
              accountCurrency={currency.code}
            />
          </div>
        </div>
      )}
    </div>
  );
};
