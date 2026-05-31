import { useEffect, useRef, useState } from "react";
import { useGetUserProfile, useGetDietPlan } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, RefreshCw, ChevronDown, Flame, Wheat, Droplets, Zap, BookOpen, Beef } from "lucide-react";

// ─── Markdown-lite renderer ───────────────────────────────────────────────────

function inlineFormat(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={i} className="text-white font-bold">{part.slice(2, -2)}</strong>
      : part
  );
}

function MarkdownBlock({ text }: { text: string }) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("# ")) {
      elements.push(<h1 key={i} className="text-xl font-black text-white mt-5 mb-2 leading-snug">{inlineFormat(line.slice(2))}</h1>);
    } else if (line.startsWith("## ")) {
      elements.push(<h2 key={i} className="text-base font-black text-primary uppercase tracking-wider mt-4 mb-1.5 border-b border-primary/20 pb-1">{inlineFormat(line.slice(3))}</h2>);
    } else if (line.startsWith("### ")) {
      elements.push(<h3 key={i} className="text-sm font-bold text-white/90 mt-3 mb-1">{inlineFormat(line.slice(4))}</h3>);
    } else if (/^[-*] /.test(line)) {
      elements.push(
        <div key={i} className="flex gap-2 text-sm text-white/85 leading-relaxed mb-0.5">
          <span className="text-primary mt-0.5 shrink-0">•</span>
          <span>{inlineFormat(line.slice(2))}</span>
        </div>
      );
    } else if (/^\d+\. /.test(line)) {
      const num = line.match(/^(\d+)\. /)?.[1];
      elements.push(
        <div key={i} className="flex gap-2 text-sm text-white/85 leading-relaxed mb-0.5">
          <span className="text-primary font-mono font-bold shrink-0 w-5">{num}.</span>
          <span>{inlineFormat(line.replace(/^\d+\. /, ""))}</span>
        </div>
      );
    } else if (/^---+$/.test(line.trim())) {
      elements.push(<hr key={i} className="border-white/10 my-3" />);
    } else if (line.trim() === "") {
      elements.push(<div key={i} className="h-1" />);
    } else {
      elements.push(
        <p key={i} className="text-sm text-white/80 leading-relaxed mb-0.5">{inlineFormat(line)}</p>
      );
    }
  }

  return <div className="space-y-0.5">{elements}</div>;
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

// ─── Macro pill ───────────────────────────────────────────────────────────────

