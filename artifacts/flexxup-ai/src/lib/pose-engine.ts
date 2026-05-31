// ─── Math Utilities ───────────────────────────────────────────────────────────

export function avg(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

export function calcAngle(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number }
): number {
  const rad =
    Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let deg = Math.abs((rad * 180) / Math.PI);
  if (deg > 180) deg = 360 - deg;
  return deg;
}

/** Average bilateral landmarks (left index, right index) safely */
export function bilateralPoint(
  lm: any[],
  leftIdx: number,
  rightIdx: number
): { x: number; y: number } | null {
  const l = lm[leftIdx];
  const r = lm[rightIdx];
  if (!l && !r) return null;
  if (!l) return { x: r.x, y: r.y };
  if (!r) return { x: l.x, y: l.y };
  return { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 };
}

// ─── Landmark Smoother ────────────────────────────────────────────────────────

interface LMBuffer {
  x: number[];
  y: number[];
}

export class LandmarkSmoother {
  private buffers = new Map<number, LMBuffer>();
  private windowSize: number;

  constructor(windowSize = 6) {
    this.windowSize = windowSize;
  }

  reset() {
    this.buffers.clear();
  }

  smooth(landmarks: any[]): any[] {
    return landmarks.map((lm, idx) => {
      if (!lm) return lm;
      let buf = this.buffers.get(idx);
      if (!buf) {
        buf = { x: [], y: [] };
        this.buffers.set(idx, buf);
      }
      buf.x.push(lm.x);
      if (buf.x.length > this.windowSize) buf.x.shift();
      buf.y.push(lm.y);
      if (buf.y.length > this.windowSize) buf.y.shift();
      return { ...lm, x: avg(buf.x), y: avg(buf.y) };
    });
  }
}

// ─── Confidence Filter ────────────────────────────────────────────────────────

export function filterByConfidence(landmarks: any[], minVisibility = 0.45): any[] {
  return landmarks.map((lm) =>
    lm && (lm.visibility ?? 1) >= minVisibility ? lm : null
  );
}

export function hasVisibleLandmarks(lm: any[], indices: number[], minVis = 0.4): boolean {
  return indices.every((i) => lm[i] && (lm[i].visibility ?? 1) >= minVis);
}

// ─── Calibration System ───────────────────────────────────────────────────────

export interface CalibrationData {
  standingKneeAngle: number;
  uprightTorsoAngle: number;
  shoulderWidth: number;
  valid: boolean;
}

export const DEFAULT_CALIBRATION: CalibrationData = {
  standingKneeAngle: 170,
  uprightTorsoAngle: 170,
  shoulderWidth: 0.18,
  valid: false,
};

export function captureCalibrationFrame(lm: any[]): Partial<CalibrationData> | null {
  if (!hasVisibleLandmarks(lm, [11, 12, 23, 25, 27], 0.4)) return null;

  const lS = lm[11], rS = lm[12];
  const hip = bilateralPoint(lm, 23, 24);
  const knee = bilateralPoint(lm, 25, 26);
  const ankle = bilateralPoint(lm, 27, 28);
  const shoulder = bilateralPoint(lm, 11, 12);

  if (!hip || !knee || !ankle || !shoulder) return null;

  const standingKneeAngle = calcAngle(hip, knee, ankle);
  const uprightTorsoAngle = calcAngle(shoulder, hip, knee);
  const shoulderWidth = Math.abs(lS.x - rS.x);

  return { standingKneeAngle, uprightTorsoAngle, shoulderWidth };
}

export function computeCalibration(frames: (Partial<CalibrationData> | null)[]): CalibrationData {
  const valid = frames.filter((f): f is Partial<CalibrationData> => f !== null);
  if (valid.length < 8) return DEFAULT_CALIBRATION;

  const kneeAngles = valid.map((f) => f.standingKneeAngle!).filter((v) => v != null && v > 120 && v < 190);
  const torsoAngles = valid.map((f) => f.uprightTorsoAngle!).filter((v) => v != null && v > 100);
  const widths = valid.map((f) => f.shoulderWidth!).filter((v) => v != null && v > 0);

  if (kneeAngles.length < 5) return DEFAULT_CALIBRATION;

  return {
    standingKneeAngle: avg(kneeAngles),
    uprightTorsoAngle: avg(torsoAngles),
    shoulderWidth: avg(widths),
    valid: true,
  };
}

// ─── Feedback Controller ──────────────────────────────────────────────────────

export interface FeedbackMsg {
  text: string;
  color: string;
  priority: number;
}

