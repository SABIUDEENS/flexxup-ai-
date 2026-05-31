import { useState, useEffect, useRef } from "react";
import { useGetUserProfile } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import {
  User, Ruler, Weight, Calendar, Target, Activity,
  Moon, Flame, Dumbbell, Zap, ChevronLeft, Edit3,
  Plus, TrendingDown, TrendingUp, Minus,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, Dot,
} from "recharts";

const GOAL_LABELS: Record<string, string> = {
  fat_loss:    "Shred / Fat Loss",
  muscle_gain: "Bulk / Muscle Gain",
  general:     "Conditioning / General",
};

const ACTIVITY_LABELS: Record<string, string> = {
  low:    "Sedentary",
  medium: "Moderately Active",
  high:   "Very Active",
};

const HUNGER_LABELS: Record<string, string> = {
  low: "Low", medium: "Medium", high: "High",
};

const BMI_CATEGORY = (bmi: number) => {
  if (bmi < 18.5) return { label: "Underweight", color: "text-blue-400" };
  if (bmi < 25)   return { label: "Optimal",     color: "text-primary" };
  if (bmi < 30)   return { label: "Overweight",  color: "text-yellow-400" };
  return              { label: "Obese",          color: "text-destructive" };
};

function Row({ icon, label, value, accent }: {
  icon: React.ReactNode; label: string; value: string; accent?: boolean;
}) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-white/6 last:border-0">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-muted-foreground">
          {icon}
        </div>
        <span className="text-sm text-muted-foreground font-medium">{label}</span>
      </div>
      <span className={`text-sm font-bold ${accent ? "text-primary" : "text-white"}`}>{value}</span>
    </div>
  );
}

