import { useState, useMemo } from "react";
import {
  useGetProgressSummary, useListWorkouts, useListBodyMetrics, useCreateBodyMetric,
} from "@workspace/api-client-react";
import { getListBodyMetricsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { motion, AnimatePresence } from "framer-motion";
import {
  Trophy, Flame, Target, Zap, Lock, Plus, Ruler, CheckCircle, Clock,
  Timer, Dumbbell, Layers, PersonStanding, Star,
} from "lucide-react";
import {
  BarChart, Bar, AreaChart, Area,
  XAxis, YAxis, Tooltip, ResponsiveContainer,
} from "recharts";
import { ALL_ACHIEVEMENTS, getUnlockedIds, RARITY_COLORS, RARITY_BG } from "@/lib/achievements";

// ─── Constants ────────────────────────────────────────────────────────────────

const XP_PER_LEVEL = 500;

const EX_META: Record<string, { label: string; icon: string; color: string }> = {
  squat:           { label: "Squats",           icon: "🦵", color: "#00d4ff" },
  pushup:          { label: "Push-ups",          icon: "💪", color: "#22c55e" },
  plank:           { label: "Plank",             icon: "⏱",  color: "#f59e0b" },
  lunge:           { label: "Lunges",            icon: "🚶", color: "#a78bfa" },
  bicep_curl:      { label: "Bicep Curls",       icon: "💪", color: "#f472b6" },
  shoulder_press:  { label: "Shoulder Press",    icon: "🙌", color: "#fb923c" },
  high_knees:      { label: "High Knees",        icon: "🏃", color: "#34d399" },
  jumping_jack:    { label: "Jumping Jacks",     icon: "⭐", color: "#60a5fa" },
  mountain_climber:{ label: "Mountain Climbers", icon: "🧗", color: "#e879f9" },
  glute_bridge:    { label: "Glute Bridge",      icon: "🍑", color: "#fbbf24" },
};

const GOAL_LABELS: Record<string, string> = {
  fat_loss: "Shred", muscle_gain: "Bulk", general: "Conditioning",
};
const TYPE_LABELS: Record<string, string> = {
  full_body: "Full Body", lower_body: "Lower Body", upper_body: "Upper Body",
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-zinc-900 border border-white/10 rounded-lg px-3 py-2 text-xs">
      <p className="text-muted-foreground font-bold mb-0.5">{label}</p>
      <p className="text-primary font-mono font-black">{payload[0].value} reps</p>
    </div>
  );
}

function ExBar({ label, icon, value, max, color }: { label: string; icon: string; value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm w-5 shrink-0">{icon}</span>
      <div className="flex-1 min-w-0">
        <div className="flex justify-between mb-1">
          <span className="text-xs text-white font-semibold truncate">{label}</span>
          <span className="text-xs font-mono font-bold text-muted-foreground ml-2 shrink-0">{value.toLocaleString()}</span>
        </div>
        <div className="h-1.5 bg-white/8 rounded-full overflow-hidden">
          <motion.div
            initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.5 }}
            className="h-full rounded-full" style={{ background: color }}
          />
        </div>
      </div>
    </div>
  );
}