export class FeedbackController {
  private minFrames: number;
  private cooldownMs: number;
  private issueCounts = new Map<string, number>();
  private lastText = "";
  private lastTime = 0;

  constructor(minFrames = 8, cooldownMs = 2500) {
    this.minFrames = minFrames;
    this.cooldownMs = cooldownMs;
  }

  reset() {
    this.issueCounts.clear();
    this.lastText = "";
    this.lastTime = 0;
  }

  track(key: string, active: boolean): boolean {
    const prev = this.issueCounts.get(key) ?? 0;
    const next = active ? prev + 1 : Math.max(0, prev - 2);
    this.issueCounts.set(key, next);
    return next >= this.minFrames;
  }

  select(candidates: FeedbackMsg[]): FeedbackMsg {
    if (candidates.length === 0) {
      return { text: "Ready", color: "#94a3b8", priority: 0 };
    }
    const sorted = [...candidates].sort((a, b) => b.priority - a.priority);
    const best = sorted[0];
    const now = Date.now();

    if (best.text !== this.lastText) {
      this.lastText = best.text;
      this.lastTime = now;
    }
    return best;
  }

  canSpeak(text: string): boolean {
    const now = Date.now();
    if (text !== this.lastText) return true;
    return now - this.lastTime >= this.cooldownMs;
  }
}

// ─── Posture Scorer ───────────────────────────────────────────────────────────

export class PostureScorer {
  private scores: number[] = [];
  private windowSize = 30;

  addFrame(score: number) {
    this.scores.push(Math.max(0, Math.min(100, score)));
    if (this.scores.length > this.windowSize) this.scores.shift();
  }

  get(): number {
    if (this.scores.length === 0) return 100;
    return Math.round(avg(this.scores));
  }

  reset() {
    this.scores = [];
  }
}

// ─── XP / Level System ───────────────────────────────────────────────────────

const XP_KEY = "flexxup_xp_v2";
const LEVEL_THRESHOLDS = [0, 100, 300, 600, 1000, 1500, 2200, 3000, 4200, 5800, 8000];

export interface XPState {
  totalXP: number;
  level: number;
  xpInLevel: number;
  xpToNext: number;
  levelPct: number;
}

function xpStateFrom(total: number): XPState {
  let level = 1;
  for (let i = 1; i < LEVEL_THRESHOLDS.length; i++) {
    if (total >= LEVEL_THRESHOLDS[i]) level = i + 1;
    else break;
  }
  const maxLevel = LEVEL_THRESHOLDS.length;
  if (level >= maxLevel) {
    return { totalXP: total, level: maxLevel, xpInLevel: 0, xpToNext: 0, levelPct: 100 };
  }
  const curr = LEVEL_THRESHOLDS[level - 1];
  const next = LEVEL_THRESHOLDS[level];
  const xpInLevel = total - curr;
  const xpSpan = next - curr;
  const xpToNext = next - total;
  return {
    totalXP: total,
    level,
    xpInLevel,
    xpToNext,
    levelPct: Math.min(100, Math.round((xpInLevel / xpSpan) * 100)),
  };
}

export function getXPState(): XPState {
  try {
    const v = parseInt(localStorage.getItem(XP_KEY) ?? "0", 10);
    return xpStateFrom(isNaN(v) ? 0 : v);
  } catch {
    return xpStateFrom(0);
  }
}

export function awardXP(amount: number): { before: XPState; after: XPState; gained: number } {
  const before = getXPState();
  try {
    const newTotal = before.totalXP + amount;
    localStorage.setItem(XP_KEY, String(newTotal));
    return { before, after: xpStateFrom(newTotal), gained: amount };
  } catch {
    return { before, after: before, gained: 0 };
  }
}

export function calcSessionXP(
  totalReps: number,
  postureScore: number,
  quality: "great" | "ok"
): number {
  const repXP = totalReps * 8;
  const formBonus = postureScore >= 80 ? Math.round(repXP * 0.25) : 0;
  const completionBonus = quality === "great" ? 120 : 60;
  return repXP + formBonus + completionBonus;
}

// ─── Common result types ──────────────────────────────────────────────────────

export interface ExerciseFrameResult {
  rep: boolean;
  feedback: FeedbackMsg[];
  postureScore: number;
}

// ─── Squat Detection ──────────────────────────────────────────────────────────

export interface SquatState {
  isDown: boolean;
  reachedDepth: boolean;
}

