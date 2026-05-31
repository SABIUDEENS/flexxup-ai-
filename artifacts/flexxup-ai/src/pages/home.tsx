import { useGetUserProfile, useGetProgressSummary } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { motion } from "framer-motion";
import { Zap, Target, Flame, TrendingUp, Trophy, Calendar } from "lucide-react";
import { getXPState } from "@/lib/pose-engine";
import { getUnlockedIds, ALL_ACHIEVEMENTS, RARITY_COLORS } from "@/lib/achievements";
import { useMemo } from "react";

const GOAL_LABELS: Record<string, string> = {
  fat_loss: "SHRED / FAT LOSS",
  muscle_gain: "BULK / MUSCLE GAIN",
  general: "CONDITIONING / GENERAL",
};

const BMI_CATEGORY = (bmi: number) => {
  if (bmi < 18.5) return { label: "Underweight", color: "text-blue-400" };
  if (bmi < 25)   return { label: "Optimal",     color: "text-accent" };
  if (bmi < 30)   return { label: "Overweight",  color: "text-yellow-400" };
  return              { label: "Obese",          color: "text-destructive" };
};

const LEVEL_NAMES = [
  "", "Newcomer", "Beginner", "Trainee", "Athlete",
  "Competitor", "Warrior", "Elite", "Champion", "Legend", "GOAT",
];

