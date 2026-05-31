import { useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Layout } from "@/components/layout";
import { useAnalyzeBodyScan, useGetBodyScanHistory } from "@workspace/api-client-react";
import {
  Camera,
  Upload,
  ChevronLeft,
  Zap,
  Target,
  Activity,
  TrendingDown,
  TrendingUp,
  RotateCcw,
  AlertCircle,
  Info,
  CheckCircle2,
} from "lucide-react";
import { Link } from "wouter";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";

type BodyScanResult = {
  id: number;
  bodyFatPercent: number;
  confidence: number;
  category: string;
  leanMassKg: number;
  fatMassKg: number;
  bmi?: number | null;
  ffmi?: number | null;
  notes?: string | null;
  recordedAt: string;
};

const CATEGORY_CONFIG: Record<string, { label: string; color: string; bg: string; icon: typeof TrendingDown }> = {
  lean:       { label: "Lean",       color: "text-cyan-400",   bg: "bg-cyan-400/15",   icon: TrendingDown },
  athletic:   { label: "Athletic",   color: "text-green-400",  bg: "bg-green-400/15",  icon: Activity },
  average:    { label: "Average",    color: "text-yellow-400", bg: "bg-yellow-400/15", icon: Target },
  overweight: { label: "Overweight", color: "text-orange-400", bg: "bg-orange-400/15", icon: TrendingUp },
  obese:      { label: "Obese",      color: "text-red-400",    bg: "bg-red-400/15",    icon: TrendingUp },
};

const GUIDELINES = [
  "Stand in front of a plain wall",
  "Full body visible (head to feet)",
  "Wear fitted clothing",
  "Arms slightly away from body",
  "Good lighting — avoid shadows",
];

function AlignmentGuide() {
  return (
    <div className="relative w-full h-full flex items-center justify-center">
      <svg
        viewBox="0 0 120 200"
        className="h-full w-auto opacity-40"
        xmlns="http://www.w3.org/2000/svg"
      >
        <ellipse cx="60" cy="22" rx="14" ry="18" fill="none" stroke="#06b6d4" strokeWidth="1.5" strokeDasharray="4 2" />
        <line x1="60" y1="40" x2="60" y2="110" stroke="#06b6d4" strokeWidth="1.5" strokeDasharray="4 2" />
        <line x1="30" y1="55" x2="90" y2="55" stroke="#06b6d4" strokeWidth="1.5" strokeDasharray="4 2" />
        <line x1="60" y1="110" x2="35" y2="165" stroke="#06b6d4" strokeWidth="1.5" strokeDasharray="4 2" />
        <line x1="60" y1="110" x2="85" y2="165" stroke="#06b6d4" strokeWidth="1.5" strokeDasharray="4 2" />
        <line x1="30" y1="55" x2="15" y2="95" stroke="#06b6d4" strokeWidth="1.5" strokeDasharray="4 2" />
        <line x1="90" y1="55" x2="105" y2="95" stroke="#06b6d4" strokeWidth="1.5" strokeDasharray="4 2" />
      </svg>
      <div className="absolute inset-0 border-2 border-cyan-400/30 rounded-2xl" />
      <div className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-cyan-400 rounded-tl" />
      <div className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-cyan-400 rounded-tr" />
      <div className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-cyan-400 rounded-bl" />
      <div className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-cyan-400 rounded-br" />
    </div>
  );
}

function ConfidenceBar({ value }: { value: number }) {
  const color = value >= 80 ? "#22c55e" : value >= 65 ? "#eab308" : "#f97316";
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-white/40">Confidence</span>
        <span style={{ color }} className="font-bold">{value}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
        <motion.div
          className="h-full rounded-full"
          style={{ background: color }}
          initial={{ width: 0 }}
          animate={{ width: `${value}%` }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
      </div>
    </div>
  );
}

