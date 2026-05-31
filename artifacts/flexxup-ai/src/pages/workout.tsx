import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useGetUserProfile, useCreateWorkout, useGetProgressSummary } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { motion, AnimatePresence } from "framer-motion";
import { Camera, ChevronRight, Dumbbell, Repeat, PersonStanding, Timer, Layers, Sparkles, RefreshCw, ChevronDown } from "lucide-react";

// ─── Constants ────────────────────────────────────────────────────────────────

const GOAL_LABELS: Record<string, string> = {
  fat_loss: "SHRED / FAT LOSS",
  muscle_gain: "BULK / MUSCLE GAIN",
  general: "CONDITIONING / GENERAL",
};

const GOAL_COLORS: Record<string, string> = {
  fat_loss: "text-orange-400",
  muscle_gain: "text-primary",
  general: "text-accent",
};

const WORKOUT_TYPES = [
  { id: "full_body",  label: "Full Body",   description: "Squats · Push-ups · Plank", icon: Layers,         color: "text-primary",    bg: "bg-primary/10 border-primary/30"         },
  { id: "lower_body", label: "Lower Body",  description: "Squats · Plank",             icon: PersonStanding, color: "text-orange-400", bg: "bg-orange-400/10 border-orange-400/30"   },
  { id: "upper_body", label: "Upper Body",  description: "Push-ups · Plank",           icon: Dumbbell,       color: "text-accent",     bg: "bg-accent/10 border-accent/30"           },
];

const EXERCISE_ICONS: Record<string, React.ReactNode> = {
  squat:  <PersonStanding className="w-5 h-5 text-primary" />,
  pushup: <Dumbbell className="w-5 h-5 text-accent" />,
  plank:  <Timer className="w-5 h-5 text-orange-400" />,
};

// ─── Markdown-lite renderer ───────────────────────────────────────────────────

function inlineFormat(text: string): React.ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={i} className="text-white font-bold">{part.slice(2, -2)}</strong>
      : part
  );
}

function MarkdownBlock({ text }: { text: string }) {
  return (
    <div className="space-y-0.5">
      {text.split("\n").map((line, i) => {
        if (line.startsWith("# "))
          return <h1 key={i} className="text-xl font-black text-white mt-5 mb-2">{inlineFormat(line.slice(2))}</h1>;
        if (line.startsWith("## "))
          return <h2 key={i} className="text-base font-black text-primary uppercase tracking-wider mt-4 mb-1.5 border-b border-primary/20 pb-1">{inlineFormat(line.slice(3))}</h2>;
        if (line.startsWith("### "))
          return <h3 key={i} className="text-sm font-bold text-white/90 mt-3 mb-1">{inlineFormat(line.slice(4))}</h3>;
        if (/^[-*] /.test(line))
          return (
            <div key={i} className="flex gap-2 text-sm text-white/85 leading-relaxed mb-0.5">
              <span className="text-primary mt-0.5 shrink-0">•</span>
              <span>{inlineFormat(line.slice(2))}</span>
            </div>
          );
        if (/^\d+\. /.test(line)) {
          const num = line.match(/^(\d+)\. /)?.[1];
          return (
            <div key={i} className="flex gap-2 text-sm text-white/85 leading-relaxed mb-0.5">
              <span className="text-primary font-mono font-bold shrink-0 w-5">{num}.</span>
              <span>{inlineFormat(line.replace(/^\d+\. /, ""))}</span>
            </div>
          );
        }
        if (/^---+$/.test(line.trim())) return <hr key={i} className="border-white/10 my-3" />;
        if (line.trim() === "") return <div key={i} className="h-1" />;
        return <p key={i} className="text-sm text-white/80 leading-relaxed mb-0.5">{inlineFormat(line)}</p>;
      })}
    </div>
  );
}

// ─── Streaming hook ───────────────────────────────────────────────────────────