function formatDuration(secs?: number | null) {
  if (!secs) return null;
  const m = Math.floor(secs / 60), s = secs % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

// ─── Main component ───────────────────────────────────────────────────────────

type Tab = "stats" | "history" | "trophies" | "body";

export default function ProgressPage() {
  const queryClient = useQueryClient();
  const { data: summary, isLoading: summaryLoading } = useGetProgressSummary();
  const { data: workouts, isLoading: workoutsLoading } = useListWorkouts();
  const { data: bodyMetrics, isLoading: metricsLoading } = useListBodyMetrics();
  const createMetric = useCreateBodyMetric();

  const [activeTab, setActiveTab] = useState<Tab>("stats");
  const [showForm, setShowForm] = useState(false);
  const [waist, setWaist] = useState("");
  const [chest, setChest] = useState("");
  const [arms, setArms] = useState("");

  const unlockedIds = useMemo(() => getUnlockedIds(), []);
  const unlockedCount = [...unlockedIds].filter(id => ALL_ACHIEVEMENTS.some(a => a.id === id)).length;

  // ── XP / Level ──────────────────────────────────────────────────────────────
  const xpData = useMemo(() => {
    try {
      const raw = localStorage.getItem("flexxup_xp_v2");
      const xp = raw ? parseInt(raw, 10) : 0;
      const level = Math.floor(xp / XP_PER_LEVEL) + 1;
      const xpInLevel = xp % XP_PER_LEVEL;
      const pct = Math.round((xpInLevel / XP_PER_LEVEL) * 100);
      return { xp, level, xpInLevel, pct };
    } catch { return { xp: 0, level: 1, xpInLevel: 0, pct: 0 }; }
  }, []);

  // ── Weekly chart data ────────────────────────────────────────────────────────
  const weeklyData = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      return { day: d.toLocaleDateString("en-US", { weekday: "short" }), date: d.toDateString(), reps: 0 };
    });
    workouts?.forEach((w) => {
      const slot = days.find((d) => d.date === new Date(w.createdAt).toDateString());
      if (slot) slot.reps += w.totalReps;
    });
    return days;
  }, [workouts]);

  // ── Session progression ──────────────────────────────────────────────────────
  const sessionData = useMemo(() => (workouts ?? [])
    .filter(w => w.completed).slice(0, 10).reverse()
    .map((w, i) => ({ session: `S${i + 1}`, reps: w.totalReps })),
  [workouts]);

  // ── Exercise breakdown (all types) ───────────────────────────────────────────
  const exBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    workouts?.forEach((w) => {
      (w.exercises as any[] ?? []).forEach((ex: any) => {
        const t = ex.type ?? "squat";
        counts[t] = (counts[t] ?? 0) + (ex.completedReps ?? 0);
      });
    });
    return counts;
  }, [workouts]);

  const exMax = Math.max(...Object.values(exBreakdown), 1);

  // ── Personal records ──────────────────────────────────────────────────────────
  const personalRecords = useMemo(() => {
    const perEx: Record<string, number> = {};
    workouts?.forEach((w) => {
      (w.exercises as any[] ?? []).forEach((ex: any) => {
        const key = ex.type ?? "squat";
        if ((ex.completedReps ?? 0) > (perEx[key] ?? 0)) perEx[key] = ex.completedReps ?? 0;
      });
    });
    return perEx;
  }, [workouts]);

  // ── Body helpers ──────────────────────────────────────────────────────────────
  const latestMetric = bodyMetrics?.[0];
  const prevMetric = bodyMetrics?.[1];
  const diff = (curr?: number | null, prev?: number | null) => {
    if (!curr || !prev) return null;
    const d = curr - prev;
    return { val: Math.abs(d).toFixed(1), dir: d > 0 ? "up" : "down" };
  };

  const handleLogMeasurements = () => {
    createMetric.mutate(
      { data: { waistCm: waist ? parseFloat(waist) : null, chestCm: chest ? parseFloat(chest) : null, armsCm: arms ? parseFloat(arms) : null } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListBodyMetricsQueryKey() });
          setWaist(""); setChest(""); setArms(""); setShowForm(false);
        },
      }
    );
  };

  const isLoading = summaryLoading || workoutsLoading || metricsLoading;
  if (isLoading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-screen">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </Layout>
    );
  }

  const TABS: { id: Tab; label: string }[] = [
    { id: "stats",    label: "Stats" },
    { id: "history",  label: "History" },
    { id: "trophies", label: `🏅 ${unlockedCount}` },
    { id: "body",     label: "Body" },
  ];

  return (
    <Layout>
      <div className="flex flex-col h-full">

        {/* ── Header ──────────────────────────────────────────────────────── */}
        <div className="px-4 pt-8 pb-3">
          <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }}>
            <p className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-bold mb-1">Overview</p>
            <h1 className="text-2xl font-black text-white tracking-tight">Progress</h1>
          </motion.div>

          {/* XP Level hero */}
          <motion.div
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
            className="mt-4 bg-gradient-to-r from-primary/15 to-primary/5 border border-primary/25 rounded-2xl p-4 flex items-center gap-4"
          >
            <div className="w-14 h-14 rounded-2xl bg-primary/20 border border-primary/40 flex items-center justify-center shrink-0">
              <Star className="w-7 h-7 text-primary" fill="currentColor" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline gap-2 mb-1">
                <span className="text-3xl font-black font-mono text-white">Lv.{xpData.level}</span>
                <span className="text-xs text-muted-foreground font-bold uppercase tracking-wider">
                  {xpData.xp.toLocaleString()} XP total
                </span>
              </div>
              <div className="h-2 bg-black/40 rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }} animate={{ width: `${xpData.pct}%` }}
                  transition={{ duration: 0.8, ease: "easeOut" }}
                  className="h-full rounded-full bg-primary"
                />
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                {xpData.xpInLevel} / {XP_PER_LEVEL} XP to Level {xpData.level + 1}
              </p>
            </div>
          </motion.div>

          {/* Tab switcher */}
          <div className="flex gap-1 mt-4 bg-white/5 rounded-xl p-1">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${
                  activeTab === id ? "bg-primary text-black shadow" : "text-muted-foreground hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* ── Tab content ─────────────────────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-4">

          {/* ══ STATS ══════════════════════════════════════════════════════ */}
          {activeTab === "stats" && (
            <>
              {/* Stat grid */}
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                className="grid grid-cols-2 gap-3"
              >
                {[
                  { icon: <Trophy className="w-4 h-4 text-primary" />, label: "Workouts",   val: summary?.totalWorkouts ?? 0 },
                  { icon: <Flame  className="w-4 h-4 text-accent"  />, label: "Total Reps", val: summary?.totalReps ?? 0 },
                  { icon: <Zap    className="w-4 h-4 text-yellow-400" />, label: "This Week", val: summary?.weeklyReps ?? 0 },
                  { icon: <Target className="w-4 h-4 text-pink-400"  />, label: "Streak",    val: `${summary?.currentStreak ?? 0}d` },
                ].map(({ icon, label, val }) => (
                  <Card key={label} className="bg-card border-border">
                    <CardContent className="p-3">
                      <div className="flex items-center justify-between mb-1">
                        {icon}
                        <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">{label}</span>
                      </div>
                      <p className="text-2xl font-black font-mono text-white">{typeof val === "number" ? val.toLocaleString() : val}</p>
                    </CardContent>
                  </Card>
                ))}
              </motion.div>

              {/* Weekly activity */}
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
                <Card className="bg-card border-border">
                  <CardContent className="p-4">
                    <p className="text-xs text-muted-foreground uppercase tracking-[0.15em] font-bold mb-4">Weekly Activity</p>
                    <ResponsiveContainer width="100%" height={120}>
                      <BarChart data={weeklyData} barCategoryGap="35%" margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                        <XAxis dataKey="day" tick={{ fill: "#64748b", fontSize: 10, fontWeight: 700 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: "#64748b", fontSize: 9 }} axisLine={false} tickLine={false} />
                        <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
                        <Bar dataKey="reps" fill="#00d4ff" radius={[4, 4, 0, 0]} opacity={0.85} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </motion.div>

              {/* Session progression */}
              {sessionData.length >= 2 && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
                  <Card className="bg-card border-border">
                    <CardContent className="p-4">
                      <p className="text-xs text-muted-foreground uppercase tracking-[0.15em] font-bold mb-4">Session Progression</p>
                      <ResponsiveContainer width="100%" height={100}>
                        <AreaChart data={sessionData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                          <defs>
                            <linearGradient id="repGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#00d4ff" stopOpacity={0.3} />
                              <stop offset="95%" stopColor="#00d4ff" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="session" tick={{ fill: "#64748b", fontSize: 10, fontWeight: 700 }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fill: "#64748b", fontSize: 9 }} axisLine={false} tickLine={false} />
                          <Tooltip content={<ChartTooltip />} cursor={{ stroke: "#00d4ff33" }} />
                          <Area type="monotone" dataKey="reps" stroke="#00d4ff" strokeWidth={2} fill="url(#repGrad)" dot={{ fill: "#00d4ff", strokeWidth: 0, r: 3 }} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>
                </motion.div>
              )}

              {/* Exercise breakdown */}
              {Object.values(exBreakdown).some(v => v > 0) && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
                  <Card className="bg-card border-border">
                    <CardContent className="p-4 space-y-3">
                      <p className="text-xs text-muted-foreground uppercase tracking-[0.15em] font-bold">Exercise Breakdown</p>
                      {Object.entries(exBreakdown)
                        .filter(([, v]) => v > 0)
                        .sort(([, a], [, b]) => b - a)
                        .map(([type, count]) => {
                          const meta = EX_META[type] ?? { label: type, icon: "🏋️", color: "#94a3b8" };
                          return <ExBar key={type} label={meta.label} icon={meta.icon} value={count} max={exMax} color={meta.color} />;
                        })}
                    </CardContent>
                  </Card>
                </motion.div>
              )}

              {/* Personal records */}
              {Object.keys(personalRecords).length > 0 && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}>
                  <p className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-bold mb-3">Personal Records</p>
                  <div className="grid grid-cols-3 gap-2">
                    {Object.entries(personalRecords)
                      .sort(([, a], [, b]) => b - a)
                      .slice(0, 6)
                      .map(([type, reps]) => {
                        const meta = EX_META[type] ?? { label: type, icon: "🏋️", color: "#94a3b8" };
                        return (
                          <div key={type} className="bg-card border border-border rounded-xl p-3 text-center">
                            <p className="text-xl mb-1">{meta.icon}</p>
                            <p className="font-mono font-black text-lg" style={{ color: meta.color }}>{reps}</p>
                            <p className="text-[9px] text-muted-foreground font-bold uppercase tracking-wider leading-tight mt-0.5">{meta.label}</p>
                            <p className="text-[9px] text-muted-foreground">best reps</p>
                          </div>
                        );
                      })}
                  </div>
                </motion.div>
              )}

              {!workouts?.length && (
                <Card className="bg-card border-border border-dashed">
                  <CardContent className="p-10 text-center">
                    <Zap className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                    <p className="text-sm font-semibold text-white mb-1">No data yet</p>
                    <p className="text-xs text-muted-foreground">Complete a workout to see your charts.</p>
                  </CardContent>
                </Card>
              )}
            </>
          )}

          {/* ══ HISTORY ════════════════════════════════════════════════════ */}
          {activeTab === "history" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3">
              {(!workouts || workouts.length === 0) && (
                <Card className="bg-card border-border border-dashed mt-4">
                  <CardContent className="p-10 text-center">
                    <Dumbbell className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                    <p className="text-sm font-semibold text-white mb-1">No sessions logged</p>
                    <p className="text-xs text-muted-foreground">Complete your first workout to see history.</p>
                  </CardContent>
                </Card>
              )}

              {workouts?.map((w, i) => {
                const dur = formatDuration(w.durationSeconds);
                const exList = (w.exercises ?? []) as Array<{
                  name: string; type?: string; completedReps: number; sets: number; repsPerSet: number;
                }>;
                const typeLabel = TYPE_LABELS[w.workoutType] ?? GOAL_LABELS[w.goal] ?? w.goal;
                const typeIcon = w.workoutType === "full_body" ? <Layers className="w-3.5 h-3.5 text-primary" />
                               : w.workoutType === "lower_body" ? <PersonStanding className="w-3.5 h-3.5 text-orange-400" />
                               : w.workoutType === "upper_body" ? <Dumbbell className="w-3.5 h-3.5 text-accent" />
                               : null;

                return (
                  <motion.div
                    key={w.id}
                    initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.03 * i }}
                  >
                    <Card className="bg-card border-border">
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                              w.completed ? "bg-accent/10 border border-accent/20" : "bg-muted border border-border"
                            }`}>
                              {w.completed
                                ? <CheckCircle className="w-4 h-4 text-accent" />
                                : <Clock className="w-4 h-4 text-muted-foreground" />}
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <p className="font-bold text-white text-sm">{typeLabel}</p>
                                {typeIcon}
                              </div>
                              <div className="flex items-center gap-2 mt-0.5">
                                <p className="text-xs text-muted-foreground">
                                  {new Date(w.createdAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                                </p>
                                {dur && (
                                  <div className="flex items-center gap-1">
                                    <Timer className="w-3 h-3 text-muted-foreground" />
                                    <span className="text-xs text-muted-foreground">{dur}</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="font-mono font-black text-xl text-white">{w.totalReps}</p>
                            <p className="text-[10px] text-muted-foreground">reps</p>
                          </div>
                        </div>

                        {exList.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-border flex gap-3 flex-wrap">
                            {exList.map((ex) => {
                              const meta = EX_META[ex.type ?? "squat"] ?? { icon: "🏋️" };
                              return (
                                <div key={ex.name} className="flex-1 min-w-[60px]">
                                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                                    <span>{meta.icon}</span>{ex.name}
                                  </p>
                                  <p className="text-xs font-mono font-bold text-white">
                                    <span className="text-primary">{ex.completedReps}</span>
                                    <span className="text-muted-foreground">/{ex.sets * ex.repsPerSet}{ex.type === "plank" ? "s" : ""}</span>
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </motion.div>
          )}

          {/* ══ TROPHIES ═══════════════════════════════════════════════════ */}
          {activeTab === "trophies" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3">
              {/* Progress bar */}
              <div className="flex items-center gap-3">
                <p className="text-xs text-muted-foreground font-bold shrink-0">
                  {unlockedCount}/{ALL_ACHIEVEMENTS.length} unlocked
                </p>
                <div className="flex-1 h-2 bg-white/8 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all"
                    style={{ width: `${Math.round((unlockedCount / ALL_ACHIEVEMENTS.length) * 100)}%` }}
                  />
                </div>
              </div>

              {ALL_ACHIEVEMENTS.map((ach, i) => {
                const earned = unlockedIds.has(ach.id);
                return (
                  <motion.div
                    key={ach.id}
                    initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.03 * i }}
                  >
                    <Card className={`border ${earned ? RARITY_BG[ach.rarity] : "bg-card border-border"} transition-all`}>
                      <CardContent className="p-3 flex items-center gap-3">
                        <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 ${
                          earned ? "bg-white/5" : "bg-black/40 grayscale opacity-40"
                        }`}>
                          {earned ? ach.icon : <Lock className="w-4 h-4 text-muted-foreground" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className={`font-bold text-sm ${earned ? "text-white" : "text-muted-foreground"}`}>{ach.title}</p>
                            <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-full"
                              style={{
                                color: earned ? RARITY_COLORS[ach.rarity] : "#475569",
                                background: earned ? `${RARITY_COLORS[ach.rarity]}18` : "transparent",
                              }}
                            >{ach.rarity}</span>
                          </div>
                          <p className={`text-xs ${earned ? "text-muted-foreground" : "text-slate-700"}`}>{ach.desc}</p>
                        </div>
                        {ach.xp > 0 && (
                          <div className="text-right shrink-0">
                            <p className={`text-xs font-black font-mono ${earned ? "text-primary" : "text-slate-700"}`}>+{ach.xp}</p>
                            <p className="text-[9px] text-muted-foreground">XP</p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </motion.div>
          )}

          {/* ══ BODY ═══════════════════════════════════════════════════════ */}
          {activeTab === "body" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">

              {/* Weight history from profile */}
              {summary?.weightHistory && summary.weightHistory.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-bold mb-3">Weight History</p>
                  <Card className="bg-card border-border">
                    <CardContent className="p-4 space-y-2">
                      {summary.weightHistory.slice(0, 5).map((entry: any, i: number) => (
                        <div key={i} className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">{new Date(entry.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                          <span className="font-mono font-bold text-sm text-white">{entry.weightKg} kg</span>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* Measurements */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-bold">Measurements</p>
                  <Button size="sm" variant="outline" className="h-7 text-xs px-3" onClick={() => setShowForm(v => !v)}>
                    <Plus className="w-3 h-3 mr-1" /> Log
                  </Button>
                </div>

                <AnimatePresence>
                  {showForm && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mb-3 overflow-hidden">
                      <Card className="bg-card border-primary/30">
                        <CardContent className="p-4 space-y-3">
                          <div className="grid grid-cols-3 gap-2">
                            {[
                              { label: "Waist (cm)", value: waist, setter: setWaist },
                              { label: "Chest (cm)", value: chest, setter: setChest },
                              { label: "Arms (cm)", value: arms, setter: setArms },
                            ].map(({ label, value, setter }) => (
                              <div key={label}>
                                <label className="text-[10px] text-muted-foreground uppercase tracking-wider block mb-1">{label}</label>
                                <Input type="number" className="bg-black/50 font-mono text-sm h-9" value={value} onChange={e => setter(e.target.value)} placeholder="--" />
                              </div>
                            ))}
                          </div>
                          <Button className="w-full h-10 font-bold uppercase tracking-widest text-sm" onClick={handleLogMeasurements} disabled={createMetric.isPending}>
                            {createMetric.isPending ? "Saving..." : "Save Measurements"}
                          </Button>
                        </CardContent>
                      </Card>
                    </motion.div>
                  )}
                </AnimatePresence>

                {latestMetric ? (
                  <Card className="bg-card border-border">
                    <CardContent className="p-4">
                      <p className="text-xs text-muted-foreground font-bold mb-3">
                        Latest — {new Date(latestMetric.recordedAt).toLocaleDateString()}
                      </p>
                      <div className="grid grid-cols-3 gap-3">
                        {[
                          { label: "Waist", curr: latestMetric.waistCm, prev: prevMetric?.waistCm },
                          { label: "Chest", curr: latestMetric.chestCm, prev: prevMetric?.chestCm },
                          { label: "Arms", curr: latestMetric.armsCm, prev: prevMetric?.armsCm },
                        ].map(({ label, curr, prev }) => {
                          const d = diff(curr, prev);
                          return (
                            <div key={label} className="text-center">
                              <Ruler className="w-4 h-4 text-muted-foreground mx-auto mb-1" />
                              <p className="font-mono font-black text-xl text-white">{curr ?? "--"}</p>
                              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{label}</p>
                              {d && (
                                <p className={`text-[10px] font-bold ${d.dir === "down" ? "text-accent" : "text-destructive"}`}>
                                  {d.dir === "down" ? "−" : "+"}{d.val} cm
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  <Card className="bg-card border-border border-dashed">
                    <CardContent className="p-8 text-center">
                      <Ruler className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                      <p className="text-sm font-semibold text-white mb-1">No measurements yet</p>
                      <p className="text-xs text-muted-foreground">Tap Log to record your first measurements.</p>
                    </CardContent>
                  </Card>
                )}

                {bodyMetrics && bodyMetrics.length > 1 && (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs text-muted-foreground uppercase tracking-wider font-bold mt-4 mb-2">Previous</p>
                    {bodyMetrics.slice(1, 6).map((m: any, i: number) => (
                      <motion.div key={m.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}>
                        <Card className="bg-card border-border">
                          <CardContent className="p-3 flex items-center justify-between">
                            <span className="text-xs text-muted-foreground">{new Date(m.recordedAt).toLocaleDateString()}</span>
                            <div className="flex gap-4">
                              {m.waistCm && <span className="text-xs font-mono text-white">W: {m.waistCm}</span>}
                              {m.chestCm && <span className="text-xs font-mono text-white">C: {m.chestCm}</span>}
                              {m.armsCm  && <span className="text-xs font-mono text-white">A: {m.armsCm}</span>}
                            </div>
                          </CardContent>
                        </Card>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}

        </div>
      </div>
    </Layout>
  );
}
