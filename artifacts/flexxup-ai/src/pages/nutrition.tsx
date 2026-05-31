import { useState, useRef, useCallback, useMemo } from "react";
import { useGetUserProfile } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus, Trash2, Loader2, UtensilsCrossed,
  ChevronDown, ChevronUp, BarChart2, Utensils,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell,
} from "recharts";

const TODAY = new Date().toISOString().slice(0, 10);

type MealType = "breakfast" | "lunch" | "snacks" | "dinner";
type Tab = "today" | "weekly";

interface FoodEntry {
  id: number;
  mealType: MealType;
  foodName: string;
  quantity: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

interface WeekDay {
  date: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

const MEALS: { key: MealType; label: string; icon: string; color: string }[] = [
  { key: "breakfast", label: "Breakfast", icon: "🌅", color: "from-orange-500/10" },
  { key: "lunch",     label: "Lunch",     icon: "☀️",  color: "from-yellow-500/10" },
  { key: "snacks",    label: "Snacks",    icon: "🍎",  color: "from-green-500/10"  },
  { key: "dinner",    label: "Dinner",    icon: "🌙",  color: "from-blue-500/10"   },
];

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function shortDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return DAY_LABELS[d.getDay()];
}

function MacroBadge({ label, value, unit, color }: {
  label: string; value: number; unit: string; color: string;
}) {
  return (
    <div className="flex flex-col items-center px-2.5 py-1.5 rounded-lg bg-white/5">
      <span className={`text-[11px] font-black ${color}`}>
        {value % 1 === 0 ? value : value.toFixed(1)}{unit}
      </span>
      <span className="text-[9px] text-muted-foreground uppercase tracking-wide">{label}</span>
    </div>
  );
}

function DashboardBar({ label, current, target, color }: {
  label: string; current: number; target: number; color: string;
}) {
  const pct = Math.min(100, target > 0 ? (current / target) * 100 : 0);
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between items-baseline">
        <span className="text-xs font-bold text-white">{label}</span>
        <span className="text-[11px] text-muted-foreground">
          {current % 1 === 0 ? current : current.toFixed(1)} / {target}
          {label === "Calories" ? " kcal" : "g"}
        </span>
      </div>
      <div className="h-2 bg-white/8 rounded-full overflow-hidden">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className={`h-full rounded-full ${color}`}
        />
      </div>
    </div>
  );
}

const CHART_COLORS = {
  calories: "#00d4ff",
  proteinG: "#60a5fa",
  carbsG:   "#facc15",
  fatG:     "#f472b6",
};

type ChartMetric = "calories" | "proteinG" | "carbsG" | "fatG";

const METRIC_OPTIONS: { key: ChartMetric; label: string; unit: string; color: string }[] = [
  { key: "calories", label: "Calories", unit: "kcal", color: CHART_COLORS.calories },
  { key: "proteinG", label: "Protein",  unit: "g",    color: CHART_COLORS.proteinG },
  { key: "carbsG",   label: "Carbs",    unit: "g",    color: CHART_COLORS.carbsG   },
  { key: "fatG",     label: "Fat",      unit: "g",    color: CHART_COLORS.fatG     },
];