export function analyzeSquat(
  lm: any[],
  state: SquatState,
  calibration: CalibrationData,
  feedbackCtrl: FeedbackController
): ExerciseFrameResult & { newState: SquatState } {
  if (!hasVisibleLandmarks(lm, [23, 25, 27], 0.35)) {
    return {
      rep: false, newState: state, postureScore: 85,
      feedback: [{ text: "Move fully into frame", color: "#f59e0b", priority: 10 }],
    };
  }

  const hip = bilateralPoint(lm, 23, 24) ?? { x: lm[23].x, y: lm[23].y };
  const knee = bilateralPoint(lm, 25, 26) ?? { x: lm[25].x, y: lm[25].y };
  const ankle = bilateralPoint(lm, 27, 28) ?? { x: lm[27].x, y: lm[27].y };
  const shoulder = bilateralPoint(lm, 11, 12);

  const kneeAngle = calcAngle(hip, knee, ankle);
  const torsoAngle = shoulder ? calcAngle(shoulder, hip, knee) : calibration.uprightTorsoAngle;

  const lockoutAngle = Math.max(140, calibration.standingKneeAngle - 25);
  const depthAngle = 95;
  const enterAngle = 120;

  let { isDown, reachedDepth } = state;
  let rep = false;

  if (!isDown && kneeAngle < enterAngle) { isDown = true; reachedDepth = false; }
  if (isDown && kneeAngle <= depthAngle) { reachedDepth = true; }
  if (isDown && kneeAngle > lockoutAngle) {
    if (reachedDepth) rep = true;
    isDown = false; reachedDepth = false;
  }

  const leanIssue = shoulder ? feedbackCtrl.track("squat_lean", torsoAngle < 125) : false;
  const shallowIssue = feedbackCtrl.track("squat_shallow", isDown && kneeAngle > 115 && kneeAngle < enterAngle);
  const kneeIssue = feedbackCtrl.track("squat_valgus",
    lm[25] && lm[26] ? Math.abs(lm[25].x - lm[26].x) < calibration.shoulderWidth * 0.25 : false
  );

  let score = 100;
  if (leanIssue) score -= 30;
  if (shallowIssue && isDown) score -= 20;
  if (kneeIssue) score -= 15;

  const msgs: FeedbackMsg[] = [];
  if (!hasVisibleLandmarks(lm, [23, 25, 27], 0.55)) {
    msgs.push({ text: "Position your full body in frame", color: "#f59e0b", priority: 11 });
  } else if (leanIssue) {
    msgs.push({ text: "Chest up — drive through heels", color: "#ef4444", priority: 8 });
  } else if (kneeIssue) {
    msgs.push({ text: "Keep knees aligned with toes", color: "#f59e0b", priority: 7 });
  } else if (shallowIssue) {
    msgs.push({ text: "Drive deeper — break 90°", color: "#f59e0b", priority: 6 });
  } else if (rep) {
    msgs.push({ text: "Excellent rep!", color: "#22c55e", priority: 9 });
  } else if (isDown && reachedDepth) {
    msgs.push({ text: "Great depth!", color: "#22c55e", priority: 4 });
  } else if (isDown) {
    msgs.push({ text: "Deeper — then drive up", color: "#00d4ff", priority: 3 });
  } else {
    msgs.push({ text: "Stand tall — begin squat", color: "#94a3b8", priority: 1 });
  }

  return { rep, newState: { isDown, reachedDepth }, postureScore: score, feedback: msgs };
}

// ─── Push-up Detection ────────────────────────────────────────────────────────

export interface PushupState {
  isDown: boolean;
  reachedDepth: boolean;
}