interface WeightEntry { id: number; weightKg: number; recordedAt: string }

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function fmtDate(iso: string) {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function WeightTrend({ entries }: { entries: WeightEntry[] }) {
  if (entries.length < 2) return null;
  const first = entries[0].weightKg;
  const last  = entries[entries.length - 1].weightKg;
  const diff  = last - first;
  const abs   = Math.abs(diff).toFixed(1);
  if (Math.abs(diff) < 0.1) return <span className="flex items-center gap-1 text-muted-foreground"><Minus className="w-3 h-3" /> No change</span>;
  if (diff < 0) return <span className="flex items-center gap-1 text-green-400 font-bold"><TrendingDown className="w-3.5 h-3.5" /> -{abs} kg</span>;
  return <span className="flex items-center gap-1 text-yellow-400 font-bold"><TrendingUp className="w-3.5 h-3.5" /> +{abs} kg</span>;
}

const CustomDot = (props: any) => {
  const { cx, cy, index, data } = props;
  if (index !== data.length - 1) return null;
  return <circle cx={cx} cy={cy} r={5} fill="#00d4ff" stroke="#000" strokeWidth={2} />;
};

export default function ProfilePage() {
  const [, setLocation] = useLocation();
  const { data: profile, isLoading } = useGetUserProfile();
  const { toast } = useToast();

  const [weightEntries, setWeightEntries] = useState<WeightEntry[]>([]);
  const [inputWeight, setInputWeight] = useState("");
  const [logging, setLogging] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    fetch("/api/body-metrics/weight-history")
      .then((r) => r.json())
      .then((data: WeightEntry[]) => {
        setWeightEntries(data);
        if (data.length === 0 && profile?.weightKg) {
          setInputWeight(String(profile.weightKg));
        }
      })
      .catch(() => {});
  }, [profile]);

  const logWeight = async () => {
    const val = parseFloat(inputWeight);
    if (!val || val < 20 || val > 300) {
      toast({ title: "Enter a valid weight (20–300 kg)", variant: "destructive" });
      return;
    }
    setLogging(true);
    try {
      const res = await fetch("/api/body-metrics/weight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weightKg: val }),
      });
      if (!res.ok) throw new Error();
      const entry: WeightEntry = await res.json();
      setWeightEntries((prev) => [...prev, entry]);
      setInputWeight("");
      toast({ title: `Logged ${val} kg`, description: "Weight recorded!" });
    } catch {
      toast({ title: "Failed to log weight", variant: "destructive" });
    } finally {
      setLogging(false);
    }
  };

  if (isLoading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-screen">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </Layout>
    );
  }

  if (!profile) {
    return (
      <Layout>
        <div className="p-4 pt-8 text-center">
          <p className="text-muted-foreground">No profile found.</p>
        </div>
      </Layout>
    );
  }

  const bmiInfo = BMI_CATEGORY(profile.bmi);
  const chartData = weightEntries.map((e) => ({
    date: fmtDate(e.recordedAt),
    weight: e.weightKg,
  }));
  const minW = weightEntries.length ? Math.min(...weightEntries.map((e) => e.weightKg)) - 2 : 60;
  const maxW = weightEntries.length ? Math.max(...weightEntries.map((e) => e.weightKg)) + 2 : 80;

  return (
    <Layout>
      <div className="p-4 pt-8 space-y-5 pb-8">
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3">
          <button onClick={() => setLocation("/home")} className="w-9 h-9 rounded-xl bg-white/6 flex items-center justify-center text-muted-foreground hover:text-white transition-colors">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="flex-1">
            <p className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-semibold">Your</p>
            <h1 className="text-2xl font-black tracking-tight text-white">Profile</h1>
          </div>
          <button onClick={() => setLocation("/onboarding")} className="w-9 h-9 rounded-xl bg-white/6 flex items-center justify-center text-muted-foreground hover:text-white transition-colors">
            <Edit3 className="w-4 h-4" />
          </button>
        </motion.div>

        {/* BMI hero */}
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.05 }}>
          <Card className="bg-card border-border overflow-hidden relative">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/10 to-transparent pointer-events-none" />
            <CardContent className="p-5 flex items-center gap-5">
              <div className="w-16 h-16 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center flex-shrink-0">
                <User className="w-8 h-8 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-bold mb-1">FLEXXUP Athlete</p>
                <div className="flex items-baseline gap-2">
                  <span className="text-5xl font-black font-mono text-white">{profile.bmi.toFixed(1)}</span>
                  <span className={`text-sm font-bold ${bmiInfo.color}`}>{bmiInfo.label}</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">Body Mass Index</p>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Weight Tracker */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
          <p className="text-[10px] text-muted-foreground uppercase tracking-[0.2em] font-bold mb-2 px-1">Weight Tracker</p>
          <Card className="bg-card border-border overflow-hidden relative">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent pointer-events-none" />
            <CardContent className="p-4 space-y-4">
              {/* Log input */}
              <div className="flex gap-2">
                <div className="flex-1 flex items-center bg-white/6 border border-white/10 rounded-xl overflow-hidden focus-within:border-primary/60 transition-colors">
                  <Weight className="w-4 h-4 text-muted-foreground ml-3 flex-shrink-0" />
                  <input
                    type="number"
                    step="0.1"
                    min="20"
                    max="300"
                    className="flex-1 bg-transparent px-2 py-2.5 text-sm text-white placeholder:text-muted-foreground focus:outline-none"
                    placeholder={`Current weight (kg)`}
                    value={inputWeight}
                    onChange={(e) => setInputWeight(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") logWeight(); }}
                  />
                  <span className="text-xs text-muted-foreground pr-3 font-bold">kg</span>
                </div>
                <Button
                  size="sm"
                  className="h-10 px-4 bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
                  onClick={logWeight}
                  disabled={logging || !inputWeight.trim()}
                >
                  {logging
                    ? <div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                    : <Plus className="w-4 h-4" />}
                </Button>
              </div>

              {/* Chart or empty state */}
              <AnimatePresence mode="wait">
                {weightEntries.length === 0 ? (
                  <motion.div
                    key="empty"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex flex-col items-center gap-2 py-6 text-center"
                  >
                    <Weight className="w-8 h-8 text-white/15" />
                    <p className="text-sm font-semibold text-white">No weight logged yet</p>
                    <p className="text-xs text-muted-foreground">Log your first entry above to start tracking your progress.</p>
                  </motion.div>
                ) : (
                  <motion.div key="chart" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                    {/* Stats row */}
                    <div className="grid grid-cols-3 gap-2 mb-4">
                      <div className="bg-white/4 rounded-xl p-2.5 text-center">
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-0.5">Start</p>
                        <p className="text-sm font-black font-mono text-white">{weightEntries[0].weightKg}<span className="text-[10px] text-muted-foreground ml-0.5">kg</span></p>
                      </div>
                      <div className="bg-white/4 rounded-xl p-2.5 text-center">
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-0.5">Now</p>
                        <p className="text-sm font-black font-mono text-primary">{weightEntries[weightEntries.length - 1].weightKg}<span className="text-[10px] text-muted-foreground ml-0.5">kg</span></p>
                      </div>
                      <div className="bg-white/4 rounded-xl p-2.5 text-center">
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-0.5">Change</p>
                        <p className="text-sm font-black font-mono">
                          <WeightTrend entries={weightEntries} />
                        </p>
                      </div>
                    </div>

                    {/* Line chart */}
                    <div className="h-36">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
                          <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                          <XAxis
                            dataKey="date"
                            tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 9, fontWeight: 700 }}
                            axisLine={false}
                            tickLine={false}
                            interval={chartData.length > 7 ? Math.floor(chartData.length / 6) : 0}
                          />
                          <YAxis
                            domain={[minW, maxW]}
                            tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 9 }}
                            axisLine={false}
                            tickLine={false}
                            width={42}
                            tickFormatter={(v: number) => `${v}`}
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
                            formatter={(val: number) => [`${val} kg`, "Weight"]}
                            cursor={{ stroke: "rgba(255,255,255,0.1)" }}
                          />
                          {profile?.weightKg && (
                            <ReferenceLine
                              y={profile.weightKg}
                              stroke="rgba(255,255,255,0.15)"
                              strokeDasharray="4 4"
                              label={{ value: "goal", fill: "rgba(255,255,255,0.3)", fontSize: 9 }}
                            />
                          )}
                          <Line
                            type="monotone"
                            dataKey="weight"
                            stroke="#00d4ff"
                            strokeWidth={2.5}
                            dot={<CustomDot data={chartData} />}
                            activeDot={{ r: 5, fill: "#00d4ff", stroke: "#000", strokeWidth: 2 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>

                    {weightEntries.length > 0 && (
                      <p className="text-[10px] text-muted-foreground text-center mt-1">
                        {weightEntries.length} entr{weightEntries.length === 1 ? "y" : "ies"} logged · tap chart to inspect
                      </p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </CardContent>
          </Card>
        </motion.div>

        {/* Body Scan CTA */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.10 }}>
          <p className="text-[10px] text-muted-foreground uppercase tracking-[0.2em] font-bold mb-2 px-1">Body Composition</p>
          <button
            onClick={() => setLocation("/body-scan")}
            className="w-full rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 to-primary/5 p-4 flex items-center gap-4 active:scale-95 transition-transform text-left"
          >
            <div className="w-12 h-12 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center flex-shrink-0">
              <Zap className="w-6 h-6 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-white">AI Body Scan</div>
              <div className="text-xs text-white/40 mt-0.5">Estimate body fat % from a photo</div>
              <div className="flex items-center gap-1 mt-1">
                <span className="text-[10px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-full">AI Powered</span>
                <span className="text-[10px] text-white/30">· ±3–5% accuracy</span>
              </div>
            </div>
            <ChevronLeft className="w-4 h-4 text-white/30 rotate-180 shrink-0" />
          </button>
        </motion.div>

        {/* Physical Stats */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}>
          <p className="text-[10px] text-muted-foreground uppercase tracking-[0.2em] font-bold mb-2 px-1">Physical</p>
          <Card className="bg-card border-border">
            <CardContent className="px-4 py-1">
              <Row icon={<Ruler className="w-4 h-4" />}    label="Height" value={`${profile.heightCm} cm`} />
              <Row icon={<Weight className="w-4 h-4" />}   label="Weight" value={`${profile.weightKg} kg`} />
              <Row icon={<Calendar className="w-4 h-4" />} label="Age"    value={`${profile.age} years`} />
            </CardContent>
          </Card>
        </motion.div>

        {/* Goals & Fitness */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
          <p className="text-[10px] text-muted-foreground uppercase tracking-[0.2em] font-bold mb-2 px-1">Goals & Fitness</p>
          <Card className="bg-card border-border">
            <CardContent className="px-4 py-1">
              <Row icon={<Target className="w-4 h-4" />}   label="Goal"       value={GOAL_LABELS[profile.goal] ?? profile.goal} accent />
              <Row icon={<Activity className="w-4 h-4" />} label="Activity"   value={ACTIVITY_LABELS[profile.activityLevel] ?? profile.activityLevel} />
              <Row icon={<Dumbbell className="w-4 h-4" />} label="Experience" value={profile.experienceLevel === "beginner" ? "Beginner" : "Intermediate"} />
            </CardContent>
          </Card>
        </motion.div>

        {/* Lifestyle */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 }}>
          <p className="text-[10px] text-muted-foreground uppercase tracking-[0.2em] font-bold mb-2 px-1">Lifestyle</p>
          <Card className="bg-card border-border">
            <CardContent className="px-4 py-1">
              <Row icon={<Moon className="w-4 h-4" />}  label="Sleep"      value={`${profile.sleepHours} hrs / night`} />
              <Row icon={<Flame className="w-4 h-4" />} label="Hunger"     value={HUNGER_LABELS[profile.hungerLevel] ?? profile.hungerLevel} />
              <Row icon={<Zap className="w-4 h-4" />}   label="Metabolism" value={profile.metabolism === "fast" ? "Fast 🔥" : "Slow"} accent={profile.metabolism === "fast"} />
            </CardContent>
          </Card>
        </motion.div>

        {/* Edit CTA */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.21 }}>
          <Button
            variant="outline"
            className="w-full border-white/15 text-muted-foreground hover:text-white hover:border-white/30"
            onClick={() => setLocation("/onboarding")}
          >
            <Edit3 className="w-4 h-4 mr-2" />
            Edit Profile
          </Button>
        </motion.div>
      </div>
    </Layout>
  );
}
