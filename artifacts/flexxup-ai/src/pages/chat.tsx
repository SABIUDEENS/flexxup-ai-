import { useEffect, useRef, useState, useCallback } from "react";
import { Layout } from "@/components/layout";
import { motion, AnimatePresence } from "framer-motion";
import { Send, Trash2, Zap, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
}

const SUGGESTED = [
  "How do I do a perfect squat?",
  "What should I eat before working out?",
  "How can I fix my push-up form?",
  "Give me a beginner workout plan",
  "Best Indian foods for muscle gain?",
  "How many reps should I do for fat loss?",
  "How do I do lunges correctly?",
  "What's a good post-workout meal?",
];

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

// ─── Message bubble ───────────────────────────────────────────────────────────

function Bubble({ msg }: { msg: Message }) {
  const isUser = msg.role === "user";

  const renderContent = (text: string) => {
    const lines = text.split("\n");
    return lines.map((line, i) => {
      if (line.startsWith("# "))
        return <p key={i} className="font-black text-white text-base mb-1">{formatInline(line.slice(2))}</p>;
      if (line.startsWith("## "))
        return <p key={i} className="font-bold text-primary text-sm mb-0.5 mt-2">{formatInline(line.slice(3))}</p>;
      if (line.startsWith("### "))
        return <p key={i} className="font-bold text-white/90 text-sm mb-0.5 mt-1.5">{formatInline(line.slice(4))}</p>;
      if (/^[-*] /.test(line))
        return (
          <div key={i} className="flex gap-1.5 text-sm text-white/85 leading-relaxed mb-0.5">
            <span className="text-primary shrink-0 mt-0.5">•</span>
            <span>{formatInline(line.slice(2))}</span>
          </div>
        );
      if (/^\d+\. /.test(line)) {
        const num = line.match(/^(\d+)\. /)?.[1];
        return (
          <div key={i} className="flex gap-1.5 text-sm text-white/85 leading-relaxed mb-0.5">
            <span className="text-primary font-mono font-bold shrink-0 w-4">{num}.</span>
            <span>{formatInline(line.replace(/^\d+\. /, ""))}</span>
          </div>
        );
      }
      if (/^---+$/.test(line.trim())) return <hr key={i} className="border-white/10 my-2" />;
      if (line.trim() === "") return <div key={i} className="h-1" />;
      return <p key={i} className="text-sm text-white/85 leading-relaxed">{formatInline(line)}</p>;
    });
  };

  const formatInline = (text: string): React.ReactNode => {
    return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**")
        ? <strong key={i} className="text-white font-bold">{part.slice(2, -2)}</strong>
        : part
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.2 }}
      className={`flex ${isUser ? "justify-end" : "justify-start"} gap-2.5`}
    >
      {!isUser && (
        <div className="w-8 h-8 rounded-full bg-primary/20 border border-primary/40 flex items-center justify-center shrink-0 mt-0.5">
          <Zap className="w-4 h-4 text-primary" />
        </div>
      )}
      <div
        className={`max-w-[82%] rounded-2xl px-4 py-3 ${
          isUser
            ? "bg-primary text-primary-foreground rounded-tr-sm"
            : "bg-white/8 border border-white/10 rounded-tl-sm"
        }`}
      >
        {isUser
          ? <p className="text-sm font-medium leading-relaxed">{msg.content}</p>
          : <div className="space-y-0.5">{renderContent(msg.content)}</div>
        }
        {msg.streaming && (
          <motion.span
            animate={{ opacity: [1, 0] }}
            transition={{ duration: 0.5, repeat: Infinity }}
            className="inline-block w-0.5 h-4 bg-primary ml-0.5 align-middle"
          />
        )}
      </div>
    </motion.div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const atBottomRef = useRef(true);

  const scrollToBottom = useCallback((force = false) => {
    if (!scrollRef.current) return;
    if (force || atBottomRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const handler = () => {
      const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      atBottomRef.current = distFromBottom < 80;
      setShowScrollDown(distFromBottom > 120);
    };
    el.addEventListener("scroll", handler);
    return () => el.removeEventListener("scroll", handler);
  }, []);

  useEffect(() => {
    if (streaming) scrollToBottom();
  }, [messages, streaming, scrollToBottom]);

  const sendMessage = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    setInput("");
    inputRef.current?.focus();

    const userMsg: Message = { id: uid(), role: "user", content: trimmed };
    const assistantId = uid();

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: "assistant", content: "", streaming: true },
    ]);
    setStreaming(true);
    atBottomRef.current = true;

    const history = [
      ...messages.map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: trimmed },
    ];

    if (abortRef.current) abortRef.current.abort();
    abortRef.current = new AbortController();

    try {
      const resp = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
        signal: abortRef.current.signal,
      });

      if (!resp.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: "⚡ Error connecting. Try again!", streaming: false } : m
          )
        );
        setStreaming(false);
        return;
      }

      const reader = resp.body!.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.startsWith("data: ") ? part.slice(6) : part;
          try {
            const json = JSON.parse(line);
            if (json.content) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + json.content } : m
                )
              );
            }
            if (json.done || json.error) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, streaming: false, content: json.error ? "⚡ " + json.error : m.content }
                    : m
                )
              );
            }
          } catch {}
        }
      }
    } catch (e: any) {
      if (e.name !== "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: "⚡ Connection lost. Try again!", streaming: false } : m
          )
        );
      }
    }

    setStreaming(false);
    setTimeout(() => scrollToBottom(true), 80);
  }, [messages, streaming, scrollToBottom]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const clearChat = () => {
    if (abortRef.current) abortRef.current.abort();
    setMessages([]);
    setStreaming(false);
    setInput("");
  };

  const isEmpty = messages.length === 0;

  return (
    <Layout>
      <div className="flex flex-col h-[calc(100dvh-5rem)] overflow-hidden">

        {/* Header */}
        <div className="px-4 pt-6 pb-3 shrink-0 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 mb-0.5">
              <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">AI COACH ONLINE</p>
            </div>
            <h1 className="text-2xl font-black text-white tracking-tight leading-none">
              YEAH<span className="text-primary">BABY!</span>
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">Your personal AI fitness coach</p>
          </div>
          {messages.length > 0 && (
            <button
              onClick={clearChat}
              className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center hover:bg-white/10 transition-colors"
            >
              <Trash2 className="w-4 h-4 text-muted-foreground" />
            </button>
          )}
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 pb-2 relative">
          {isEmpty ? (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col items-center py-6 gap-5"
            >
              {/* Avatar */}
              <div className="relative">
                <div className="w-24 h-24 rounded-3xl bg-primary/15 border-2 border-primary/30 flex items-center justify-center">
                  <span className="text-5xl">🔥</span>
                </div>
                <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-primary flex items-center justify-center border-2 border-black">
                  <Zap className="w-3.5 h-3.5 text-black" />
                </div>
              </div>

              <div className="text-center">
                <h2 className="text-lg font-black text-white mb-1">Hey there, champ! 💪</h2>
                <p className="text-sm text-muted-foreground max-w-[260px] leading-relaxed">
                  I'm YEAHBABY — your AI fitness coach. Ask me anything about workouts, nutrition, or form!
                </p>
              </div>

              {/* Suggested questions */}
              <div className="w-full">
                <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest mb-3 text-center">
                  Try asking me...
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {SUGGESTED.map((q) => (
                    <motion.button
                      key={q}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => sendMessage(q)}
                      className="text-left text-sm text-white/80 bg-white/5 border border-white/10 rounded-xl px-4 py-3 hover:bg-primary/8 hover:border-primary/30 transition-all leading-snug"
                    >
                      {q}
                    </motion.button>
                  ))}
                </div>
              </div>
            </motion.div>
          ) : (
            <div className="space-y-4 py-2">
              <AnimatePresence initial={false}>
                {messages.map((msg) => (
                  <Bubble key={msg.id} msg={msg} />
                ))}
              </AnimatePresence>
              {streaming && !messages.find((m) => m.streaming && m.content === "") && (
                <div className="flex justify-start gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-primary/20 border border-primary/40 flex items-center justify-center shrink-0">
                    <Zap className="w-4 h-4 text-primary" />
                  </div>
                  <div className="bg-white/8 border border-white/10 rounded-2xl rounded-tl-sm px-4 py-3">
                    <div className="flex gap-1.5">
                      {[0, 1, 2].map((i) => (
                        <motion.div
                          key={i}
                          className="w-2 h-2 bg-primary rounded-full"
                          animate={{ scale: [1, 1.5, 1], opacity: [0.4, 1, 0.4] }}
                          transition={{ duration: 0.7, delay: i * 0.15, repeat: Infinity }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Scroll to bottom */}
        <AnimatePresence>
          {showScrollDown && (
            <motion.button
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              onClick={() => scrollToBottom(true)}
              className="absolute bottom-24 right-5 w-9 h-9 rounded-full bg-primary/20 border border-primary/40 flex items-center justify-center backdrop-blur z-10"
            >
              <ChevronDown className="w-4 h-4 text-primary" />
            </motion.button>
          )}
        </AnimatePresence>

        {/* Input */}
        <div className="shrink-0 px-4 pb-3 pt-2 border-t border-white/8 bg-black/50 backdrop-blur">
          <div className="flex gap-2 items-end">
            <div className="flex-1 bg-white/6 border border-white/12 rounded-2xl px-4 py-3 focus-within:border-primary/40 transition-colors">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask YEAHBABY anything…"
                rows={1}
                className="w-full bg-transparent text-sm text-white placeholder:text-muted-foreground resize-none outline-none leading-relaxed max-h-28"
                style={{ height: "auto" }}
                onInput={(e) => {
                  const t = e.currentTarget;
                  t.style.height = "auto";
                  t.style.height = Math.min(t.scrollHeight, 112) + "px";
                }}
                disabled={streaming}
              />
            </div>
            <Button
              onClick={() => sendMessage(input)}
              disabled={!input.trim() || streaming}
              className="w-12 h-12 rounded-2xl bg-primary hover:bg-primary/90 shrink-0 p-0 shadow-lg shadow-primary/20 disabled:opacity-40"
            >
              <Send className="w-4 h-4" />
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground text-center mt-2">
            Press Enter to send · Shift+Enter for new line
          </p>
        </div>

      </div>
    </Layout>
  );
}