export function analyzePushup(
  lm: any[],
  state: PushupState,
  feedbackCtrl: FeedbackController
): ExerciseFrameResult & { newState: PushupState } {
  if (!hasVisibleLandmarks(lm, [11, 13, 15], 0.35)) {
    return {
      rep: false, newState: state, postureScore: 85,
      feedback: [{ text: "Get in push-up position", color: "#94a3b8", priority: 5 }],
    };
  }

  const shoulder = bilateralPoint(lm, 11, 12) ?? { x: lm[11].x, y: lm[11].y };
  const elbow = bilateralPoint(lm, 13, 14) ?? { x: lm[13].x, y: lm[13].y };
  const wrist = bilateralPoint(lm, 15, 16) ?? { x: lm[15].x, y: lm[15].y };
  const hip = bilateralPoint(lm, 23, 24);
  const ankle = bilateralPoint(lm, 27, 28);

  const elbowAngle = calcAngle(shoulder, elbow, wrist);
  const bodyAngle = hip && ankle ? calcAngle(shoulder, hip, ankle) : 175;

  let { isDown, reachedDepth } = state;
  let rep = false;

  if (!isDown && elbowAngle < 110) { isDown = true; reachedDepth = false; }
  if (isDown && elbowAngle <= 90) { reachedDepth = true; }
  if (isDown && elbowAngle > 155) {
    if (reachedDepth) rep = true;
    isDown = false; reachedDepth = false;
  }

  const sagging = feedbackCtrl.track("pu_sag", bodyAngle < 158);
  const piked = feedbackCtrl.track("pu_pike", bodyAngle > 195);
  const shallow = feedbackCtrl.track("pu_shallow", isDown && elbowAngle > 115);

  let score = 100;
  if (sagging) score -= 30;
  if (piked) score -= 20;
  if (shallow) score -= 15;

  const msgs: FeedbackMsg[] = [];
  if (sagging) {
    msgs.push({ text: "Tighten core — body straight", color: "#ef4444", priority: 9 });
  } else if (piked) {
    msgs.push({ text: "Lower your hips slightly", color: "#f59e0b", priority: 8 });
  } else if (shallow && isDown) {
    msgs.push({ text: "Go lower — nearly there", color: "#f59e0b", priority: 7 });
  } else if (rep) {
    msgs.push({ text: "Clean rep!", color: "#22c55e", priority: 9 });
  } else if (isDown && reachedDepth) {
    msgs.push({ text: "Full depth — push up!", color: "#22c55e", priority: 4 });
  } else if (isDown) {
    msgs.push({ text: "Lower down controlled", color: "#00d4ff", priority: 3 });
  } else {
    msgs.push({ text: "Ready — lower with control", color: "#94a3b8", priority: 1 });
  }

  return { rep, newState: { isDown, reachedDepth }, postureScore: score, feedback: msgs };
}

// ─── Plank Detection ──────────────────────────────────────────────────────────

export interface PlankFrameResult {
  isHolding: boolean;
  feedback: FeedbackMsg[];
  postureScore: number;
}

export function analyzePlank(
  lm: any[],
  feedbackCtrl: FeedbackController
): PlankFrameResult {
  if (!hasVisibleLandmarks(lm, [11, 23, 27], 0.35)) {
    return {
      isHolding: false, postureScore: 85,
      feedback: [{ text: "Get in plank position", color: "#94a3b8", priority: 5 }],
    };
  }

  const shoulder = bilateralPoint(lm, 11, 12) ?? { x: lm[11].x, y: lm[11].y };
  const hip = bilateralPoint(lm, 23, 24) ?? { x: lm[23].x, y: lm[23].y };
  const ankle = bilateralPoint(lm, 27, 28) ?? { x: lm[27].x, y: lm[27].y };

  const bodyAngle = calcAngle(shoulder, hip, ankle);
  const lineY = shoulder.y + (hip.x - shoulder.x) * ((ankle.y - shoulder.y) / (ankle.x - shoulder.x + 0.001));
  const hipOffset = hip.y - lineY;

  const drooping = feedbackCtrl.track("plank_drop", hipOffset > 0.04);
  const piked = feedbackCtrl.track("plank_pike", hipOffset < -0.05);
  const aligned = !drooping && !piked && bodyAngle >= 155;

  let score = 100;
  if (drooping) score -= 35;
  if (piked) score -= 25;
  if (bodyAngle < 150) score -= 15;

  const msgs: FeedbackMsg[] = [];
  if (drooping) {
    msgs.push({ text: "Lift your hips — squeeze your core", color: "#ef4444", priority: 9 });
  } else if (piked) {
    msgs.push({ text: "Lower your hips to neutral", color: "#f59e0b", priority: 8 });
  } else if (aligned) {
    msgs.push({ text: "Perfect plank — stay strong!", color: "#22c55e", priority: 3 });
  } else {
    msgs.push({ text: "Align shoulder → hip → heel", color: "#94a3b8", priority: 4 });
  }

  return { isHolding: aligned, postureScore: score, feedback: msgs };
}

// ─── Lunge Detection ─────────────────────────────────────────────────────────

export interface LungeState {
  isDown: boolean;
  reachedDepth: boolean;
}