export default function HomePage() {
  const [, setLocation] = useLocation();
  const { data: profile, isLoading: profileLoading } = useGetUserProfile();
  const { data: summary, isLoading: summaryLoading } = useGetProgressSummary();

  const xp = useMemo(() => getXPState(), []);
  const unlockedIds = useMemo(() => getUnlockedIds(), []);

  // Last 3 unlocked achievements (maintain insertion order from ALL_ACHIEVEMENTS for determinism)
  const recentAchievements = useMemo(
    () => ALL_ACHIEVEMENTS.filter((a) => unlockedIds.has(a.id)).slice(-3).reverse(),
    [unlockedIds]
  );

  if (profileLoading || summaryLoading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-screen">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </Layout>
    );
  }

  const bmiInfo = profile ? BMI_CATEGORY(profile.bmi) : null;
  const levelName = LEVEL_NAMES[Math.min(xp.level, LEVEL_NAMES.length - 1)] ?? "Elite";

  return (
    <Layout>
      <div className="p-4 pt-8 space-y-5">
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
          <p className="text-muted-foreground text-xs uppercase tracking-[0.2em] font-semibold mb-1">Welcome back</p>
          <h1 className="text-3xl font-black tracking-tight text-white">FLEXXUP AI</h1>
          <div className="mt-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-primary/10 border border-primary/30 rounded-full">
              <Target className="w-3.5 h-3.5 text-primary" />
              <span className="text-primary text-xs font-bold uppercase tracking-widest">
                {profile ? GOAL_LABELS[profile.goal] : "—"}
              </span>
            </div>
          </div>
        </motion.div>

        {/* XP / Level Card */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
          <Card className="bg-card border-border overflow-hidden relative">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/8 to-transparent pointer-events-none" />
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-primary/15 border border-primary/30 flex items-center justify-center">
                    <Zap className="w-4 h-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-bold uppercase tracking-wider">Level {xp.level}</p>
                    <p className="text-sm font-black text-white">{levelName}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xl font-black font-mono text-primary">{xp.totalXP.toLocaleString()}</p>
                  <p className="text-[10px] text-muted-foreground font-bold uppercase">total XP</p>
                </div>
              </div>
              <div className="h-2 bg-white/8 rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${xp.levelPct}%` }}
                  transition={{ delay: 0.3, duration: 0.7 }}
                  className="h-full bg-primary rounded-full"
                />
              </div>
              {xp.xpToNext > 0 ? (
                <p className="text-[10px] text-muted-foreground mt-1 text-right">
                  {xp.xpInLevel} / {xp.xpInLevel + xp.xpToNext} XP · {xp.xpToNext} to Lv {xp.level + 1}
                </p>
              ) : (
                <p className="text-[10px] text-accent mt-1 text-right font-bold">Max Level Reached!</p>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* Recent achievements strip */}
        {recentAchievements.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-bold">Recent Achievements</p>
              <button onClick={() => setLocation("/progress")} className="text-[10px] text-primary font-bold uppercase tracking-wider">
                View all →
              </button>
            </div>
            <div className="flex gap-2">
              {recentAchievements.map((ach, i) => (
                <motion.div
                  key={ach.id}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.14 + i * 0.05 }}
                  className="flex-1 rounded-xl border p-3 text-center"
                  style={{
                    background: `${RARITY_COLORS[ach.rarity]}10`,
                    borderColor: `${RARITY_COLORS[ach.rarity]}30`,
                  }}
                >
                  <p className="text-2xl mb-1">{ach.icon}</p>
                  <p className="text-[10px] font-black text-white leading-tight">{ach.title}</p>
                  <p className="text-[9px] mt-0.5 font-bold uppercase tracking-wider" style={{ color: RARITY_COLORS[ach.rarity] }}>
                    {ach.rarity}
                  </p>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}

        {/* BMI Card */}
        {profile && bmiInfo && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
            <Card className="bg-card border-border overflow-hidden relative">
              <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent pointer-events-none" />
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold mb-1">Body Mass Index</p>
                    <div className="flex items-end gap-2">
                      <span className="text-5xl font-black font-mono text-white">{profile.bmi.toFixed(1)}</span>
                      <span className={`text-sm font-bold pb-1 ${bmiInfo.color}`}>{bmiInfo.label}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">{profile.heightCm} cm</p>
                    <p className="text-xs text-muted-foreground">{profile.weightKg} kg</p>
                    <p className="text-xs text-muted-foreground">{profile.age} yrs</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Start Workout CTA */}
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.18 }}>
          <Button
            data-testid="button-start-workout"
            className="w-full h-16 text-lg font-black tracking-widest uppercase bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg shadow-primary/20 relative overflow-hidden group"
            onClick={() => setLocation("/workout")}
          >
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-700 pointer-events-none" />
            <Zap className="w-5 h-5 mr-2" />
            Start Workout
          </Button>
        </motion.div>

        {/* Recent Sessions */}
        {summary && summary.recentWorkouts.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.33 }}>
            <h2 className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-bold mb-3">Recent Sessions</h2>
            <div className="space-y-2">
              {summary.recentWorkouts.slice(0, 3).map((w: any, i: number) => (
                <motion.div key={w.id} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.33 + i * 0.05 }}>
                  <Card className="bg-card border-border">
                    <CardContent className="p-3 flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-white capitalize">{GOAL_LABELS[w.goal] ?? w.goal}</p>
                        <p className="text-xs text-muted-foreground">{new Date(w.createdAt).toLocaleDateString()}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-mono font-bold text-primary">{w.totalReps}</p>
                        <p className="text-[10px] text-muted-foreground">reps</p>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}

        {summary && summary.recentWorkouts.length === 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.37 }}>
            <Card className="bg-card border-border border-dashed">
              <CardContent className="p-8 flex flex-col items-center justify-center text-center">
                <Zap className="w-10 h-10 text-muted-foreground mb-3" />
                <p className="text-sm font-semibold text-white mb-1">No workouts yet</p>
                <p className="text-xs text-muted-foreground">Start your first session to see data here.</p>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </div>
    </Layout>
  );
}

function StatCard({ icon, label, value, sub, accent, delay }: {
  icon: React.ReactNode; label: string; value: number; sub: string; accent?: boolean; delay: number;
}) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay }}>
      <Card className="bg-card border-border overflow-hidden">
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-2">
            {icon}
            <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold">{label}</span>
          </div>
          <p className={`text-3xl font-black font-mono ${accent ? "text-accent" : "text-white"}`}>{value.toLocaleString()}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{sub}</p>
        </CardContent>
      </Card>
    </motion.div>
  );
}
