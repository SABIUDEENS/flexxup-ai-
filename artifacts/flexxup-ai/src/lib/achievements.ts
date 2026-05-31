// ─── Achievement Definitions ──────────────────────────────────────────────────

export type AchievementRarity = "common" | "rare" | "epic" | "legendary";

export interface Achievement {
  id: string;
  title: string;
  desc: string;
  icon: string;
  xp: number;
  rarity: AchievementRarity;
}

export const ALL_ACHIEVEMENTS: Achievement[] = [
  { id: "first_blood",    title: "First Session",      desc: "Complete your first workout",         icon: "🎯", xp: 50,   rarity: "common"    },
  { id: "centurion",      title: "Centurion",          desc: "Reach 100 total reps",                icon: "💯", xp: 100,  rarity: "common"    },
  { id: "iron_will",      title: "Iron Will",          desc: "Reach 500 total reps",                icon: "🏋️", xp: 200,  rarity: "rare"      },
  { id: "beast_mode",     title: "Beast Mode",         desc: "Reach 1,000 total reps",             icon: "⚡", xp: 500,  rarity: "rare"      },
  { id: "unstoppable",    title: "Unstoppable",        desc: "Reach 5,000 total reps",             icon: "🔥", xp: 1000, rarity: "epic"      },
  { id: "legend",         title: "Legend",             desc: "Reach 10,000 total reps",            icon: "🌟", xp: 2500, rarity: "legendary" },
  { id: "perfect_form",   title: "Flawless",           desc: "Form score 90+ on a full session",   icon: "✨", xp: 150,  rarity: "rare"      },
  { id: "streak_3",       title: "On a Roll",          desc: "3-day workout streak",                icon: "📅", xp: 75,   rarity: "common"    },
  { id: "streak_7",       title: "Weekday Warrior",    desc: "7-day workout streak",                icon: "🗓️", xp: 200,  rarity: "rare"      },
  { id: "streak_30",      title: "Monthly Legend",     desc: "30-day workout streak",               icon: "🏆", xp: 1000, rarity: "legendary" },
  { id: "ten_sessions",   title: "Regular",            desc: "10 workouts completed",               icon: "🎖️", xp: 100,  rarity: "common"    },
  { id: "fifty_sessions", title: "Dedicated",          desc: "50 workouts completed",               icon: "💪", xp: 500,  rarity: "epic"      },
  { id: "level_5",        title: "Rising Star",        desc: "Reach Level 5",                       icon: "⭐", xp: 0,    rarity: "rare"      },
  { id: "level_10",       title: "Elite Athlete",      desc: "Reach Level 10",                      icon: "👑", xp: 0,    rarity: "legendary" },
  { id: "rep_streak_10",  title: "On Fire",            desc: "10 reps in a row — no form breaks",   icon: "🔥", xp: 50,   rarity: "common"    },
];

// ─── Persistence ──────────────────────────────────────────────────────────────

const ACH_KEY = "flexxup_achievements_v2";

export function getUnlockedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(ACH_KEY);
    return new Set<string>(raw ? JSON.parse(raw) : []);
  } catch { return new Set(); }
}

function saveUnlocked(ids: Set<string>) {
  try { localStorage.setItem(ACH_KEY, JSON.stringify([...ids])); } catch {}
}

// ─── Check & Unlock ───────────────────────────────────────────────────────────

export interface AchievementCheckInput {
  totalReps: number;
  completedWorkouts: number;
  currentStreak: number;
  xpLevel: number;
  sessionFormScore?: number;
  repStreakMax?: number;
}

export function checkAndUnlock(input: AchievementCheckInput): Achievement[] {
  const unlocked = getUnlockedIds();
  const newlyUnlocked: Achievement[] = [];

  const conditions: Record<string, boolean> = {
    first_blood:    input.completedWorkouts >= 1,
    centurion:      input.totalReps >= 100,
    iron_will:      input.totalReps >= 500,
    beast_mode:     input.totalReps >= 1000,
    unstoppable:    input.totalReps >= 5000,
    legend:         input.totalReps >= 10000,
    perfect_form:   (input.sessionFormScore ?? 0) >= 90,
    streak_3:       input.currentStreak >= 3,
    streak_7:       input.currentStreak >= 7,
    streak_30:      input.currentStreak >= 30,
    ten_sessions:   input.completedWorkouts >= 10,
    fifty_sessions: input.completedWorkouts >= 50,
    level_5:        input.xpLevel >= 5,
    level_10:       input.xpLevel >= 10,
    rep_streak_10:  (input.repStreakMax ?? 0) >= 10,
  };

  for (const ach of ALL_ACHIEVEMENTS) {
    if (!unlocked.has(ach.id) && conditions[ach.id]) {
      unlocked.add(ach.id);
      newlyUnlocked.push(ach);
    }
  }

  if (newlyUnlocked.length > 0) saveUnlocked(unlocked);
  return newlyUnlocked;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export const RARITY_COLORS: Record<AchievementRarity, string> = {
  common:    "#64748b",
  rare:      "#00d4ff",
  epic:      "#a855f7",
  legendary: "#f59e0b",
};

export const RARITY_BG: Record<AchievementRarity, string> = {
  common:    "bg-slate-500/10 border-slate-500/20",
  rare:      "bg-primary/10 border-primary/30",
  epic:      "bg-purple-500/10 border-purple-500/30",
  legendary: "bg-amber-500/10 border-amber-500/30",
};

export function getAchievementById(id: string): Achievement | undefined {
  return ALL_ACHIEVEMENTS.find((a) => a.id === id);
}