export function analyzeLunge(
  lm: any[],
  state: LungeState,
  feedbackCtrl: FeedbackController
): ExerciseFrameResult & { newState: LungeState } {
  if (!hasVisibleLandmarks(lm, [23, 25, 27], 0.35)) {
    return {
      rep: false, newState: state, postureScore: 85,
      feedback: [{ text: "Step into frame — hips to ankles", color: "#94a3b8", priority: 5 }],
    };
  }

  const lHip = lm[23], rHip = lm[24];
  const lKnee = lm[25], rKnee = lm[26];
  const lAnkle = lm[27], rAnkle = lm[28];

  const leftAngle = lHip && lKnee && lAnkle ? calcAngle(lHip, lKnee, lAnkle) : 180;
  const rightAngle = rHip && rKnee && rAnkle ? calcAngle(rHip, rKnee, rAnkle) : 180;
  const frontAngle = Math.min(leftAngle, rightAngle);

  let { isDown, reachedDepth } = state;
  let rep = false;

  if (!isDown && frontAngle < 120) { isDown = true; reachedDepth = false; }
  if (isDown && frontAngle <= 95) { reachedDepth = true; }
  if (isDown && frontAngle > 150) {
    if (reachedDepth) rep = true;
    isDown = false; reachedDepth = false;
  }

  const shallowIssue = feedbackCtrl.track("lunge_shallow", isDown && frontAngle > 110 && frontAngle < 135);
  const torsoLean = feedbackCtrl.track("lunge_lean",
    lm[11] && lm[23] ? Math.abs(lm[11].x - lm[23].x) > 0.1 : false
  );

  let score = 100;
  if (shallowIssue && isDown) score -= 20;
  if (torsoLean) score -= 15;

  const msgs: FeedbackMsg[] = [];
  if (torsoLean) {
    msgs.push({ text: "Chest up — torso straight", color: "#ef4444", priority: 8 });
  } else if (shallowIssue) {
    msgs.push({ text: "Lower down — back knee near floor", color: "#f59e0b", priority: 7 });
  } else if (rep) {
    msgs.push({ text: "Great lunge!", color: "#22c55e", priority: 9 });
  } else if (isDown && reachedDepth) {
    msgs.push({ text: "Full depth — drive back up!", color: "#22c55e", priority: 4 });
  } else if (isDown) {
    msgs.push({ text: "Lower your back knee", color: "#00d4ff", priority: 3 });
  } else {
    msgs.push({ text: "Step forward — lunge down", color: "#94a3b8", priority: 1 });
  }

  return { rep, newState: { isDown, reachedDepth }, postureScore: score, feedback: msgs };
}

// ─── Bicep Curl Detection ────────────────────────────────────────────────────

export interface CurlState {
  isUp: boolean;
  reachedPeak: boolean;
}

export function analyzeBicepCurl(
  lm: any[],
  state: CurlState,
  feedbackCtrl: FeedbackController
): ExerciseFrameResult & { newState: CurlState } {
  if (!hasVisibleLandmarks(lm, [11, 13, 15], 0.35)) {
    return {
      rep: false, newState: state, postureScore: 85,
      feedback: [{ text: "Show your arms in frame", color: "#94a3b8", priority: 5 }],
    };
  }

  const shoulder = bilateralPoint(lm, 11, 12) ?? { x: lm[11].x, y: lm[11].y };
  const elbow = bilateralPoint(lm, 13, 14) ?? { x: lm[13].x, y: lm[13].y };
  const wrist = bilateralPoint(lm, 15, 16) ?? { x: lm[15].x, y: lm[15].y };

  const elbowAngle = calcAngle(shoulder, elbow, wrist);

  let { isUp, reachedPeak } = state;
  let rep = false;

  if (!isUp && elbowAngle < 100) { isUp = true; reachedPeak = false; }
  if (isUp && elbowAngle <= 55) { reachedPeak = true; }
  if (isUp && elbowAngle > 155) {
    if (reachedPeak) rep = true;
    isUp = false; reachedPeak = false;
  }

  const elbowFlare = feedbackCtrl.track("curl_flare",
    lm[13] && lm[11] ? Math.abs(lm[13].x - lm[11].x) > 0.14 : false
  );
  const incomplete = feedbackCtrl.track("curl_incomplete", isUp && elbowAngle > 90 && !reachedPeak);
  const swinging = feedbackCtrl.track("curl_swing",
    lm[11] && lm[23] ? Math.abs(lm[11].y - lm[23].y) < 0.08 : false
  );

  let score = 100;
  if (elbowFlare) score -= 25;
  if (incomplete) score -= 15;
  if (swinging) score -= 20;

  const msgs: FeedbackMsg[] = [];
  if (swinging) {
    msgs.push({ text: "Don't swing — isolate the bicep", color: "#ef4444", priority: 9 });
  } else if (elbowFlare) {
    msgs.push({ text: "Keep elbows tucked at sides", color: "#ef4444", priority: 8 });
  } else if (incomplete && isUp) {
    msgs.push({ text: "Curl higher — squeeze at top", color: "#f59e0b", priority: 7 });
  } else if (rep) {
    msgs.push({ text: "Perfect curl!", color: "#22c55e", priority: 9 });
  } else if (isUp && reachedPeak) {
    msgs.push({ text: "Squeeze! Now lower slowly", color: "#22c55e", priority: 4 });
  } else if (isUp) {
    msgs.push({ text: "Curl all the way up", color: "#00d4ff", priority: 3 });
  } else {
    msgs.push({ text: "Arms down — ready to curl", color: "#94a3b8", priority: 1 });
  }

  return { rep, newState: { isUp, reachedPeak }, postureScore: score, feedback: msgs };
}