function MacroPill({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: string }) {
  return (
    <div className="flex-1 rounded-xl p-3 text-center" style={{ background: `${color}12`, border: `1px solid ${color}30` }}>
      <div className="flex justify-center mb-1">{icon}</div>
      <p className="font-black font-mono text-xl" style={{ color }}>{value}</p>
      <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">{label}</p>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

const GOAL_LABELS: Record<string, string> = {
  fat_loss: "Fat Loss",
  muscle_gain: "Muscle Gain",
  general: "General Fitness",
};

export default function DietPage() {
  const { data: profile, isLoading: profileLoading } = useGetUserProfile();
  const { data: staticPlan, isLoading: planLoading } = useGetDietPlan();
  const [activeTab, setActiveTab] = useState<"ai" | "quick">("ai");
  const [showScrollTop, setShowScrollTop] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const diet = useStreamedPlan("/api/ai/diet-plan");

  useEffect(() => {
    if (diet.streaming && contentRef.current) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight;
    }
  }, [diet.text, diet.streaming]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const handler = () => setShowScrollTop(el.scrollTop > 300);
    el.addEventListener("scroll", handler);
    return () => el.removeEventListener("scroll", handler);
  }, []);

  if (profileLoading || planLoading) {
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
            <p className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-bold mb-1">Personalized · AI-Powered</p>
            <h1 className="text-2xl font-black text-white tracking-tight">Diet Plan</h1>
            {profile && (
              <p className="text-xs text-muted-foreground mt-1">
                {profile.weightKg} kg · {profile.heightCm} cm · BMI {profile.bmi.toFixed(1)} · {GOAL_LABELS[profile.goal]}
              </p>
            )}
          </motion.div>

          <div className="flex gap-1 mt-4 bg-white/5 rounded-xl p-1">
            {(["ai", "quick"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === tab ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-white"
                }`}
              >
                {tab === "ai" ? <><Sparkles className="w-3.5 h-3.5" /> AI Indian Plan</> : <><Zap className="w-3.5 h-3.5" /> Quick Stats</>}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable content */}
        <div ref={contentRef} className="flex-1 overflow-y-auto px-4 pb-24 space-y-4">

          {/* ── AI TAB ── */}
          {activeTab === "ai" && (
            <>
              {/* Empty state */}
              {!diet.text && !diet.streaming && !diet.error && (
                <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="py-8 flex flex-col items-center gap-5">
                  <div className="w-24 h-24 rounded-3xl bg-primary/10 border border-primary/25 flex items-center justify-center">
                    <span className="text-5xl">🍛</span>
                  </div>
                  <div className="text-center">
                    <h2 className="text-lg font-black text-white mb-2">Your Indian Diet Plan</h2>
                    <p className="text-sm text-muted-foreground max-w-xs text-center leading-relaxed">
                      Get a fully personalized 7-day Indian meal plan with macros, grocery lists, and meal prep tips — generated by AI just for your body and goal.
                    </p>
                  </div>
                  <div className="w-full space-y-3">
                    {["🧾 7-day meal plan with Indian dishes", "📊 Per-meal macros & calories", "🛒 Weekly grocery shopping list", "🔥 Foods to eat & avoid for your goal"].map((item) => (
                      <div key={item} className="flex items-center gap-3 text-sm text-white/70">
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                  <Button
                    className="w-full h-14 text-base font-black uppercase tracking-widest shadow-lg shadow-primary/20"
                    onClick={() => diet.generate()}
                  >
                    <Sparkles className="w-5 h-5 mr-2" /> Generate My Plan
                  </Button>
                </motion.div>
              )}

              {/* Loading dots */}
              {diet.streaming && !diet.text && (
                <div className="py-8 flex flex-col items-center gap-3">
                  <div className="flex gap-1.5">
                    {[0, 1, 2].map((i) => (
                      <motion.div key={i} className="w-3 h-3 bg-primary rounded-full"
                        animate={{ scale: [1, 1.5, 1], opacity: [0.5, 1, 0.5] }}
                        transition={{ duration: 0.8, delay: i * 0.2, repeat: Infinity }}
                      />
                    ))}
                  </div>
                  <p className="text-sm text-primary font-bold animate-pulse">Generating your personalized Indian plan…</p>
                  <p className="text-xs text-muted-foreground">This usually takes 15–25 seconds</p>
                </div>
              )}

              {/* Streaming result */}
              {diet.text && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <Card className="bg-card border-border">
                    <CardContent className="p-4">
                      <MarkdownBlock text={diet.text} />
                      {diet.streaming && (
                        <motion.span animate={{ opacity: [1, 0] }} transition={{ duration: 0.5, repeat: Infinity }}
                          className="inline-block w-0.5 h-4 bg-primary ml-0.5 align-middle" />
                      )}
                    </CardContent>
                  </Card>

                  {diet.done && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-4">
                      <Button variant="outline" className="w-full h-12 font-bold border-white/20 hover:border-primary/50 hover:bg-primary/5" onClick={() => diet.generate()}>
                        <RefreshCw className="w-4 h-4 mr-2" /> Regenerate Plan
                      </Button>
                    </motion.div>
                  )}
                </motion.div>
              )}

              {/* Error */}
              {diet.error && (
                <Card className="bg-destructive/10 border-destructive/30">
                  <CardContent className="p-4 text-center space-y-3">
                    <p className="text-destructive font-bold text-sm">{diet.error}</p>
                    <Button variant="outline" onClick={() => diet.generate()}>
                      <RefreshCw className="w-4 h-4 mr-2" /> Try Again
                    </Button>
                  </CardContent>
                </Card>
              )}
            </>
          )}

          {/* ── QUICK STATS TAB ── */}
          {activeTab === "quick" && (
            <>
              {staticPlan ? (
                <>
                  {/* Calorie target */}
                  <Card className="bg-card border-border overflow-hidden relative">
                    <div className="absolute inset-0 bg-gradient-to-br from-orange-500/8 to-transparent pointer-events-none" />
                    <CardContent className="p-5 text-center">
                      <Flame className="w-6 h-6 text-orange-400 mx-auto mb-2" />
                      <p className="text-5xl font-black font-mono text-white">{staticPlan.calories.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground uppercase tracking-widest font-bold mt-1">Daily Calories</p>
                    </CardContent>
                  </Card>

                  {/* Macro pills */}
                  <div className="flex gap-3">
                    <MacroPill icon={<Beef className="w-4 h-4" style={{ color: "#ef4444" }} />}    label="Protein" value={`${staticPlan.proteinG}g`} color="#ef4444" />
                    <MacroPill icon={<Wheat className="w-4 h-4" style={{ color: "#f59e0b" }} />}   label="Carbs"   value={`${staticPlan.carbsG}g`}   color="#f59e0b" />
                    <MacroPill icon={<Droplets className="w-4 h-4" style={{ color: "#00d4ff" }} />} label="Fat"     value={`${staticPlan.fatG}g`}     color="#00d4ff" />
                  </div>

                  {/* Split bar */}
                  <Card className="bg-card border-border">
                    <CardContent className="p-4">
                      <p className="text-xs text-muted-foreground uppercase tracking-[0.15em] font-bold mb-3">Macro Split</p>
                      {(() => {
                        const p = staticPlan.proteinG * 4;
                        const c = staticPlan.carbsG * 4;
                        const f = staticPlan.fatG * 9;
                        const total = p + c + f || 1;
                        return (
                          <>
                            <div className="h-3 rounded-full overflow-hidden flex gap-0.5">
                              <div className="h-full bg-red-500 rounded-full" style={{ width: `${(p / total) * 100}%` }} />
                              <div className="h-full bg-amber-500 rounded-full" style={{ width: `${(c / total) * 100}%` }} />
                              <div className="h-full bg-primary rounded-full" style={{ width: `${(f / total) * 100}%` }} />
                            </div>
                            <div className="flex gap-4 mt-2 text-[10px] font-bold text-muted-foreground">
                              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500 inline-block" />Protein {Math.round((p / total) * 100)}%</span>
                              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />Carbs {Math.round((c / total) * 100)}%</span>
                              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-primary inline-block" />Fat {Math.round((f / total) * 100)}%</span>
                            </div>
                          </>
                        );
                      })()}
                    </CardContent>
                  </Card>

                  {/* Meal suggestions */}
                  <div>
                    <p className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-bold mb-3 flex items-center gap-2">
                      <BookOpen className="w-3.5 h-3.5" /> Sample Meal Ideas
                    </p>
                    <div className="space-y-2">
                      {staticPlan.mealSuggestions.map((meal, i) => (
                        <motion.div key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i }}>
                          <Card className="bg-card border-border">
                            <CardContent className="p-3 flex items-center gap-3">
                              <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                                <span className="text-sm font-black text-primary font-mono">{i + 1}</span>
                              </div>
                              <p className="text-sm text-white/90">{meal}</p>
                            </CardContent>
                          </Card>
                        </motion.div>
                      ))}
                    </div>
                  </div>

                  <Button className="w-full h-12 font-bold" onClick={() => { setActiveTab("ai"); if (!diet.text && !diet.streaming) diet.generate(); }}>
                    <Sparkles className="w-4 h-4 mr-2" /> Get Full Indian Meal Plan with AI
                  </Button>

                  <p className="text-[10px] text-muted-foreground text-center pb-2">
                    Values are estimates based on your profile. Consult a nutritionist for personalized advice.
                  </p>
                </>
              ) : (
                <Card className="bg-card border-border border-dashed">
                  <CardContent className="p-8 text-center">
                    <p className="text-sm font-semibold text-white mb-1">No profile found</p>
                    <p className="text-xs text-muted-foreground">Complete onboarding to see your stats.</p>
                  </CardContent>
                </Card>
              )}
            </>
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
