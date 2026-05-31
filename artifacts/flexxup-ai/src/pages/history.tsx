import { useListWorkouts } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Card, CardContent } from "@/components/ui/card";
import { motion } from "framer-motion";
import { CheckCircle, Clock, Dumbbell, Timer, PersonStanding, Layers } from "lucide-react";

const GOAL_LABELS: Record<string, string> = {
  fat_loss: "Shred",
  muscle_gain: "Bulk",
  general: "Conditioning",
};

const TYPE_LABELS: Record<string, string> = {
  full_body: "Full Body",
  lower_body: "Lower Body",
  upper_body: "Upper Body",
};

const TYPE_ICONS: Record<string, React.ReactNode> = {
  full_body: <Layers className="w-4 h-4 text-primary" />,
  lower_body: <PersonStanding className="w-4 h-4 text-orange-400" />,
  upper_body: <Dumbbell className="w-4 h-4 text-accent" />,
};

const EX_TYPE_ICONS: Record<string, string> = {
  squat: "🦵",
  pushup: "💪",
  plank: "⏱",
};

function formatDuration(secs?: number | null) {
  if (!secs) return null;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export default function HistoryPage() {
  const { data: workouts, isLoading } = useListWorkouts();

  if (isLoading) {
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
      <div className="p-4 pt-8 space-y-4">
        <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-xs text-muted-foreground uppercase tracking-[0.2em] font-bold mb-1">All Time</p>
          <h1 className="text-2xl font-black text-white tracking-tight">Training Log</h1>
        </motion.div>

        {(!workouts || workouts.length === 0) && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }}>
            <Card className="bg-card border-border border-dashed mt-8">
              <CardContent className="p-10 text-center">
                <Dumbbell className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                <p className="text-sm font-semibold text-white mb-1">No sessions logged</p>
                <p className="text-xs text-muted-foreground">Your completed workouts will appear here.</p>
              </CardContent>
            </Card>
          </motion.div>
        )}

        <div className="space-y-3">
          {workouts?.map((w, i) => {
            const dur = formatDuration(w.durationSeconds);
            const exList = (w.exercises ?? []) as Array<{
              name: string;
              type?: string;
              completedReps: number;
              sets: number;
              repsPerSet: number;
            }>;

            return (
              <motion.div
                key={w.id}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.04 * i }}
              >
                <Card className="bg-card border-border">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${w.completed ? "bg-accent/10 border border-accent/20" : "bg-muted border border-border"}`}>
                          {w.completed ? (
                            <CheckCircle className="w-4 h-4 text-accent" />
                          ) : (
                            <Clock className="w-4 h-4 text-muted-foreground" />
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-white text-sm">
                              {TYPE_LABELS[w.workoutType] ?? GOAL_LABELS[w.goal] ?? w.goal}
                            </p>
                            {TYPE_ICONS[w.workoutType] && (
                              <span className="opacity-70">{TYPE_ICONS[w.workoutType]}</span>
                            )}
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

                    {/* Exercise summary */}
                    {exList.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-border flex gap-3 flex-wrap">
                        {exList.map((ex) => (
                          <div key={ex.name} className="flex-1 min-w-[60px]">
                            <p className="text-[10px] text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                              <span>{EX_TYPE_ICONS[ex.type ?? "squat"] ?? "🏋️"}</span>
                              {ex.name}
                            </p>
                            <p className="text-xs font-mono font-bold text-white">
                              <span className="text-primary">{ex.completedReps}</span>
                              <span className="text-muted-foreground">/{ex.sets * ex.repsPerSet}{ex.type === "plank" ? "s" : ""}</span>
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      </div>
    </Layout>
  );
}