function ResultCard({ result }: { result: BodyScanResult }) {
  const cfg = CATEGORY_CONFIG[result.category] ?? CATEGORY_CONFIG.average;
  const Icon = cfg.icon;
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-3"
    >
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-white/40 text-xs font-bold uppercase tracking-widest">Body Fat</div>
            <div className="flex items-end gap-1 mt-0.5">
              <span className="text-4xl font-black text-white">{result.bodyFatPercent.toFixed(1)}</span>
              <span className="text-xl text-white/40 mb-1">%</span>
            </div>
          </div>
          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold ${cfg.bg} ${cfg.color}`}>
            <Icon className="w-3 h-3" />
            {cfg.label}
          </div>
        </div>

        <ConfidenceBar value={result.confidence} />

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-white/5 p-3 text-center">
            <div className="text-white/40 text-[10px] uppercase tracking-wider">Lean Mass</div>
            <div className="text-lg font-bold text-white mt-0.5">{result.leanMassKg.toFixed(1)} <span className="text-xs text-white/40">kg</span></div>
          </div>
          <div className="rounded-xl bg-white/5 p-3 text-center">
            <div className="text-white/40 text-[10px] uppercase tracking-wider">Fat Mass</div>
            <div className="text-lg font-bold text-white mt-0.5">{result.fatMassKg.toFixed(1)} <span className="text-xs text-white/40">kg</span></div>
          </div>
          {result.bmi != null && (
            <div className="rounded-xl bg-white/5 p-3 text-center">
              <div className="text-white/40 text-[10px] uppercase tracking-wider">BMI</div>
              <div className="text-lg font-bold text-white mt-0.5">{result.bmi.toFixed(1)}</div>
            </div>
          )}
          {result.ffmi != null && (
            <div className="rounded-xl bg-white/5 p-3 text-center">
              <div className="text-white/40 text-[10px] uppercase tracking-wider">FFMI</div>
              <div className="text-lg font-bold text-white mt-0.5">{result.ffmi.toFixed(1)}</div>
            </div>
          )}
        </div>

        {result.notes && (
          <div className="flex gap-2 rounded-xl bg-primary/8 border border-primary/20 p-3">
            <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <p className="text-xs text-white/70 leading-relaxed">{result.notes}</p>
          </div>
        )}

        <p className="text-[10px] text-white/25 text-center">
          Estimates may vary ±3–5% · Not medical advice
        </p>
      </div>
    </motion.div>
  );
}

function HistoryChart({ data }: { data: BodyScanResult[] }) {
  if (data.length < 2) return null;
  const chartData = [...data].reverse().map((s) => ({
    date: new Date(s.recordedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
    fat: Number(s.bodyFatPercent.toFixed(1)),
  }));
  const vals = chartData.map((d) => d.fat);
  const minVal = Math.floor(Math.min(...vals)) - 1;
  const maxVal = Math.ceil(Math.max(...vals)) + 1;

  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
      <div className="text-xs font-bold uppercase tracking-widest text-white/40">Body Fat Trend</div>
      <div className="h-32">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
            <XAxis dataKey="date" tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 9 }} axisLine={false} tickLine={false} />
            <YAxis
              domain={[minVal, maxVal]}
              tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 9 }}
              axisLine={false}
              tickLine={false}
              width={38}
              tickFormatter={(v: number) => `${v}%`}
            />
            <Tooltip
              contentStyle={{ background: "#111", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, fontSize: 11 }}
              labelStyle={{ color: "rgba(255,255,255,0.5)" }}
              formatter={(v: number) => [`${v}%`, "Body Fat"]}
            />
            <Line
              type="monotone"
              dataKey="fat"
              stroke="#06b6d4"
              strokeWidth={2}
              dot={{ fill: "#06b6d4", r: 3 }}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default function BodyScanPage() {
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState("image/jpeg");
  const [latestResult, setLatestResult] = useState<BodyScanResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const { mutate: analyzeBodyScan, isPending: isAnalyzing } = useAnalyzeBodyScan({
    mutation: {
      onSuccess: (data) => {
        setLatestResult(data as BodyScanResult);
        setErrorMsg(null);
        refetch();
      },
      onError: () => {
        setErrorMsg("Analysis failed. Please try again with a clearer photo.");
      },
    },
  });

  const { data: history = [], refetch } = useGetBodyScanHistory();

  const handleFile = useCallback((file: File) => {
    if (!file.type.startsWith("image/")) return;
    const mime = file.type;
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      setSelectedImage(dataUrl);
      const base64 = dataUrl.split(",")[1];
      setImageBase64(base64);
      setImageMime(mime);
      setLatestResult(null);
      setErrorMsg(null);
    };
    reader.readAsDataURL(file);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = "";
  };

  const handleAnalyze = () => {
    if (!imageBase64) return;
    analyzeBodyScan({ data: { imageBase64, mimeType: imageMime } });
  };

  const handleReset = () => {
    setSelectedImage(null);
    setImageBase64(null);
    setLatestResult(null);
    setErrorMsg(null);
  };

  const sortedHistory = [...history].sort(
    (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
  ) as BodyScanResult[];

  return (
    <Layout>
      <div className="px-4 pt-6 pb-4 space-y-5">
        <div className="flex items-center gap-3">
          <Link href="/profile">
            <button className="w-8 h-8 rounded-full bg-white/8 flex items-center justify-center">
              <ChevronLeft className="w-4 h-4" />
            </button>
          </Link>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-white/40">AI Analysis</div>
            <h1 className="text-xl font-black">Body Scan</h1>
          </div>
          <div className="ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 border border-primary/20">
            <Zap className="w-3 h-3 text-primary" />
            <span className="text-[10px] font-bold text-primary">AI Powered</span>
          </div>
        </div>

        {!selectedImage ? (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            <div className="rounded-2xl border border-dashed border-white/20 bg-white/3 overflow-hidden" style={{ height: 260 }}>
              <div className="h-full p-4 flex flex-col items-center justify-center gap-3">
                <AlignmentGuide />
              </div>
            </div>

            <div className="rounded-xl bg-white/5 border border-white/8 p-3 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-widest text-white/40">Photo Tips</div>
              {GUIDELINES.map((tip, i) => (
                <div key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                  <span className="text-xs text-white/60">{tip}</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => cameraInputRef.current?.click()}
                className="flex flex-col items-center gap-2 rounded-2xl bg-primary/10 border border-primary/25 p-4 active:scale-95 transition-transform"
              >
                <Camera className="w-6 h-6 text-primary" />
                <span className="text-xs font-bold text-white">Take Photo</span>
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center gap-2 rounded-2xl bg-white/6 border border-white/12 p-4 active:scale-95 transition-transform"
              >
                <Upload className="w-6 h-6 text-white/60" />
                <span className="text-xs font-bold text-white/60">Upload Photo</span>
              </button>
            </div>

            <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            <input ref={cameraInputRef} type="file" accept="image/*" capture="user" className="hidden" onChange={handleFileChange} />
          </motion.div>
        ) : (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            <div className="relative rounded-2xl overflow-hidden bg-black border border-white/10" style={{ height: 300 }}>
              <img src={selectedImage} alt="Body scan" className="w-full h-full object-contain" />
              {isAnalyzing && (
                <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-3">
                  <div className="w-10 h-10 border-3 border-primary border-t-transparent rounded-full animate-spin" />
                  <div className="text-sm font-bold text-primary">Analysing...</div>
                  <div className="text-xs text-white/40">AI is examining body composition</div>
                </div>
              )}
            </div>

            <AnimatePresence>
              {errorMsg && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="flex gap-2 rounded-xl bg-red-500/10 border border-red-500/20 p-3"
                >
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-red-300">{errorMsg}</p>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {latestResult && <ResultCard result={latestResult} />}
            </AnimatePresence>

            {!latestResult && !isAnalyzing && (
              <button
                onClick={handleAnalyze}
                disabled={isAnalyzing}
                className="w-full py-3.5 rounded-2xl bg-primary text-black font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-50"
              >
                <Zap className="w-4 h-4" />
                Analyse Body Fat
              </button>
            )}

            {latestResult && (
              <button
                onClick={handleAnalyze}
                disabled={isAnalyzing}
                className="w-full py-3 rounded-2xl bg-white/8 border border-white/12 text-white/60 font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Re-analyse
              </button>
            )}

            <button
              onClick={handleReset}
              className="w-full py-2.5 rounded-2xl text-white/30 text-xs font-bold"
            >
              Change Photo
            </button>
          </motion.div>
        )}

        {sortedHistory.length > 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3 pt-2">
            <div className="text-xs font-bold uppercase tracking-widest text-white/40">Scan History</div>
            <HistoryChart data={sortedHistory} />
            <div className="space-y-2">
              {sortedHistory.slice(0, 8).map((scan) => {
                const cfg = CATEGORY_CONFIG[scan.category] ?? CATEGORY_CONFIG.average;
                return (
                  <div key={scan.id} className="flex items-center justify-between rounded-xl bg-white/5 border border-white/8 px-3.5 py-2.5">
                    <div>
                      <div className="text-xs text-white/40">
                        {new Date(scan.recordedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                      </div>
                      <div className="text-sm font-bold text-white mt-0.5">
                        {scan.bodyFatPercent.toFixed(1)}% body fat
                      </div>
                    </div>
                    <div className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${cfg.bg} ${cfg.color}`}>
                      {cfg.label}
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}

        {sortedHistory.length === 0 && !selectedImage && (
          <div className="text-center py-6 text-white/20 text-xs">
            No scans yet · Upload a photo to get started
          </div>
        )}
      </div>
    </Layout>
  );
}
