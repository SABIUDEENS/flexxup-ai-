import { useEffect, useRef, useState, useCallback } from "react";
import { useLocation, useSearch } from "wouter";
import {
  useUpdateWorkout,
  useGetWorkout,
  useGetProgressSummary,
  getListWorkoutsQueryKey,
  getGetProgressSummaryQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import {
  Camera, CameraOff, ChevronLeft, CheckCircle,
  AlertTriangle, Star, Clock, Dumbbell,
  Volume2, VolumeX, FlipHorizontal, Zap,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

import {
  LandmarkSmoother, FeedbackController, PostureScorer,
  filterByConfidence, captureCalibrationFrame, computeCalibration,
  analyzeSquat, analyzePushup, analyzePlank,
  analyzeLunge, analyzeBicepCurl, analyzeShoulderPress,
  analyzeHighKnees, analyzeJumpingJack, analyzeMountainClimber, analyzeGluteBridge,
  speakFeedback, resetSpeech, repDebounceMs,
  awardXP, calcSessionXP, getXPState,
  type CalibrationData, type SquatState, type PushupState,
  type LungeState, type CurlState, type ShoulderPressState,
  type HighKneesState, type JumpingJackState, type MountainClimberState, type GluteBridgeState,
  type XPState,
  DEFAULT_CALIBRATION,
} from "@/lib/pose-engine";

import {
  checkAndUnlock, type Achievement,
  RARITY_COLORS,
} from "@/lib/achievements";

// ─── Types ────────────────────────────────────────────────────────────────────

type PL = any;
type WorkoutPhase = "idle" | "calibrating" | "active" | "rest" | "finished";

interface Exercise {
  name: string;
  type: string;
  sets: number;
  repsPerSet: number;
  completedSets: number;
  completedReps: number;
}

interface WorkoutState {
  workoutId: number;
  exerciseIdx: number;
  currentSet: number;
  repCount: number;
  exercises: Exercise[];
}

interface ExerciseSummary {
  name: string;
  type: string;
  targetReps: number;
  completedReps: number;
  sets: number;
}

// ─── Persistence ──────────────────────────────────────────────────────────────

const LS_KEY = "flexxup_workout_state";
const VOICE_KEY = "flexxup_voice";
const MIRROR_KEY = "flexxup_mirror";
const BEST_FORM_KEY = "flexxup_best_form";

function saveWS(s: WorkoutState) { try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch {} }
function loadWS(id: number): WorkoutState | null {
  try {
    const p: WorkoutState = JSON.parse(localStorage.getItem(LS_KEY) ?? "null");
    return p?.workoutId === id ? p : null;
  } catch { return null; }
}
function clearWS() { try { localStorage.removeItem(LS_KEY); } catch {} }
function getSetting(key: string, def: boolean) {
  try { const v = localStorage.getItem(key); return v === null ? def : v === "true"; } catch { return def; }
}
function setSetting(key: string, val: boolean) { try { localStorage.setItem(key, String(val)); } catch {} }
function getBestForm() { try { return parseInt(localStorage.getItem(BEST_FORM_KEY) ?? "0", 10); } catch { return 0; } }
function setBestForm(v: number) { try { if (v > getBestForm()) localStorage.setItem(BEST_FORM_KEY, String(v)); } catch {} }

const CALIBRATION_SECS = 3;

// ─── Component ────────────────────────────────────────────────────────────────

export default function TrackerPage() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const queryClient = useQueryClient();
  const workoutId = parseInt(new URLSearchParams(search).get("id") ?? "0", 10);

  const { data: workout } = useGetWorkout(workoutId, { query: { enabled: !!workoutId } });
  const { data: progressSummary } = useGetProgressSummary();
  const updateWorkout = useUpdateWorkout();

  // ── MediaPipe refs ──
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const poseLandmarkerRef = useRef<PL>(null);
  const drawUtilsRef = useRef<PL>(null);
  const animFrameRef = useRef<number>(0);
  const streamRef = useRef<MediaStream | null>(null);

  // ── Engine refs ──
  const smootherRef = useRef(new LandmarkSmoother(6));
  const feedbackCtrlRef = useRef(new FeedbackController(8, 2500));
  const postureScoreRef = useRef(new PostureScorer());

  // ── Exercise state refs ──
  const squatStateRef = useRef<SquatState>({ isDown: false, reachedDepth: false });
  const pushupStateRef = useRef<PushupState>({ isDown: false, reachedDepth: false });
  const lungeStateRef = useRef<LungeState>({ isDown: false, reachedDepth: false });
  const curlStateRef = useRef<CurlState>({ isUp: false, reachedPeak: false });
  const shoulderPressStateRef = useRef<ShoulderPressState>({ isUp: false, reachedTop: false });
  const highKneesStateRef = useRef<HighKneesState>({ lastKnee: null, prevLeftY: 0, prevRightY: 0 });
  const jumpingJackStateRef = useRef<JumpingJackState>({ isOut: false });
  const mountainClimberStateRef = useRef<MountainClimberState>({ lastKnee: null });
  const gluteBridgeStateRef = useRef<GluteBridgeState>({ isUp: false, reachedTop: false });
  const lastRepTimeRef = useRef(0);
  const repCountRef = useRef(0);
  const plankSecRef = useRef(0);
  const plankTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const plankHoldingRef = useRef(false);

  // ── Streak & energy refs ──
  const repStreakRef = useRef(0);      // consecutive reps in this set
  const maxRepStreakRef = useRef(0);   // session best streak
  const energyRef = useRef(0);         // 0-100 intensity
  const energyDecayRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Session refs ──
  const sessionStartRef = useRef<number>(0);
  const phaseRef = useRef<WorkoutPhase>("idle");
  const calibrationFramesRef = useRef<(ReturnType<typeof captureCalibrationFrame>)[]>([]);
  const calibrationRef = useRef<CalibrationData>(DEFAULT_CALIBRATION);
  const voiceEnabledRef = useRef(getSetting(VOICE_KEY, true));
  const avgPostureScoreRef = useRef(100);

  // ── React state ──
  const [phase, setPhase] = useState<WorkoutPhase>("idle");
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState({ text: "Ready — stand in frame", color: "#94a3b8" });
  const [restSeconds, setRestSeconds] = useState(0);
  const [calibCountdown, setCalibCountdown] = useState(CALIBRATION_SECS);
  const [postureScore, setPostureScore] = useState(100);

  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [currentExerciseIdx, setCurrentExerciseIdx] = useState(0);
  const [currentSet, setCurrentSet] = useState(1);
  const [repCount, setRepCount] = useState(0);
  const [plankSecs, setPlankSecs] = useState(0);

  const [voiceOn, setVoiceOn] = useState(getSetting(VOICE_KEY, true));
  const [mirrorOn, setMirrorOn] = useState(getSetting(MIRROR_KEY, true));

  // Streak & energy display state
  const [repStreak, setRepStreak] = useState(0);
  const [energy, setEnergy] = useState(0);

  // Achievement toast queue
  const [achievementToast, setAchievementToast] = useState<Achievement | null>(null);
  const toastQueueRef = useRef<Achievement[]>([]);

  const [summaryData, setSummaryData] = useState<{
    exercises: ExerciseSummary[];
    durationSecs: number;
    quality: "great" | "ok";
    xp: XPState;
    xpGained: number;
    newAchievements: Achievement[];
  } | null>(null);

  useEffect(() => { phaseRef.current = phase; }, [phase]);

  // ── Achievement toast pump ────────────────────────────────────────────────

  function showNextToast() {
    if (toastQueueRef.current.length === 0) { setAchievementToast(null); return; }
    const next = toastQueueRef.current.shift()!;
    setAchievementToast(next);
    setTimeout(showNextToast, 3500);
  }

  function queueAchievements(achs: Achievement[]) {
    if (achs.length === 0) return;
    toastQueueRef.current.push(...achs);
    if (!achievementToast) showNextToast();
  }

  // ── Load workout ──────────────────────────────────────────────────────────

  useEffect(() => {
    if (!workout?.exercises) return;
    const saved = loadWS(workoutId);
    if (saved) {
      setExercises(saved.exercises);
      setCurrentExerciseIdx(saved.exerciseIdx);
      setCurrentSet(saved.currentSet);
      repCountRef.current = saved.repCount;
      setRepCount(saved.repCount);
      setFeedback({ text: "Session restored — continue!", color: "#00d4ff" });
    } else {
      setExercises(workout.exercises as Exercise[]);
    }
  }, [workout]);

  const currentExercise = exercises[currentExerciseIdx];
  const isPlank = currentExercise?.type === "plank";

  // ── Persist workout state ─────────────────────────────────────────────────

  useEffect(() => {
    if (exercises.length > 0) {
      saveWS({ workoutId, exerciseIdx: currentExerciseIdx, currentSet, repCount, exercises });
    }
  }, [repCount, currentSet, currentExerciseIdx, exercises]);

  // ── Reset engine when exercise changes ────────────────────────────────────

  useEffect(() => {
    smootherRef.current.reset();
    feedbackCtrlRef.current.reset();
    postureScoreRef.current.reset();
    squatStateRef.current = { isDown: false, reachedDepth: false };
    pushupStateRef.current = { isDown: false, reachedDepth: false };
    lungeStateRef.current = { isDown: false, reachedDepth: false };
    curlStateRef.current = { isUp: false, reachedPeak: false };
    shoulderPressStateRef.current = { isUp: false, reachedTop: false };
    highKneesStateRef.current = { lastKnee: null, prevLeftY: 0, prevRightY: 0 };
    jumpingJackStateRef.current = { isOut: false };
    mountainClimberStateRef.current = { lastKnee: null };
    gluteBridgeStateRef.current = { isUp: false, reachedTop: false };
    plankSecRef.current = 0;
    lastRepTimeRef.current = 0;
    repStreakRef.current = 0;
    setRepStreak(0);
    resetSpeech();
  }, [currentExerciseIdx]);

  // ── Energy decay during active phase ─────────────────────────────────────

  useEffect(() => {
    if (phase !== "active") {
      if (energyDecayRef.current) { clearInterval(energyDecayRef.current); energyDecayRef.current = null; }
      return;
    }
    energyDecayRef.current = setInterval(() => {
      energyRef.current = Math.max(0, energyRef.current - 1);
      setEnergy(energyRef.current);
    }, 300);
    return () => { if (energyDecayRef.current) { clearInterval(energyDecayRef.current); energyDecayRef.current = null; } };
  }, [phase]);

  // ── Toggles ───────────────────────────────────────────────────────────────

  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    voiceEnabledRef.current = next;
    setSetting(VOICE_KEY, next);
  };

  const toggleMirror = () => setMirrorOn((v) => { const n = !v; setSetting(MIRROR_KEY, n); return n; });

  // ── Camera start / stop ───────────────────────────────────────────────────

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(animFrameRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (plankTimerRef.current) { clearInterval(plankTimerRef.current); plankTimerRef.current = null; }
    if (phaseRef.current === "active" || phaseRef.current === "calibrating") setPhase("idle");
  }, []);

  const startCamera = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    calibrationFramesRef.current = [];
    setCalibCountdown(CALIBRATION_SECS);
    repStreakRef.current = 0; maxRepStreakRef.current = 0;
    energyRef.current = 0; setEnergy(0); setRepStreak(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      if (!poseLandmarkerRef.current) {
        const { PoseLandmarker, FilesetResolver, DrawingUtils } = await import("@mediapipe/tasks-vision");
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
        );
        poseLandmarkerRef.current = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numPoses: 1,
        });
        drawUtilsRef.current = DrawingUtils;
      }

      setIsLoading(false);
      setPhase("calibrating");

      let countdown = CALIBRATION_SECS;
      const countInterval = setInterval(() => {
        countdown -= 1;
        setCalibCountdown(countdown);
        if (countdown <= 0) clearInterval(countInterval);
      }, 1000);

    } catch (err: any) {
      const msg = String(err.message ?? "Camera error");
      if (msg.toLowerCase().includes("permission") || msg.toLowerCase().includes("denied")) {
        setLoadError("Camera permission denied. Please allow camera access in your browser.");
      } else if (msg.toLowerCase().includes("not found") || msg.toLowerCase().includes("device")) {
        setLoadError("No camera found. Please connect a camera and try again.");
      } else {
        setLoadError(msg);
      }
      setIsLoading(false);
    }
  }, []);

  // ── Detection loop ────────────────────────────────────────────────────────

  useEffect(() => {
    if (phase !== "calibrating" && phase !== "active") return;

    const loop = (ts: number) => {
      if (!videoRef.current || !canvasRef.current || !poseLandmarkerRef.current) {
        animFrameRef.current = requestAnimationFrame(loop); return;
      }
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video.readyState < 2) { animFrameRef.current = requestAnimationFrame(loop); return; }

      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      if (!ctx) { animFrameRef.current = requestAnimationFrame(loop); return; }

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const result = poseLandmarkerRef.current.detectForVideo(video, ts);

      if (result.landmarks?.length > 0) {
        const raw = result.landmarks[0];
        const smoothed = smootherRef.current.smooth(raw);
        const lm = filterByConfidence(smoothed, 0.4);

        if (drawUtilsRef.current) {
          const du = new drawUtilsRef.current(ctx);
          du.drawConnectors(raw, poseLandmarkerRef.current.constructor.POSE_CONNECTIONS ?? [], { color: "#00d4ff55", lineWidth: 2 });
          du.drawLandmarks(raw, { color: "#ffffff99", lineWidth: 1, radius: 3 });
        }

        // ── Calibration phase ─────────────────────────────────────────────
        if (phase === "calibrating") {
          calibrationFramesRef.current.push(captureCalibrationFrame(lm));
          setFeedback({ text: "Stand naturally — calibrating…", color: "#00d4ff" });
          if (calibrationFramesRef.current.length >= CALIBRATION_SECS * 20) {
            calibrationRef.current = computeCalibration(calibrationFramesRef.current);
            if (sessionStartRef.current === 0) sessionStartRef.current = Date.now();
            setPhase("active");
            setFeedback({ text: calibrationRef.current.valid ? "Calibrated — let's go!" : "Ready — begin!", color: "#22c55e" });
            speakFeedback(calibrationRef.current.valid ? "Calibrated. Let's go!" : "Ready. Begin!", voiceEnabledRef.current, true);
          }
          animFrameRef.current = requestAnimationFrame(loop); return;
        }

        // ── Active detection ──────────────────────────────────────────────
        const exType = currentExercise?.type ?? "squat";
        let fbMsg = { text: "Ready", color: "#94a3b8" };
        let pScore = 100;

        if (exType === "squat") {
          const res = analyzeSquat(lm, squatStateRef.current, calibrationRef.current, feedbackCtrlRef.current);
          squatStateRef.current = res.newState;
          const fb = feedbackCtrlRef.current.select(res.feedback);
          fbMsg = { text: fb.text, color: fb.color };
          pScore = res.postureScore;
          if (pScore < 55) { repStreakRef.current = 0; setRepStreak(0); }
          if (res.rep) handleRep(fb.text);

        } else if (exType === "pushup") {
          const res = analyzePushup(lm, pushupStateRef.current, feedbackCtrlRef.current);
          pushupStateRef.current = res.newState;
          const fb = feedbackCtrlRef.current.select(res.feedback);
          fbMsg = { text: fb.text, color: fb.color };
          pScore = res.postureScore;
          if (pScore < 55) { repStreakRef.current = 0; setRepStreak(0); }
          if (res.rep) handleRep(fb.text);

        } else if (exType === "plank") {
          const res = analyzePlank(lm, feedbackCtrlRef.current);
          const fb = feedbackCtrlRef.current.select(res.feedback);
          fbMsg = { text: fb.text, color: fb.color };
          pScore = res.postureScore;
          plankHoldingRef.current = res.isHolding;

        } else if (exType === "lunge") {
          const res = analyzeLunge(lm, lungeStateRef.current, feedbackCtrlRef.current);
          lungeStateRef.current = res.newState;
          const fb = feedbackCtrlRef.current.select(res.feedback);
          fbMsg = { text: fb.text, color: fb.color };
          pScore = res.postureScore;
          if (pScore < 55) { repStreakRef.current = 0; setRepStreak(0); }
          if (res.rep) handleRep(fb.text);

        } else if (exType === "bicep_curl") {
          const res = analyzeBicepCurl(lm, curlStateRef.current, feedbackCtrlRef.current);
          curlStateRef.current = res.newState;
          const fb = feedbackCtrlRef.current.select(res.feedback);
          fbMsg = { text: fb.text, color: fb.color };
          pScore = res.postureScore;
          if (pScore < 55) { repStreakRef.current = 0; setRepStreak(0); }
          if (res.rep) handleRep(fb.text);

        } else if (exType === "shoulder_press") {
          const res = analyzeShoulderPress(lm, shoulderPressStateRef.current, feedbackCtrlRef.current);
          shoulderPressStateRef.current = res.newState;
          const fb = feedbackCtrlRef.current.select(res.feedback);
          fbMsg = { text: fb.text, color: fb.color };
          pScore = res.postureScore;
          if (pScore < 55) { repStreakRef.current = 0; setRepStreak(0); }
          if (res.rep) handleRep(fb.text);

        } else if (exType === "high_knees") {
          const res = analyzeHighKnees(lm, highKneesStateRef.current, feedbackCtrlRef.current);
          highKneesStateRef.current = res.newState;
          const fb = feedbackCtrlRef.current.select(res.feedback);
          fbMsg = { text: fb.text, color: fb.color };
          pScore = res.postureScore;
          if (res.rep) handleRep(fb.text);

        } else if (exType === "jumping_jack") {
          const res = analyzeJumpingJack(lm, jumpingJackStateRef.current, feedbackCtrlRef.current);
          jumpingJackStateRef.current = res.newState;
          const fb = feedbackCtrlRef.current.select(res.feedback);
          fbMsg = { text: fb.text, color: fb.color };
          pScore = res.postureScore;
          if (res.rep) handleRep(fb.text);

        } else if (exType === "mountain_climber") {
          const res = analyzeMountainClimber(lm, mountainClimberStateRef.current, feedbackCtrlRef.current);
          mountainClimberStateRef.current = res.newState;
          const fb = feedbackCtrlRef.current.select(res.feedback);
          fbMsg = { text: fb.text, color: fb.color };
          pScore = res.postureScore;
          if (pScore < 55) { repStreakRef.current = 0; setRepStreak(0); }
          if (res.rep) handleRep(fb.text);

        } else if (exType === "glute_bridge") {
          const res = analyzeGluteBridge(lm, gluteBridgeStateRef.current, feedbackCtrlRef.current);
          gluteBridgeStateRef.current = res.newState;
          const fb = feedbackCtrlRef.current.select(res.feedback);
          fbMsg = { text: fb.text, color: fb.color };
          pScore = res.postureScore;
          if (pScore < 55) { repStreakRef.current = 0; setRepStreak(0); }
          if (res.rep) handleRep(fb.text);
        }

        postureScoreRef.current.addFrame(pScore);
        const cur = postureScoreRef.current.get();
        avgPostureScoreRef.current = cur;
        setPostureScore(cur);
        setFeedback(fbMsg);
        speakFeedback(fbMsg.text, voiceEnabledRef.current);

      } else {
        plankHoldingRef.current = false;
        setFeedback({ text: "Move fully into frame", color: "#f59e0b" });
      }

      animFrameRef.current = requestAnimationFrame(loop);
    };

    animFrameRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animFrameRef.current);
  }, [phase, currentExercise?.type]);

  // ── Plank hold timer ──────────────────────────────────────────────────────

  useEffect(() => {
    if (phase !== "active" || !isPlank) {
      if (plankTimerRef.current) { clearInterval(plankTimerRef.current); plankTimerRef.current = null; }
      return;
    }
    plankTimerRef.current = setInterval(() => {
      if (!plankHoldingRef.current) return;
      plankSecRef.current += 1;
      setPlankSecs(plankSecRef.current);
      setRepCount(plankSecRef.current);
      repCountRef.current = plankSecRef.current;
      // Energy for plank too
      energyRef.current = Math.min(100, energyRef.current + 3);
      setEnergy(energyRef.current);
    }, 1000);
    return () => { if (plankTimerRef.current) { clearInterval(plankTimerRef.current); plankTimerRef.current = null; } };
  }, [phase, isPlank, currentExerciseIdx]);

  // ── Rep handler ───────────────────────────────────────────────────────────

  function handleRep(feedbackText: string) {
    const now = Date.now();
    const minMs = repDebounceMs(currentExercise?.type ?? "squat");
    if (now - lastRepTimeRef.current < minMs) return;
    lastRepTimeRef.current = now;

    repCountRef.current += 1;
    setRepCount(repCountRef.current);

    // Streak
    repStreakRef.current += 1;
    if (repStreakRef.current > maxRepStreakRef.current) maxRepStreakRef.current = repStreakRef.current;
    setRepStreak(repStreakRef.current);

    // Energy burst
    energyRef.current = Math.min(100, energyRef.current + 14);
    setEnergy(energyRef.current);

    const isGoodMsg = feedbackText.includes("Excellent") || feedbackText.includes("Clean") || feedbackText.includes("Perfect");
    speakFeedback(isGoodMsg ? feedbackText : "Good rep", voiceEnabledRef.current, true);

    // Check in-session achievement (rep streak 10)
    if (repStreakRef.current === 10) {
      const unlocked = checkAndUnlock({
        totalReps: 0, completedWorkouts: 0, currentStreak: 0, xpLevel: 0,
        repStreakMax: 10,
      });
      if (unlocked.length) queueAchievements(unlocked);
    }
  }

  // ── Set completion ────────────────────────────────────────────────────────

  useEffect(() => {
    if (!currentExercise || phase !== "active") return;
    if (repCount < currentExercise.repsPerSet) return;
    triggerSetComplete();
  }, [repCount, currentExercise, phase]);

  function triggerSetComplete() {
    const nextSet = currentSet + 1;
    const updatedExercises = exercises.map((ex, idx) =>
      idx !== currentExerciseIdx
        ? ex
        : { ...ex, completedSets: ex.completedSets + 1, completedReps: ex.completedReps + repCountRef.current }
    );

    speakFeedback("Set complete. Rest.", voiceEnabledRef.current, true);
    setPhase("rest");
    cancelAnimationFrame(animFrameRef.current);
    if (plankTimerRef.current) { clearInterval(plankTimerRef.current); plankTimerRef.current = null; }
    repStreakRef.current = 0; setRepStreak(0);

    const goNext = () => {
      if (nextSet > currentExercise.sets) {
        const nextExIdx = currentExerciseIdx + 1;
        if (nextExIdx >= exercises.length) { finishWorkout(updatedExercises); return; }
        setExercises(updatedExercises);
        setCurrentExerciseIdx(nextExIdx);
        setCurrentSet(1);
        repCountRef.current = 0; setRepCount(0);
        plankSecRef.current = 0; setPlankSecs(0);
        setPhase("active");
        setFeedback({ text: "Next exercise — go!", color: "#00d4ff" });
        speakFeedback("Next exercise. Go!", voiceEnabledRef.current, true);
      } else {
        setExercises(updatedExercises);
        setCurrentSet(nextSet);
        repCountRef.current = 0; setRepCount(0);
        plankSecRef.current = 0; setPlankSecs(0);
        setPhase("active");
        setFeedback({ text: "Next set — go!", color: "#00d4ff" });
        speakFeedback("Go!", voiceEnabledRef.current, true);
      }
    };

    (window as any).__flexxup_skip_rest = goNext;
    const t = setTimeout(goNext, 30000);
    (window as any).__flexxup_rest_timer = t;
  }

  function finishWorkout(updatedExercises: Exercise[]) {
    clearWS();
    const totalReps = updatedExercises.reduce((s, e) => s + e.completedReps, 0);
    const durationSecs = sessionStartRef.current > 0 ? Math.round((Date.now() - sessionStartRef.current) / 1000) : 0;

    const summaryExercises: ExerciseSummary[] = updatedExercises.map((ex) => ({
      name: ex.name, type: ex.type,
      targetReps: ex.sets * ex.repsPerSet,
      completedReps: ex.completedReps, sets: ex.sets,
    }));
    const totalTarget = summaryExercises.reduce((s, e) => s + e.targetReps, 0);
    const quality: "great" | "ok" = totalTarget > 0 && totalReps / totalTarget >= 0.8 ? "great" : "ok";

    const sessionForm = avgPostureScoreRef.current;
    setBestForm(sessionForm);

    const xpGained = calcSessionXP(totalReps, sessionForm, quality);
    const { after: xpAfter } = awardXP(xpGained);

    // Check achievements
    const prevSummary = progressSummary;
    const prevTotal = (prevSummary?.totalReps ?? 0) + totalReps;
    const prevCompleted = (prevSummary?.completedWorkouts ?? 0) + 1;
    const newAchs = checkAndUnlock({
      totalReps: prevTotal,
      completedWorkouts: prevCompleted,
      currentStreak: prevSummary?.currentStreak ?? 0,
      xpLevel: xpAfter.level,
      sessionFormScore: sessionForm,
      repStreakMax: maxRepStreakRef.current,
    });

    updateWorkout.mutate(
      {
        id: workoutId,
        data: { exercises: updatedExercises, totalReps, completed: true, success: quality === "great", durationSeconds: durationSecs },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListWorkoutsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetProgressSummaryQueryKey() });
          stopCamera();
          speakFeedback(quality === "great" ? "Workout complete. Outstanding!" : "Workout complete. Well done!", voiceEnabledRef.current, true);
          setSummaryData({ exercises: summaryExercises, durationSecs, quality, xp: xpAfter, xpGained, newAchievements: newAchs });
          setPhase("finished");
        },
      }
    );
  }

  useEffect(() => {
    return () => { stopCamera(); poseLandmarkerRef.current?.close(); resetSpeech(); };
  }, []);

  // ── Rest countdown ─────────────────────────────────────────────────────────

  useEffect(() => {
    if (phase !== "rest") return;
    setRestSeconds(30);
    const id = setInterval(() => setRestSeconds((s) => { if (s <= 1) { clearInterval(id); return 0; } return s - 1; }), 1000);
    return () => clearInterval(id);
  }, [phase]);

  // ─────────────────────────────────────────────────────────────────────────────
  // Finished screen
  // ─────────────────────────────────────────────────────────────────────────────

  if (phase === "finished" && summaryData) {
    const mins = Math.floor(summaryData.durationSecs / 60);
    const secs = summaryData.durationSecs % 60;
    const totalDone = summaryData.exercises.reduce((s, e) => s + e.completedReps, 0);

    return (
      <div className="min-h-screen bg-black flex flex-col p-5 overflow-y-auto">
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} className="flex-1 flex flex-col items-center justify-center space-y-5 py-8">

          <motion.div initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", delay: 0.1 }}>
            <CheckCircle className="w-20 h-20 text-accent mx-auto mb-3" />
            <h1 className="text-4xl font-black text-white text-center leading-tight">
              {summaryData.quality === "great" ? "Great Session!" : "Workout Done!"}
            </h1>
          </motion.div>

          {/* Quality badge */}
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 }}>
            {summaryData.quality === "great" ? (
              <div className="flex items-center gap-2 px-4 py-1.5 bg-accent/10 border border-accent/30 rounded-full">
                <Star className="w-4 h-4 text-accent fill-accent" />
                <span className="text-accent font-bold text-xs uppercase tracking-widest">Excellent Performance</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 px-4 py-1.5 bg-white/5 border border-white/10 rounded-full">
                <Dumbbell className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground font-bold text-xs uppercase tracking-widest">Keep grinding!</span>
              </div>
            )}
          </motion.div>

          {/* XP Award */}
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.3 }} className="w-full">
            <div className="bg-primary/10 border border-primary/30 rounded-2xl p-4 text-center">
              <div className="flex items-center justify-center gap-2 mb-2">
                <Zap className="w-5 h-5 text-primary" />
                <span className="text-primary font-black text-2xl">+{summaryData.xpGained} XP</span>
              </div>
              <p className="text-xs text-muted-foreground font-bold uppercase tracking-widest mb-2">
                Level {summaryData.xp.level} · {summaryData.xp.totalXP.toLocaleString()} XP total
              </p>
              <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${summaryData.xp.levelPct}%` }}
                  transition={{ delay: 0.5, duration: 0.8 }}
                  className="h-full bg-primary rounded-full"
                />
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                {summaryData.xp.xpToNext > 0 ? `${summaryData.xp.xpToNext} XP to Level ${summaryData.xp.level + 1}` : "Max Level!"}
              </p>
            </div>
          </motion.div>

          {/* Stats row */}
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }} className="w-full flex gap-3">
            <div className="flex-1 bg-card border border-border rounded-xl p-4 text-center">
              <p className="text-3xl font-black font-mono text-primary">{totalDone}</p>
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold mt-1">Total Reps</p>
            </div>
            <div className="flex-1 bg-card border border-border rounded-xl p-4 text-center">
              <Clock className="w-4 h-4 text-accent mx-auto mb-1" />
              <p className="text-2xl font-black font-mono text-accent">{mins}:{String(secs).padStart(2, "0")}</p>
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold mt-0.5">Duration</p>
            </div>
            <div className="flex-1 bg-card border border-border rounded-xl p-4 text-center">
              <p className="text-3xl font-black font-mono" style={{
                color: avgPostureScoreRef.current >= 80 ? "#22c55e" : avgPostureScoreRef.current >= 60 ? "#f59e0b" : "#ef4444"
              }}>{avgPostureScoreRef.current}</p>
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold mt-1">Form Score</p>
            </div>
          </motion.div>

          {/* New achievements */}
          {summaryData.newAchievements.length > 0 && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }} className="w-full">
              <p className="text-xs text-muted-foreground font-bold uppercase tracking-widest mb-2 text-center">New Achievements!</p>
              <div className="flex flex-wrap gap-2 justify-center">
                {summaryData.newAchievements.map((ach) => (
                  <div
                    key={ach.id}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl border"
                    style={{ borderColor: `${RARITY_COLORS[ach.rarity]}50`, background: `${RARITY_COLORS[ach.rarity]}12` }}
                  >
                    <span className="text-lg">{ach.icon}</span>
                    <div>
                      <p className="text-xs font-black text-white leading-tight">{ach.title}</p>
                      {ach.xp > 0 && <p className="text-[10px] font-mono" style={{ color: RARITY_COLORS[ach.rarity] }}>+{ach.xp} XP</p>}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {/* Exercise breakdown */}
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="w-full space-y-2">
            {summaryData.exercises.map((ex, i) => {
              const pct = ex.targetReps > 0 ? Math.min(100, Math.round((ex.completedReps / ex.targetReps) * 100)) : 0;
              return (
                <motion.div key={ex.name} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.55 + i * 0.07 }}>
                  <Card className="bg-card border-border">
                    <CardContent className="p-3">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-sm font-bold text-white">{ex.name}</span>
                        <span className="text-xs font-mono text-muted-foreground">{ex.completedReps}/{ex.targetReps}{ex.type === "plank" ? "s" : ""}</span>
                      </div>
                      <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{
                          width: `${pct}%`,
                          background: pct >= 80 ? "#22c55e" : pct >= 50 ? "#00d4ff" : "#f59e0b",
                        }} />
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </motion.div>

          <Button className="w-full h-14 text-base font-black tracking-widest uppercase" onClick={() => setLocation("/home")}>
            Back to Dashboard
          </Button>
        </motion.div>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Main tracker UI
  // ─────────────────────────────────────────────────────────────────────────────

  const isRunning = phase === "active" || phase === "calibrating";

  return (
    <div className="min-h-screen bg-black flex flex-col">
      {/* Achievement toast */}
      <AnimatePresence>
        {achievementToast && (
          <motion.div
            key={achievementToast.id}
            initial={{ y: -80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -80, opacity: 0 }}
            transition={{ type: "spring", damping: 20 }}
            className="absolute top-4 left-4 right-4 z-50 pointer-events-none"
          >
            <div
              className="rounded-2xl border p-3 flex items-center gap-3 backdrop-blur-lg"
              style={{
                background: `${RARITY_COLORS[achievementToast.rarity]}18`,
                borderColor: `${RARITY_COLORS[achievementToast.rarity]}50`,
              }}
            >
              <span className="text-3xl">{achievementToast.icon}</span>
              <div className="flex-1">
                <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: RARITY_COLORS[achievementToast.rarity] }}>
                  Achievement Unlocked!
                </p>
                <p className="text-white font-black text-sm">{achievementToast.title}</p>
                <p className="text-xs text-muted-foreground">{achievementToast.desc}</p>
              </div>
              {achievementToast.xp > 0 && (
                <div className="text-right">
                  <p className="font-black font-mono text-sm text-primary">+{achievementToast.xp}</p>
                  <p className="text-[10px] text-muted-foreground">XP</p>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top bar */}
      <div className="flex items-center justify-between p-3 z-20 absolute top-0 left-0 right-0">
        <button
          onClick={() => { stopCamera(); setLocation("/workout"); }}
          className="w-10 h-10 rounded-full bg-black/70 backdrop-blur border border-white/10 flex items-center justify-center"
        >
          <ChevronLeft className="w-5 h-5 text-white" />
        </button>

        <div className="flex flex-col items-center gap-1">
          <div className="bg-black/70 backdrop-blur border border-white/10 rounded-full px-4 py-1.5">
            <p className="text-xs text-white font-bold uppercase tracking-wider">{currentExercise?.name ?? "Loading…"}</p>
          </div>
          <div className="flex gap-1.5">
            {exercises.map((_, i) => (
              <div key={i} className={`w-1.5 h-1.5 rounded-full ${i < currentExerciseIdx ? "bg-accent" : i === currentExerciseIdx ? "bg-primary" : "bg-white/20"}`} />
            ))}
          </div>
        </div>

        <div className="flex gap-2">
          <button onClick={toggleMirror} className={`w-9 h-9 rounded-full backdrop-blur border flex items-center justify-center transition-colors ${mirrorOn ? "bg-primary/20 border-primary/40" : "bg-black/60 border-white/10"}`}>
            <FlipHorizontal className="w-4 h-4 text-white" />
          </button>
          <button onClick={toggleVoice} className={`w-9 h-9 rounded-full backdrop-blur border flex items-center justify-center transition-colors ${voiceOn ? "bg-primary/20 border-primary/40" : "bg-black/60 border-white/10"}`}>
            {voiceOn ? <Volume2 className="w-4 h-4 text-white" /> : <VolumeX className="w-4 h-4 text-muted-foreground" />}
          </button>
        </div>
      </div>

      {/* Camera + canvas */}
      <div className="relative flex-1 overflow-hidden">
        <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover opacity-0" muted playsInline />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ transform: mirrorOn ? "scaleX(-1)" : "none" }}
        />

        {phase === "idle" && !isLoading && !loadError && (
          <div className="absolute inset-0 flex items-center justify-center bg-black">
            <div className="text-center px-8">
              <Camera className="w-20 h-20 text-muted-foreground mx-auto mb-4" />
              <p className="text-white font-bold mb-1">Camera Off</p>
              <p className="text-muted-foreground text-sm">Position so your full body is visible</p>
              {currentExercise?.type === "plank" && (
                <p className="text-orange-400 text-xs font-semibold mt-2">Plank: hold for {currentExercise.repsPerSet}s</p>
              )}
            </div>
          </div>
        )}

        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black">
            <div className="text-center">
              <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <p className="text-white font-bold">Loading pose model…</p>
              <p className="text-muted-foreground text-sm mt-1">First load takes ~10 seconds</p>
            </div>
          </div>
        )}

        {loadError && (
          <div className="absolute inset-0 flex items-center justify-center bg-black p-6">
            <div className="text-center">
              <AlertTriangle className="w-16 h-16 text-destructive mx-auto mb-4" />
              <p className="text-destructive font-bold mb-2">Camera Error</p>
              <p className="text-muted-foreground text-sm mb-4">{loadError}</p>
              <Button variant="outline" onClick={() => setLoadError(null)}>Try Again</Button>
            </div>
          </div>
        )}

        {/* Calibration overlay */}
        {phase === "calibrating" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/55">
            <div className="text-center">
              <motion.p key={calibCountdown} initial={{ scale: 1.5, opacity: 0.5 }} animate={{ scale: 1, opacity: 1 }} className="text-7xl font-black font-mono text-primary mb-2">
                {calibCountdown}
              </motion.p>
              <p className="text-white font-bold uppercase tracking-widest text-sm">Stand naturally — calibrating</p>
              <p className="text-muted-foreground text-xs mt-1">Feet shoulder-width apart, arms at sides</p>
            </div>
          </div>
        )}

        {/* Rest overlay */}
        {phase === "rest" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/92">
            <div className="text-center">
              <p className="text-muted-foreground text-xs uppercase tracking-widest font-bold mb-2">Next set in</p>
              <motion.p key={restSeconds} initial={{ scale: 1.3, opacity: 0.5 }} animate={{ scale: 1, opacity: 1 }} className="text-8xl font-black font-mono text-primary mb-1">
                {restSeconds}s
              </motion.p>
              <p className="text-white font-bold uppercase tracking-widest mb-5 text-sm">Rest</p>
              <Button variant="outline" className="border-white/20 text-white hover:bg-white/10" onClick={() => {
                clearTimeout((window as any).__flexxup_rest_timer);
                (window as any).__flexxup_skip_rest?.();
              }}>
                Skip Rest →
              </Button>
            </div>
          </div>
        )}

        {/* Live feedback bubble */}
        <AnimatePresence mode="wait">
          {phase === "active" && (
            <motion.div key={feedback.text} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="absolute top-20 left-4 right-4 flex justify-center pointer-events-none">
              <div className="bg-black/80 backdrop-blur-sm border border-white/10 rounded-2xl px-5 py-2.5 max-w-xs text-center">
                <p className="font-bold text-sm tracking-wide" style={{ color: feedback.color }}>{feedback.text}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom HUD */}
      <div className="bg-black border-t border-white/10 p-4 space-y-3">

        {/* Energy / intensity bar */}
        {phase === "active" && (
          <div className="space-y-1">
            <div className="flex justify-between items-center">
              <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest">Energy</span>
              <span className="text-[10px] font-mono font-bold text-muted-foreground">{energy}%</span>
            </div>
            <div className="h-2 bg-white/8 rounded-full overflow-hidden">
              <motion.div
                className="h-full rounded-full"
                animate={{ width: `${energy}%` }}
                transition={{ duration: 0.2 }}
                style={{
                  background: energy > 70
                    ? "linear-gradient(90deg, #00d4ff, #22c55e)"
                    : energy > 30
                    ? "linear-gradient(90deg, #00d4ff88, #00d4ff)"
                    : "#00d4ff44",
                  boxShadow: energy > 50 ? "0 0 8px #00d4ff66" : "none",
                }}
              />
            </div>
          </div>
        )}

        {/* Rep / plank counter + streak */}
        <div className="flex items-center justify-center gap-4">
          {isPlank ? (
            <div className="text-center">
              <motion.p key={plankSecs} initial={{ scale: 1.15, opacity: 0.7 }} animate={{ scale: 1, opacity: 1 }}
                className="text-9xl font-black font-mono leading-none"
                style={{ color: plankHoldingRef.current ? "#22c55e" : "#94a3b8", textShadow: "0 0 40px rgba(34,197,94,0.3)" }}
              >
                {plankSecs}
              </motion.p>
              <p className="text-muted-foreground text-xs uppercase tracking-[0.2em] font-bold mt-1">/ {currentExercise?.repsPerSet ?? "--"}s hold</p>
            </div>
          ) : (
            <div className="text-center flex-1">
              <motion.p key={repCount} initial={{ scale: 1.25, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }}
                className="text-9xl font-black font-mono text-white leading-none"
                style={{ textShadow: "0 0 40px rgba(0,212,255,0.35)" }}
              >
                {repCount}
              </motion.p>
              <p className="text-muted-foreground text-xs uppercase tracking-[0.2em] font-bold mt-1">/ {currentExercise?.repsPerSet ?? "--"} reps</p>
            </div>
          )}

          {/* Streak badge */}
          {phase === "active" && repStreak >= 3 && (
            <motion.div
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="flex flex-col items-center"
            >
              <div className={`w-16 h-16 rounded-2xl flex flex-col items-center justify-center border ${repStreak >= 10 ? "bg-amber-500/20 border-amber-500/40" : "bg-orange-500/15 border-orange-500/30"}`}>
                <span className="text-2xl leading-tight">🔥</span>
                <span className={`text-sm font-black font-mono leading-none ${repStreak >= 10 ? "text-amber-400" : "text-orange-400"}`}>{repStreak}</span>
              </div>
              <p className="text-[9px] text-muted-foreground font-bold mt-1 uppercase tracking-wider">Streak</p>
            </motion.div>
          )}
        </div>

        {/* Set dots + posture + set label */}
        {currentExercise && (
          <div className="flex items-center justify-between px-1">
            <div className="flex gap-1.5">
              {Array.from({ length: currentExercise.sets }).map((_, i) => (
                <div key={i} className={`h-2 w-8 rounded-full transition-colors ${i < currentSet - 1 ? "bg-accent" : i === currentSet - 1 ? "bg-primary" : "bg-white/10"}`} />
              ))}
            </div>
            <div className="flex items-center gap-3">
              {phase === "active" && (
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">Form</span>
                  <span className="text-sm font-black font-mono" style={{ color: postureScore >= 80 ? "#22c55e" : postureScore >= 60 ? "#f59e0b" : "#ef4444" }}>
                    {postureScore}
                  </span>
                </div>
              )}
              <p className="text-xs text-muted-foreground font-bold">Set {currentSet}/{currentExercise.sets}</p>
            </div>
          </div>
        )}

        {/* Camera toggle */}
        <Button
          data-testid="button-camera-toggle"
          className={`w-full h-14 font-black tracking-widest uppercase text-base ${
            isRunning
              ? "bg-destructive/20 border border-destructive/40 text-destructive hover:bg-destructive/30"
              : "bg-primary text-primary-foreground shadow-lg shadow-primary/20"
          }`}
          onClick={isRunning ? stopCamera : startCamera}
          disabled={isLoading || phase === "rest"}
        >
          {isLoading ? (
            <><div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin mr-2" />Loading model…</>
          ) : isRunning ? (
            <><CameraOff className="w-5 h-5 mr-2" />Pause Camera</>
          ) : (
            <><Camera className="w-5 h-5 mr-2" />Start Camera</>
          )}
        </Button>
      </div>
    </div>
  );
}