function useStreamedPlan(endpoint: string) {
  const [text, setText] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const generate = async (body?: object) => {
    if (abortRef.current) abortRef.current.abort();
    abortRef.current = new AbortController();
    setText(""); setDone(false); setError(null); setStreaming(true);

    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
        signal: abortRef.current.signal,
      });
      if (!resp.ok) { setError("Server error — try again."); setStreaming(false); return; }

      const reader = resp.body!.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { value, done: rd } = await reader.read();
        if (rd) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.startsWith("data: ") ? part.slice(6) : part;
          try {
            const json = JSON.parse(line);
            if (json.content) setText((prev) => prev + json.content);
            if (json.done) setDone(true);
            if (json.error) setError(json.error);
          } catch {}
        }
      }
    } catch (e: any) {
      if (e.name !== "AbortError") setError("Connection error — try again.");
    }
    setStreaming(false);
  };

  return { text, streaming, done, error, generate };
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function WorkoutPage() {
  const [, setLocation] = useLocation();
  const { data: profile, isLoading: profileLoading } = useGetUserProfile();
  const { data: progressSummary } = useGetProgressSummary();
  const createWorkout = useCreateWorkout();

  const [mainTab, setMainTab] = useState<"build" | "ai">("build");
  const [selectedType, setSelectedType] = useState<"full_body" | "lower_body" | "upper_body">("full_body");
  const [stage, setStage] = useState<"select" | "preview">("select");
  const [workoutId, setWorkoutId] = useState<number | null>(null);
  const [previewExercises, setPreviewExercises] = useState<Array<{ name: string; type: string; sets: number; repsPerSet: number }>>([]);

  const aiPlan = useStreamedPlan("/api/ai/workout-plan");
  const contentRef = useRef<HTMLDivElement>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const goal = profile?.goal ?? "general";

  // Auto-scroll while streaming
  useEffect(() => {
    if (aiPlan.streaming && contentRef.current) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight;
    }
  }, [aiPlan.text, aiPlan.streaming]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const handler = () => setShowScrollTop(el.scrollTop > 300);
    el.addEventListener("scroll", handler);
    return () => el.removeEventListener("scroll", handler);
  }, []);

  const handleBuild = () => {
    if (!profile) return;
    createWorkout.mutate(
      { data: { goal: profile.goal as "fat_loss" | "muscle_gain" | "general", workoutType: selectedType } },
      {
        onSuccess: (w) => {
          setWorkoutId(w.id);
          setPreviewExercises(w.exercises as typeof previewExercises);
          setStage("preview");
        },
      }
    );
  };

  const handleGenerateAI = () => {
    aiPlan.generate({
      exercisesCompleted: ["squats", "pushups", "plank"],
      totalReps: progressSummary?.totalReps ?? 0,
      currentStreak: progressSummary?.currentStreak ?? 0,
    });
  };

  const totalReps = previewExercises.reduce((acc, e) => e.type === "plank" ? acc : acc + e.sets * e.repsPerSet, 0);
  const totalSecs = previewExercises.filter((e) => e.type === "plank").reduce((acc, e) => acc + e.sets * e.repsPerSet, 0);

  if (profileLoading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-screen">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div className="p-4 pt-8 pb-3 shrink-0">
          <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }}>
            <p className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-bold mb-1">Session</p>
            <h1 className="text-2xl font-black text-white tracking-tight">Train</h1>
            <span className={`text-xs font-bold uppercase tracking-widest ${GOAL_COLORS[goal]}`}>
              {GOAL_LABELS[goal]}
            </span>
          </motion.div>

          {/* Main tab */}
          <div className="flex gap-1 mt-4 bg-white/5 rounded-xl p-1">
            <button
              onClick={() => setMainTab("build")}
              className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                mainTab === "build" ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-white"
              }`}
            >
              <Dumbbell className="w-3.5 h-3.5" /> Build Session
            </button>
            <button
              onClick={() => setMainTab("ai")}
              className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                mainTab === "ai" ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-white"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" /> AI Coach
            </button>
          </div>
        </div>

        {/* Scrollable content */}
        <div ref={contentRef} className="flex-1 overflow-y-auto px-4 pb-24">

          {/* ── BUILD TAB ── */}
          {mainTab === "build" && (
            <div className="space-y-6 pt-1">
              <AnimatePresence mode="wait">
                {stage === "select" && (
                  <motion.div key="select" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} className="space-y-4">
                    <p className="text-sm text-muted-foreground">Pick which muscle groups to train today:</p>
                    <div className="space-y-3">
                      {WORKOUT_TYPES.map((wt) => {
                        const Icon = wt.icon;
                        const isSelected = selectedType === wt.id;
                        return (
                          <motion.button
                            key={wt.id}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => setSelectedType(wt.id as typeof selectedType)}
                            className={`w-full text-left rounded-xl border p-4 transition-all ${
                              isSelected ? wt.bg + " ring-2 ring-offset-1 ring-offset-black ring-primary/50" : "bg-card border-border"
                            }`}
                          >
                            <div className="flex items-center gap-4">
                              <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${isSelected ? wt.bg : "bg-white/5 border border-white/10"}`}>
                                <Icon className={`w-6 h-6 ${isSelected ? wt.color : "text-muted-foreground"}`} />
                              </div>
                              <div>
                                <p className={`font-bold text-base ${isSelected ? "text-white" : "text-muted-foreground"}`}>{wt.label}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">{wt.description}</p>
                              </div>
                              {isSelected && (
                                <div className="ml-auto w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                                  <div className="w-2 h-2 rounded-full bg-black" />
                                </div>
                              )}
                            </div>
                          </motion.button>
                        );
                      })}
                    </div>

                    <Button
                      className="w-full h-14 text-base font-black tracking-widest uppercase bg-primary hover:bg-primary/90 shadow-lg shadow-primary/20"
                      onClick={handleBuild}
                      disabled={createWorkout.isPending}
                    >
                      {createWorkout.isPending ? (
                        <><div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin mr-2" />Building...</>
                      ) : (
                        <>Build Workout <ChevronRight className="w-5 h-5 ml-2" /></>
                      )}
                    </Button>
                  </motion.div>
                )}

                {stage === "preview" && (
                  <motion.div key="preview" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} className="space-y-5">
                    <div className="flex gap-3">
                      <div className="flex-1 bg-primary/10 border border-primary/20 rounded-xl p-4 text-center">
                        <p className="text-3xl font-black font-mono text-primary">{previewExercises.length}</p>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold mt-1">Exercises</p>
                      </div>
                      <div className="flex-1 bg-card border border-border rounded-xl p-4 text-center">
                        <p className="text-3xl font-black font-mono text-white">{totalReps}</p>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold mt-1">Reps</p>
                      </div>
                      {totalSecs > 0 && (
                        <div className="flex-1 bg-orange-400/10 border border-orange-400/20 rounded-xl p-4 text-center">
                          <p className="text-3xl font-black font-mono text-orange-400">{totalSecs}s</p>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold mt-1">Plank</p>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3">
                      <h2 className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-bold">Exercises</h2>
                      {previewExercises.map((ex, i) => (
                        <motion.div key={ex.name} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 + i * 0.07 }}>
                          <Card className="bg-card border-border">
                            <CardContent className="p-4">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center">
                                    {EXERCISE_ICONS[ex.type] ?? <Dumbbell className="w-5 h-5 text-muted-foreground" />}
                                  </div>
                                  <div>
                                    <p className="font-bold text-white">{ex.name}</p>
                                    <p className="text-xs text-muted-foreground">
                                      {ex.type === "plank" ? `${ex.sets} sets × ${ex.repsPerSet}s hold` : `${ex.sets} sets × ${ex.repsPerSet} reps`}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  {ex.type === "plank" ? <Timer className="w-4 h-4 text-muted-foreground" /> : <Repeat className="w-4 h-4 text-muted-foreground" />}
                                  <span className="font-mono font-bold text-lg text-white">
                                    {ex.type === "plank" ? `${ex.repsPerSet}s` : ex.sets * ex.repsPerSet}
                                  </span>
                                </div>
                              </div>
                              <div className="flex gap-1.5 mt-3">
                                {Array.from({ length: ex.sets }).map((_, s) => (
                                  <div key={s} className="flex-1 h-1.5 rounded-full bg-primary/20 border border-primary/10" />
                                ))}
                              </div>
                            </CardContent>
                          </Card>
                        </motion.div>
                      ))}
                    </div>

                    <div className="flex gap-3 pb-4">
                      <Button variant="outline" className="h-14 px-5" onClick={() => { setStage("select"); setWorkoutId(null); setPreviewExercises([]); }}>
                        Change
                      </Button>
                      <Button
                        data-testid="button-start-camera-tracking"
                        className="flex-1 h-14 text-base font-black tracking-widest uppercase bg-primary hover:bg-primary/90 shadow-lg shadow-primary/20"
                        disabled={!workoutId}
                        onClick={() => workoutId && setLocation(`/tracker?id=${workoutId}`)}
                      >
                        <Camera className="w-5 h-5 mr-2" /> Start Tracking <ChevronRight className="w-5 h-5 ml-2" />
                      </Button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* ── AI COACH TAB ── */}
          {mainTab === "ai" && (
            <div className="space-y-4 pt-1">
              {/* Empty state */}
              {!aiPlan.text && !aiPlan.streaming && !aiPlan.error && (
                <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="py-8 flex flex-col items-center gap-5">
                  <div className="w-24 h-24 rounded-3xl bg-primary/10 border border-primary/25 flex items-center justify-center">
                    <span className="text-5xl">🏋️</span>
                  </div>
                  <div className="text-center">
                    <h2 className="text-lg font-black text-white mb-2">Your AI Workout Coach</h2>
                    <p className="text-sm text-muted-foreground max-w-xs text-center leading-relaxed">
                      Get a personalized 4-week progressive workout plan tailored to your body, goal, and current fitness level.
                    </p>
                  </div>
                  <div className="w-full space-y-3">
                    {["📅 4-week progressive training plan", "🏃 Weekly schedule with rest days", "✅ Warm-up & cool-down routines", "📈 Progressive overload strategy", "💪 Form cues for key exercises"].map((item) => (
                      <div key={item} className="flex items-center gap-3 text-sm text-white/70">
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                  {profile && (
                    <div className="w-full bg-white/5 border border-white/10 rounded-xl p-3 text-xs text-muted-foreground space-y-1">
                      <p className="font-bold text-white text-sm mb-2">Your Profile</p>
                      <div className="grid grid-cols-2 gap-1">
                        <span>Weight: <strong className="text-white">{profile.weightKg} kg</strong></span>
                        <span>Height: <strong className="text-white">{profile.heightCm} cm</strong></span>
                        <span>BMI: <strong className="text-white">{profile.bmi.toFixed(1)}</strong></span>
                        <span>Goal: <strong className="text-white capitalize">{profile.goal.replace("_", " ")}</strong></span>
                        <span>Streak: <strong className="text-primary">{progressSummary?.currentStreak ?? 0} days</strong></span>
                        <span>Total reps: <strong className="text-primary">{progressSummary?.totalReps ?? 0}</strong></span>
                      </div>
                    </div>
                  )}
                  <Button
                    className="w-full h-14 text-base font-black uppercase tracking-widest shadow-lg shadow-primary/20"
                    onClick={handleGenerateAI}
                  >
                    <Sparkles className="w-5 h-5 mr-2" /> Generate My Plan
                  </Button>
                </motion.div>
              )}

              {/* Loading */}
              {aiPlan.streaming && !aiPlan.text && (
                <div className="py-8 flex flex-col items-center gap-3">
                  <div className="flex gap-1.5">
                    {[0, 1, 2].map((i) => (
                      <motion.div key={i} className="w-3 h-3 bg-primary rounded-full"
                        animate={{ scale: [1, 1.5, 1], opacity: [0.5, 1, 0.5] }}
                        transition={{ duration: 0.8, delay: i * 0.2, repeat: Infinity }}
                      />
                    ))}
                  </div>
                  <p className="text-sm text-primary font-bold animate-pulse">Building your personalized plan…</p>
                  <p className="text-xs text-muted-foreground">This usually takes 15–25 seconds</p>
                </div>
              )}

              {/* Result */}
              {aiPlan.text && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <Card className="bg-card border-border">
                    <CardContent className="p-4">
                      <MarkdownBlock text={aiPlan.text} />
                      {aiPlan.streaming && (
                        <motion.span animate={{ opacity: [1, 0] }} transition={{ duration: 0.5, repeat: Infinity }}
                          className="inline-block w-0.5 h-4 bg-primary ml-0.5 align-middle" />
                      )}
                    </CardContent>
                  </Card>

                  {aiPlan.done && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-4 space-y-3">
                      <Button
                        variant="outline"
                        className="w-full h-12 font-bold border-white/20 hover:border-primary/50 hover:bg-primary/5"
                        onClick={handleGenerateAI}
                      >
                        <RefreshCw className="w-4 h-4 mr-2" /> Regenerate Plan
                      </Button>
                      <Button
                        className="w-full h-12 font-bold bg-primary"
                        onClick={() => setMainTab("build")}
                      >
                        <Camera className="w-4 h-4 mr-2" /> Start Today's Session
                      </Button>
                    </motion.div>
                  )}
                </motion.div>
              )}

              {/* Error */}
              {aiPlan.error && (
                <Card className="bg-destructive/10 border-destructive/30">
                  <CardContent className="p-4 text-center space-y-3">
                    <p className="text-destructive font-bold text-sm">{aiPlan.error}</p>
                    <Button variant="outline" onClick={handleGenerateAI}>
                      <RefreshCw className="w-4 h-4 mr-2" /> Try Again
                    </Button>
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </div>

        {/* Scroll-to-top fab */}
        <AnimatePresence>
          {showScrollTop && (
            <motion.button
              initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
              onClick={() => contentRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
              className="absolute bottom-24 right-5 w-10 h-10 rounded-full bg-primary/20 border border-primary/40 flex items-center justify-center backdrop-blur z-10"
            >
              <ChevronDown className="w-5 h-5 text-primary rotate-180" />
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </Layout>
  );
}