function WeeklyChart({ targets }: { targets: { calories: number; proteinG: number; carbsG: number; fatG: number } }) {
  const [metric, setMetric] = useState<ChartMetric>("calories");
  const [weekData, setWeekData] = useState<WeekDay[]>([]);
  const [loading, setLoading] = useState(false);
  const loaded = useRef(false);

  const metaInfo = METRIC_OPTIONS.find((m) => m.key === metric)!;

  useMemo(() => {
    if (loaded.current) return;
    loaded.current = true;
    setLoading(true);
    fetch("/api/nutrition/weekly")
      .then((r) => r.json())
      .then((data: WeekDay[]) => setWeekData(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const chartData = weekData.map((d) => ({
    day: shortDate(d.date),
    value: d[metric],
    isToday: d.date === TODAY,
  }));

  const target = metric === "calories" ? targets.calories
    : metric === "proteinG" ? targets.proteinG
    : metric === "carbsG"   ? targets.carbsG
    : targets.fatG;

  const totalWeek = weekData.reduce((s, d) => s + d[metric], 0);
  const avgDay = weekData.length ? Math.round(totalWeek / 7) : 0;

  return (
    <div className="space-y-4">
      {/* Metric selector */}
      <div className="flex gap-1.5 flex-wrap">
        {METRIC_OPTIONS.map((m) => (
          <button
            key={m.key}
            onClick={() => setMetric(m.key)}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-wider transition-all ${
              metric === m.key
                ? "text-black font-black"
                : "bg-white/6 text-muted-foreground hover:text-white"
            }`}
            style={metric === m.key ? { background: m.color } : undefined}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-white/4 rounded-xl p-3 text-center">
          <p className="text-xs text-muted-foreground font-bold uppercase tracking-wide mb-0.5">7-Day Avg</p>
          <p className="text-lg font-black font-mono" style={{ color: metaInfo.color }}>
            {avgDay}<span className="text-xs text-muted-foreground ml-1">{metaInfo.unit}</span>
          </p>
        </div>
        <div className="bg-white/4 rounded-xl p-3 text-center">
          <p className="text-xs text-muted-foreground font-bold uppercase tracking-wide mb-0.5">Daily Target</p>
          <p className="text-lg font-black font-mono text-white">
            {target}<span className="text-xs text-muted-foreground ml-1">{metaInfo.unit}</span>
          </p>
        </div>
      </div>

      {/* Bar chart */}
      {loading ? (
        <div className="h-40 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} barCategoryGap="30%" margin={{ top: 4, right: 0, left: -24, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
              <XAxis
                dataKey="day"
                tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10, fontWeight: 700 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 9 }}
                axisLine={false}
                tickLine={false}
                width={40}
              />
              <Tooltip
                contentStyle={{
                  background: "#111",
                  border: "1px solid rgba(255,255,255,0.1)",
                  borderRadius: 10,
                  padding: "6px 12px",
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 700,
                }}
                formatter={(val: number) => [`${val} ${metaInfo.unit}`, metaInfo.label]}
                cursor={{ fill: "rgba(255,255,255,0.04)" }}
              />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {chartData.map((entry, i) => (
                  <Cell
                    key={i}
                    fill={entry.isToday ? metaInfo.color : `${metaInfo.color}55`}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <p className="text-[10px] text-muted-foreground text-center">
        Today's bar is highlighted. Log food to see it grow.
      </p>
    </div>
  );
}

export default function NutritionPage() {
  const { data: profile } = useGetUserProfile();
  const { toast } = useToast();

  const [tab, setTab] = useState<Tab>("today");
  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [inputs, setInputs] = useState<Record<MealType, string>>({
    breakfast: "", lunch: "", snacks: "", dinner: "",
  });
  const [loading, setLoading] = useState<Record<MealType, boolean>>({
    breakfast: false, lunch: false, snacks: false, dinner: false,
  });
  const [collapsed, setCollapsed] = useState<Record<MealType, boolean>>({
    breakfast: false, lunch: false, snacks: false, dinner: false,
  });
  const nextId = useRef(1);

  const targets = useMemo(() => {
    if (!profile) return { calories: 2000, proteinG: 120, carbsG: 200, fatG: 65 };
    const { weightKg, heightCm, age, goal, metabolism, activityLevel } = profile;
    const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age - 78;
    const mult = activityLevel === "high" ? 1.725 : activityLevel === "medium" ? 1.55 : 1.375;
    let cal = Math.round(bmr * mult);
    if (goal === "fat_loss") cal -= 500;
    if (goal === "muscle_gain") cal += 300;
    if (metabolism === "fast") cal += 150;
    if (metabolism === "slow") cal -= 100;
    cal = Math.max(1200, cal);
    const p = Math.round(weightKg * 1.8);
    const f = Math.round((cal * 0.25) / 9);
    const c = Math.max(0, Math.round((cal - p * 4 - f * 9) / 4));
    return { calories: cal, proteinG: p, carbsG: c, fatG: f };
  }, [profile]);

  const totals = useMemo(() => ({
    calories: entries.reduce((s, e) => s + e.calories, 0),
    proteinG: entries.reduce((s, e) => s + e.proteinG, 0),
    carbsG:   entries.reduce((s, e) => s + e.carbsG, 0),
    fatG:     entries.reduce((s, e) => s + e.fatG, 0),
  }), [entries]);

  const addFood = useCallback(async (meal: MealType) => {
    const text = inputs[meal].trim();
    if (!text) return;
    setLoading((l) => ({ ...l, [meal]: true }));
    try {
      const res = await fetch("/api/nutrition/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) throw new Error("Analysis failed");
      const data = await res.json() as {
        foodName: string; quantity: string; calories: number;
        proteinG: number; carbsG: number; fatG: number;
      };
      const entry: FoodEntry = { id: nextId.current++, mealType: meal, ...data };
      try {
        await fetch("/api/nutrition/entries", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date: TODAY, mealType: meal, ...data }),
        });
      } catch { /* non-critical */ }
      setEntries((prev) => [...prev, entry]);
      setInputs((inp) => ({ ...inp, [meal]: "" }));
    } catch {
      toast({ title: "Could not analyze food", description: "Try being more specific.", variant: "destructive" });
    } finally {
      setLoading((l) => ({ ...l, [meal]: false }));
    }
  }, [inputs, toast]);

  const removeEntry = useCallback((id: number) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
  }, []);

  const mealEntries = (meal: MealType) => entries.filter((e) => e.mealType === meal);

  const mealTotals = (meal: MealType) => {
    const items = mealEntries(meal);
    return {
      calories: items.reduce((s, e) => s + e.calories, 0),
      proteinG: items.reduce((s, e) => s + e.proteinG, 0),
      carbsG:   items.reduce((s, e) => s + e.carbsG, 0),
      fatG:     items.reduce((s, e) => s + e.fatG, 0),
    };
  };

  return (
    <Layout>
      <div className="p-4 pt-8 space-y-5 pb-8">
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-semibold mb-1">Today's</p>
          <h1 className="text-3xl font-black tracking-tight text-white">Nutrition</h1>
        </motion.div>

        {/* Tab switcher */}
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 }}>
          <div className="flex bg-white/5 rounded-xl p-1 gap-1">
            <button
              onClick={() => setTab("today")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${
                tab === "today" ? "bg-primary text-black" : "text-muted-foreground hover:text-white"
              }`}
            >
              <Utensils className="w-3.5 h-3.5" />
              Today
            </button>
            <button
              onClick={() => setTab("weekly")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${
                tab === "weekly" ? "bg-primary text-black" : "text-muted-foreground hover:text-white"
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" />
              Weekly
            </button>
          </div>
        </motion.div>

        <AnimatePresence mode="wait">
          {tab === "today" ? (
            <motion.div
              key="today"
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.2 }}
              className="space-y-5"
            >
              {/* Dashboard */}
              <Card className="bg-card border-border overflow-hidden relative">
                <div className="absolute inset-0 bg-gradient-to-br from-primary/8 to-transparent pointer-events-none" />
                <CardContent className="p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Daily Dashboard</p>
                    <span className="text-[10px] font-black text-primary bg-primary/15 rounded-full px-2 py-0.5">
                      {targets.calories - totals.calories > 0
                        ? `${targets.calories - totals.calories} kcal left`
                        : "Goal hit! 🎯"}
                    </span>
                  </div>
                  <DashboardBar label="Calories" current={totals.calories}              target={targets.calories} color="bg-primary" />
                  <DashboardBar label="Protein"  current={Math.round(totals.proteinG)} target={targets.proteinG} color="bg-blue-500" />
                  <DashboardBar label="Carbs"    current={Math.round(totals.carbsG)}   target={targets.carbsG}   color="bg-yellow-500" />
                  <DashboardBar label="Fat"      current={Math.round(totals.fatG)}     target={targets.fatG}     color="bg-pink-500" />
                </CardContent>
              </Card>

              {/* Meal Sections */}
              {MEALS.map((meal) => {
                const items = mealEntries(meal.key);
                const mt = mealTotals(meal.key);
                const isCollapsed = collapsed[meal.key];
                return (
                  <Card key={meal.key} className="bg-card border-border overflow-hidden relative">
                    <div className={`absolute inset-0 bg-gradient-to-br ${meal.color} to-transparent pointer-events-none`} />
                    <CardContent className="p-4">
                      <button
                        className="w-full flex items-center justify-between mb-3"
                        onClick={() => setCollapsed((c) => ({ ...c, [meal.key]: !c[meal.key] }))}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-xl">{meal.icon}</span>
                          <div className="text-left">
                            <p className="text-sm font-black text-white">{meal.label}</p>
                            {items.length > 0 && (
                              <p className="text-[10px] text-muted-foreground">
                                {mt.calories} kcal · P:{mt.proteinG.toFixed(1)}g C:{mt.carbsG.toFixed(1)}g F:{mt.fatG.toFixed(1)}g
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {items.length > 0 && (
                            <span className="text-[10px] font-bold bg-white/8 rounded-full px-2 py-0.5 text-white">
                              {items.length} item{items.length > 1 ? "s" : ""}
                            </span>
                          )}
                          {isCollapsed
                            ? <ChevronDown className="w-4 h-4 text-muted-foreground" />
                            : <ChevronUp   className="w-4 h-4 text-muted-foreground" />}
                        </div>
                      </button>

                      <AnimatePresence>
                        {!isCollapsed && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden"
                          >
                            <div className="flex gap-2 mb-3">
                              <input
                                type="text"
                                className="flex-1 h-10 bg-white/6 border border-white/10 rounded-xl px-3 text-sm text-white placeholder:text-muted-foreground focus:outline-none focus:border-primary/60 focus:bg-white/8 transition-colors"
                                placeholder={`e.g. "2 idly" or "200g chicken"`}
                                value={inputs[meal.key]}
                                onChange={(e) => setInputs((inp) => ({ ...inp, [meal.key]: e.target.value }))}
                                onKeyDown={(e) => { if (e.key === "Enter") addFood(meal.key); }}
                                disabled={loading[meal.key]}
                              />
                              <Button
                                size="sm"
                                className="h-10 px-4 bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
                                onClick={() => addFood(meal.key)}
                                disabled={loading[meal.key] || !inputs[meal.key].trim()}
                              >
                                {loading[meal.key]
                                  ? <Loader2 className="w-4 h-4 animate-spin" />
                                  : <Plus    className="w-4 h-4" />}
                              </Button>
                            </div>

                            <AnimatePresence>
                              {items.length === 0 ? (
                                <div className="flex flex-col items-center gap-1 py-4 text-center">
                                  <UtensilsCrossed className="w-6 h-6 text-white/15" />
                                  <p className="text-[11px] text-muted-foreground">No food added yet</p>
                                </div>
                              ) : (
                                <div className="space-y-2">
                                  {items.map((entry) => (
                                    <motion.div
                                      key={entry.id}
                                      initial={{ opacity: 0, x: -10 }}
                                      animate={{ opacity: 1, x: 0 }}
                                      exit={{ opacity: 0, x: 10, height: 0 }}
                                      className="bg-white/4 rounded-xl p-3 flex items-start justify-between gap-2"
                                    >
                                      <div className="flex-1 min-w-0">
                                        <p className="text-sm font-semibold text-white truncate">{entry.foodName}</p>
                                        <p className="text-[11px] text-muted-foreground">{entry.quantity}</p>
                                        <div className="flex gap-1.5 mt-1.5 flex-wrap">
                                          <MacroBadge label="kcal" value={entry.calories} unit=""  color="text-primary" />
                                          <MacroBadge label="P"    value={entry.proteinG} unit="g" color="text-blue-400" />
                                          <MacroBadge label="C"    value={entry.carbsG}   unit="g" color="text-yellow-400" />
                                          <MacroBadge label="F"    value={entry.fatG}     unit="g" color="text-pink-400" />
                                        </div>
                                      </div>
                                      <button
                                        onClick={() => removeEntry(entry.id)}
                                        className="w-7 h-7 rounded-lg bg-white/6 flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors flex-shrink-0 mt-0.5"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </motion.div>
                                  ))}
                                  <div className="bg-white/4 rounded-xl px-3 py-2 flex items-center justify-between">
                                    <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Meal Total</span>
                                    <div className="flex gap-1.5">
                                      <MacroBadge label="kcal" value={mt.calories}                         unit=""  color="text-primary" />
                                      <MacroBadge label="P"    value={Number(mt.proteinG.toFixed(1))} unit="g" color="text-blue-400" />
                                      <MacroBadge label="C"    value={Number(mt.carbsG.toFixed(1))}   unit="g" color="text-yellow-400" />
                                      <MacroBadge label="F"    value={Number(mt.fatG.toFixed(1))}     unit="g" color="text-pink-400" />
                                    </div>
                                  </div>
                                </div>
                              )}
                            </AnimatePresence>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </CardContent>
                  </Card>
                );
              })}
            </motion.div>
          ) : (
            <motion.div
              key="weekly"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.2 }}
              className="space-y-4"
            >
              <Card className="bg-card border-border overflow-hidden relative">
                <div className="absolute inset-0 bg-gradient-to-br from-primary/6 to-transparent pointer-events-none" />
                <CardContent className="p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">7-Day Overview</p>
                  <WeeklyChart targets={targets} />
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Layout>
  );
}