// ─── Shoulder Press Detection ────────────────────────────────────────────────

export interface ShoulderPressState {
  isUp: boolean;
  reachedTop: boolean;
}

export function analyzeShoulderPress(
  lm: any[],
  state: ShoulderPressState,
  feedbackCtrl: FeedbackController
): ExerciseFrameResult & { newState: ShoulderPressState } {
  if (!hasVisibleLandmarks(lm, [11, 13, 15], 0.35)) {
    return {
      rep: false, newState: state, postureScore: 85,
      feedback: [{ text: "Face the camera — arms visible", color: "#94a3b8", priority: 5 }],
    };
  }

  const shoulder = bilateralPoint(lm, 11, 12) ?? { x: lm[11].x, y: lm[11].y };
  const elbow = bilateralPoint(lm, 13, 14) ?? { x: lm[13].x, y: lm[13].y };
  const wrist = bilateralPoint(lm, 15, 16) ?? { x: lm[15].x, y: lm[15].y };

  const elbowAngle = calcAngle(shoulder, elbow, wrist);
  const wristAboveShoulder = wrist.y < shoulder.y - 0.04;

  let { isUp, reachedTop } = state;
  let rep = false;

  // Start position: elbows at ~90°; press up to full extension overhead
  if (!isUp && elbowAngle < 115) { isUp = true; reachedTop = false; }
  if (isUp && elbowAngle > 150 && wristAboveShoulder) { reachedTop = true; }
  if (isUp && reachedTop && elbowAngle < 100) {
    rep = true; isUp = false; reachedTop = false;
  }

  const archedBack = feedbackCtrl.track("press_arch",
    lm[11] && lm[23] ? Math.abs(lm[11].x - lm[23].x) > 0.13 : false
  );
  const notFull = feedbackCtrl.track("press_notfull", isUp && !wristAboveShoulder && elbowAngle > 140);

  let score = 100;
  if (archedBack) score -= 25;
  if (notFull) score -= 15;

  const msgs: FeedbackMsg[] = [];
  if (archedBack) {
    msgs.push({ text: "Neutral spine — don't arch your back", color: "#ef4444", priority: 9 });
  } else if (notFull) {
    msgs.push({ text: "Press all the way overhead", color: "#f59e0b", priority: 7 });
  } else if (rep) {
    msgs.push({ text: "Strong press!", color: "#22c55e", priority: 9 });
  } else if (isUp && reachedTop) {
    msgs.push({ text: "Full lockout — lower controlled", color: "#22c55e", priority: 4 });
  } else if (isUp) {
    msgs.push({ text: "Drive it overhead", color: "#00d4ff", priority: 3 });
  } else {
    msgs.push({ text: "Hands at shoulders — press up", color: "#94a3b8", priority: 1 });
  }

  return { rep, newState: { isUp, reachedTop }, postureScore: score, feedback: msgs };
}

// ─── High Knees Detection ────────────────────────────────────────────────────

export interface HighKneesState {
  lastKnee: "left" | "right" | null;
  prevLeftY: number;
  prevRightY: number;
}

export function analyzeHighKnees(
  lm: any[],
  state: HighKneesState,
  feedbackCtrl: FeedbackController
): ExerciseFrameResult & { newState: HighKneesState } {
  if (!hasVisibleLandmarks(lm, [23, 24, 25, 26], 0.35)) {
    return {
      rep: false, newState: state, postureScore: 85,
      feedback: [{ text: "Stand in frame — full body visible", color: "#94a3b8", priority: 5 }],
    };
  }

  const lHip = lm[23], rHip = lm[24];
  const lKnee = lm[25], rKnee = lm[26];

  const hipY = (lHip.y + rHip.y) / 2;
  // In normalized coords, y increases downward — knee.y < hipY means knee is above hip
  const leftHigh = lKnee ? lKnee.y < hipY - 0.02 : false;
  const rightHigh = rKnee ? rKnee.y < hipY - 0.02 : false;

  let { lastKnee } = state;
  let rep = false;

  if (leftHigh && lastKnee !== "left") {
    lastKnee = "left";
    rep = true;
  } else if (rightHigh && lastKnee !== "right") {
    lastKnee = "right";
    rep = true;
  }

  const lowKnees = feedbackCtrl.track("hk_low", !leftHigh && !rightHigh);
  const score = lowKnees ? 70 : 100;

  const msgs: FeedbackMsg[] = [];
  if (rep) {
    msgs.push({ text: "Keep the pace — drive those knees!", color: "#22c55e", priority: 9 });
  } else if (lowKnees) {
    msgs.push({ text: "Drive knees up to hip height", color: "#f59e0b", priority: 7 });
  } else {
    msgs.push({ text: "Alternate knees — stay fast!", color: "#00d4ff", priority: 3 });
  }

  return { rep, newState: { lastKnee, prevLeftY: lKnee?.y ?? 0, prevRightY: rKnee?.y ?? 0 }, postureScore: score, feedback: msgs };
}

// ─── Jumping Jacks Detection ─────────────────────────────────────────────────

export interface JumpingJackState {
  isOut: boolean;
}

export function analyzeJumpingJack(
  lm: any[],
  state: JumpingJackState,
  feedbackCtrl: FeedbackController
): ExerciseFrameResult & { newState: JumpingJackState } {
  if (!hasVisibleLandmarks(lm, [11, 12, 15, 16], 0.3)) {
    return {
      rep: false, newState: state, postureScore: 85,
      feedback: [{ text: "Show full body in frame", color: "#94a3b8", priority: 5 }],
    };
  }

  const lShoulder = lm[11], rShoulder = lm[12];
  const lWrist = lm[15], rWrist = lm[16];
  const lAnkle = lm[27], rAnkle = lm[28];

  const shoulderWidth = Math.abs(lShoulder.x - rShoulder.x);
  const wristWidth = lWrist && rWrist ? Math.abs(lWrist.x - rWrist.x) : 0;
  const armsOut = wristWidth > shoulderWidth * 1.5;

  const ankleWidth = lAnkle && rAnkle ? Math.abs(lAnkle.x - rAnkle.x) : 0;
  const legsOut = ankleWidth > shoulderWidth * 1.1;

  const outPhase = armsOut && legsOut;
  const inPhase = !armsOut && !legsOut;

  let { isOut } = state;
  let rep = false;

  if (!isOut && outPhase) { isOut = true; }
  if (isOut && inPhase) { rep = true; isOut = false; }

  const halfRep = feedbackCtrl.track("jj_half", isOut && !legsOut && armsOut);
  const score = halfRep ? 80 : 100;

  const msgs: FeedbackMsg[] = [];
  if (rep) {
    msgs.push({ text: "Yes! Keep it up!", color: "#22c55e", priority: 9 });
  } else if (halfRep) {
    msgs.push({ text: "Jump feet wide too!", color: "#f59e0b", priority: 7 });
  } else if (isOut) {
    msgs.push({ text: "Arms down and together!", color: "#00d4ff", priority: 3 });
  } else {
    msgs.push({ text: "Jump out — arms and legs wide!", color: "#94a3b8", priority: 1 });
  }

  return { rep, newState: { isOut }, postureScore: score, feedback: msgs };
}

// ─── Mountain Climber Detection ──────────────────────────────────────────────

export interface MountainClimberState {
  lastKnee: "left" | "right" | null;
}

export function analyzeMountainClimber(
  lm: any[],
  state: MountainClimberState,
  feedbackCtrl: FeedbackController
): ExerciseFrameResult & { newState: MountainClimberState } {
  if (!hasVisibleLandmarks(lm, [11, 23, 25, 26], 0.35)) {
    return {
      rep: false, newState: state, postureScore: 85,
      feedback: [{ text: "Get in plank — full body in frame", color: "#94a3b8", priority: 5 }],
    };
  }

  const shoulder = bilateralPoint(lm, 11, 12) ?? { x: lm[11].x, y: lm[11].y };
  const hip = bilateralPoint(lm, 23, 24) ?? { x: lm[23].x, y: lm[23].y };
  const ankle = bilateralPoint(lm, 27, 28) ?? { x: lm[27].x, y: lm[27].y };

  const lKnee = lm[25], rKnee = lm[26];

  const bodyAngle = calcAngle(shoulder, hip, ankle);
  const inPlank = bodyAngle >= 135;

  const leftDriving = lKnee ? lKnee.y < hip.y - 0.02 : false;
  const rightDriving = rKnee ? rKnee.y < hip.y - 0.02 : false;

  let { lastKnee } = state;
  let rep = false;

  if (leftDriving && lastKnee !== "left") {
    lastKnee = "left";
    if (inPlank) rep = true;
  } else if (rightDriving && lastKnee !== "right") {
    lastKnee = "right";
    if (inPlank) rep = true;
  }

  const hipDrop = feedbackCtrl.track("mc_drop", inPlank && bodyAngle < 150);
  const notInPlank = feedbackCtrl.track("mc_noplank", !inPlank);

  let score = 100;
  if (hipDrop) score -= 25;
  if (notInPlank) score -= 30;

  const msgs: FeedbackMsg[] = [];
  if (notInPlank) {
    msgs.push({ text: "Get in plank position first", color: "#f59e0b", priority: 8 });
  } else if (hipDrop) {
    msgs.push({ text: "Hips level — squeeze your core", color: "#ef4444", priority: 8 });
  } else if (rep) {
    msgs.push({ text: "Faster! Drive those knees!", color: "#22c55e", priority: 9 });
  } else {
    msgs.push({ text: "Alternate knees to chest", color: "#00d4ff", priority: 3 });
  }

  return { rep, newState: { lastKnee }, postureScore: score, feedback: msgs };
}

// ─── Glute Bridge Detection ──────────────────────────────────────────────────

export interface GluteBridgeState {
  isUp: boolean;
  reachedTop: boolean;
}

export function analyzeGluteBridge(
  lm: any[],
  state: GluteBridgeState,
  feedbackCtrl: FeedbackController
): ExerciseFrameResult & { newState: GluteBridgeState } {
  if (!hasVisibleLandmarks(lm, [11, 23, 25], 0.35)) {
    return {
      rep: false, newState: state, postureScore: 85,
      feedback: [{ text: "Lie on back — side view needed", color: "#94a3b8", priority: 5 }],
    };
  }

  const shoulder = bilateralPoint(lm, 11, 12) ?? { x: lm[11].x, y: lm[11].y };
  const hip = bilateralPoint(lm, 23, 24) ?? { x: lm[23].x, y: lm[23].y };
  const knee = bilateralPoint(lm, 25, 26) ?? { x: lm[25].x, y: lm[25].y };

  const hipAngle = calcAngle(shoulder, hip, knee);

  let { isUp, reachedTop } = state;
  let rep = false;

  if (!isUp && hipAngle < 140) { isUp = true; reachedTop = false; }
  if (isUp && hipAngle >= 160) { reachedTop = true; }
  if (isUp && reachedTop && hipAngle < 130) {
    rep = true; isUp = false; reachedTop = false;
  }

  const dropIssue = feedbackCtrl.track("gb_drop", isUp && hipAngle < 145 && !reachedTop);
  const score = dropIssue ? 70 : 100;

  const msgs: FeedbackMsg[] = [];
  if (rep) {
    msgs.push({ text: "Excellent bridge!", color: "#22c55e", priority: 9 });
  } else if (dropIssue) {
    msgs.push({ text: "Squeeze glutes — push hips higher", color: "#f59e0b", priority: 7 });
  } else if (isUp && reachedTop) {
    msgs.push({ text: "Hold — squeeze glutes hard!", color: "#22c55e", priority: 4 });
  } else if (isUp) {
    msgs.push({ text: "Drive hips up to the ceiling", color: "#00d4ff", priority: 3 });
  } else {
    msgs.push({ text: "Feet flat — drive hips up", color: "#94a3b8", priority: 1 });
  }

  return { rep, newState: { isUp, reachedTop }, postureScore: score, feedback: msgs };
}

// ─── Audio ────────────────────────────────────────────────────────────────────

let _lastSpokenText = "";
let _lastSpeakTime = 0;

export function speakFeedback(text: string, enabled: boolean, force = false) {
  if (!enabled || !("speechSynthesis" in window)) return;
  const now = Date.now();
  if (!force && text === _lastSpokenText && now - _lastSpeakTime < 3000) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.05;
  u.pitch = 1.0;
  u.volume = 0.9;
  window.speechSynthesis.speak(u);
  _lastSpokenText = text;
  _lastSpeakTime = now;
}

export function resetSpeech() {
  _lastSpokenText = "";
  _lastSpeakTime = 0;
  try { window.speechSynthesis?.cancel(); } catch {}
}

// ─── Rep debounce by exercise type ───────────────────────────────────────────

export function repDebounceMs(exerciseType: string): number {
  switch (exerciseType) {
    case "squat": return 1200;
    case "lunge": return 1200;
    case "shoulder_press": return 900;
    case "bicep_curl": return 700;
    case "pushup": return 700;
    case "glute_bridge": return 1000;
    case "high_knees": return 350;
    case "mountain_climber": return 400;
    case "jumping_jack": return 550;
    default: return 700;
  }
}
