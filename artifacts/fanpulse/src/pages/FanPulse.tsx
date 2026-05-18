import { useState, useEffect, useRef, useCallback } from "react";
import { useCallClaude, useGetIplMatches, getGetIplMatchesQueryKey } from "@workspace/api-client-react";
import type { IplMatch } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

// ─────────────────────── Types ───────────────────────
type MomentType = "wicket" | "six" | "four" | "run_out" | "review" | "over_complete" | "other";

interface Moment {
  id: number;
  over: string;
  emoji: string;
  text: string;
  type: MomentType;
}

interface FloatingEmoji {
  id: number;
  emoji: string;
  x: number;
  rot: string;
}

interface ConfettiParticle {
  id: number;
  dx: string;
  dy: string;
  color: string;
}

interface InningsSnapshot {
  team: string;
  runs: string;
  wickets: string;
  overs: string;
}

// ─────────────────────── Constants ───────────────────────
const POLL_DURATION = 30;

const REACTION_EMOJIS = ["🔥", "💀", "😱", "🏏", "👏", "⚡", "🎯", "🤯"];

const INITIAL_POLL = {
  question: "Who wins today's IPL match?",
  options: ["Team 1", "Team 2", "Super Over!"],
  votes: [0, 0, 0],
  timeLeft: POLL_DURATION,
  revealed: false,
  loadingNext: false,
};

const INITIAL_PREDICTIONS = [
  { id: 1, text: "Top scorer gets 50+", pick: null as "YES" | "NO" | null },
  { id: 2, text: "A wicket in the next 2 overs", pick: null as "YES" | "NO" | null },
  { id: 3, text: "Chasing team wins", pick: null as "YES" | "NO" | null },
];

// ─────────────────────── Helpers ───────────────────────
function momentBorderColor(type: MomentType) {
  if (type === "wicket" || type === "run_out") return "border-l-red-500";
  if (type === "six") return "border-l-orange-500";
  if (type === "four") return "border-l-yellow-400";
  if (type === "review") return "border-l-cyan-400";
  if (type === "over_complete") return "border-l-purple-500";
  return "border-l-slate-600";
}

function momentBg(type: MomentType): string {
  if (type === "wicket" || type === "run_out") return "hsla(0 84% 60% / 0.07)";
  if (type === "six") return "hsla(22 100% 60% / 0.07)";
  if (type === "four") return "hsla(48 96% 53% / 0.06)";
  if (type === "review") return "hsla(195 100% 42% / 0.06)";
  return "hsl(240 14% 10%)";
}

function hypeShift(type: MomentType): number {
  if (type === "six") return 9;
  if (type === "four") return 4;
  if (type === "wicket" || type === "run_out") return -7;
  if (type === "over_complete") return 2;
  return 0;
}

function generateConfetti(): ConfettiParticle[] {
  const colors = ["#ff6b35", "#00d4ff", "#22c55e", "#facc15", "#a78bfa"];
  return Array.from({ length: 18 }, (_, i) => ({
    id: i,
    dx: `${(Math.random() - 0.5) * 260}px`,
    dy: `${(Math.random() - 0.5) * 260}px`,
    color: colors[i % colors.length],
  }));
}

function buildMatchContext(match: IplMatch | null | undefined): string {
  if (!match) return "IPL 2026 match";
  const inn = match.innings ?? [];
  const scoreStr = inn.map((i) => `${i.team} ${i.runs}/${i.wickets} (${i.overs})`).join(", ");
  return `${match.t1} vs ${match.t2}. ${scoreStr}. Status: ${match.status ?? "Live"}`;
}

function buildFallbackMoments(match: IplMatch | null | undefined): Omit<Moment, "id">[] {
  const t1 = match?.t1 ?? "Team A";
  const t2 = match?.t2 ?? "Team B";
  return [
    { over: "—", emoji: "🏏", text: `SIX! ${t1} batter launches one over deep midwicket for a maximum!`, type: "six" },
    { over: "—", emoji: "💀", text: `WICKET! ${t2} take a crucial breakthrough — huge moment!`, type: "wicket" },
    { over: "—", emoji: "🏏", text: `FOUR! Stunning cover drive finds the boundary off the inside edge!`, type: "four" },
    { over: "—", emoji: "🎯", text: `DRS Review called — third umpire checks the edge — decision stands!`, type: "review" },
    { over: "—", emoji: "💀", text: `RUNOUT! Brilliant direct hit from mid-on ends the partnership!`, type: "run_out" },
  ];
}

function computeMoodLabel(hype: number, match: IplMatch | null | undefined): { label: string; color: string } {
  if (!match?.innings?.length) return { label: "WARMING UP", color: "hsl(240 5% 50%)" };
  if (hype >= 85) return { label: "ELECTRIC", color: "hsl(22 100% 60%)" };
  if (hype >= 70) return { label: "INTENSE", color: "hsl(48 96% 53%)" };
  if (hype >= 50) return { label: "BUILDING", color: "hsl(142 71% 45%)" };
  return { label: "QUIET", color: "hsl(195 100% 42%)" };
}

// ─────────────────────── Score flash hook ───────────────────────
function useScoreFlash() {
  const [flashClass, setFlashClass] = useState<"" | "animate-scoreFlashRuns" | "animate-scoreFlashWicket">("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = useCallback((type: "runs" | "wicket") => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setFlashClass(type === "runs" ? "animate-scoreFlashRuns" : "animate-scoreFlashWicket");
    timerRef.current = setTimeout(() => setFlashClass(""), 950);
  }, []);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  return { flashClass, flash };
}

// ─────────────────────── Skeleton components ───────────────────────
function MomentSkeleton() {
  return (
    <div className="rounded-r-lg p-4 border-l-4 border-l-slate-700 overflow-hidden" style={{ background: "hsl(240 14% 10%)" }}>
      <div className="flex gap-3 items-start">
        <div className="w-8 h-8 rounded animate-shimmer flex-shrink-0" />
        <div className="flex-1 flex flex-col gap-2">
          <div className="h-3 w-16 rounded animate-shimmer" />
          <div className="h-4 w-full rounded animate-shimmer" />
        </div>
      </div>
    </div>
  );
}

// ─────────────────────── Match Header ───────────────────────
function MatchHeader({
  match,
  hypeLevel,
  scoreFlashClass,
}: {
  match: IplMatch | null | undefined;
  hypeLevel: number;
  scoreFlashClass: string;
}) {
  const mood = computeMoodLabel(hypeLevel, match);

  if (!match) {
    return (
      <div className="flex items-center gap-3 text-muted-foreground text-sm">
        <div className="w-4 h-4 border-2 border-t-transparent rounded-full animate-spinLoader" style={{ borderColor: "hsl(22 100% 60%)", borderTopColor: "transparent" }} />
        <span>Connecting to live IPL data…</span>
      </div>
    );
  }

  const isLive = match.ms === "live";
  const msColor = isLive ? "hsl(0 84% 60%)" : match.ms === "fixture" ? "hsl(48 96% 53%)" : "hsl(240 5% 50%)";
  const msLabel = isLive ? "LIVE" : match.ms === "fixture" ? "UPCOMING" : "RESULT";

  return (
    <div className="flex flex-col md:flex-row md:items-center gap-3 w-full flex-wrap">
      {/* Brand + status */}
      <div className="flex items-center gap-2.5 flex-shrink-0">
        <h1 className="text-2xl font-bold tracking-[0.15em] text-primary" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
          FANPULSE
        </h1>
        {isLive && <div className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulseDot" />}
        <span className="text-xs font-bold tracking-widest px-2 py-0.5 rounded"
          style={{ color: msColor, border: `1px solid ${msColor}`, fontFamily: "'Rajdhani', sans-serif" }}>
          {msLabel}
        </span>
      </div>

      {/* Teams + scores */}
      <div className="flex items-center gap-2 flex-wrap md:ml-2">
        <TeamBadge img={match.t1img} name={match.t1} color="hsl(22 100% 60%)" />
        <div className="flex flex-col items-center mx-1">
          <span className="text-xs text-muted-foreground font-medium" style={{ fontFamily: "'Rajdhani', sans-serif" }}>VS</span>
        </div>
        <TeamBadge img={match.t2img} name={match.t2} color="hsl(195 100% 42%)" />

        {match.innings && match.innings.length > 0 && (
          <div className={`flex items-center gap-2 ml-2 ${scoreFlashClass}`}>
            <span className="text-muted-foreground">|</span>
            {match.innings.map((inn, i) => (
              <span key={i} className="font-bold text-sm" style={{ fontFamily: "'Rajdhani', sans-serif", color: i === 0 ? "hsl(22 100% 70%)" : "hsl(195 100% 55%)" }}>
                {inn.runs}/{inn.wickets}
                {inn.overs && <span className="text-muted-foreground font-normal text-xs"> ({inn.overs})</span>}
                {i < match.innings.length - 1 && <span className="text-muted-foreground mx-1 font-normal">·</span>}
              </span>
            ))}
          </div>
        )}

        {match.status && (
          <span className="text-xs text-muted-foreground ml-1 max-w-[200px] truncate hidden xl:block">
            {match.status}
          </span>
        )}
      </div>

      {/* Hype meter */}
      <div className="flex items-center gap-2 md:ml-auto flex-shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-bold tracking-widest text-muted-foreground hidden sm:block" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
            CROWD
          </span>
          <span className="text-xs font-bold px-1.5 py-0.5 rounded" style={{ fontFamily: "'Rajdhani', sans-serif", color: mood.color, border: `1px solid ${mood.color}`, background: `${mood.color}18` }}>
            {mood.label}
          </span>
        </div>
        <div className="w-28 sm:w-36 h-2.5 rounded-full overflow-hidden" style={{ background: "hsl(240 14% 18%)" }}>
          <div className="h-full rounded-full transition-all duration-700"
            style={{ width: `${hypeLevel}%`, background: `linear-gradient(90deg, hsl(22 100% 45%), hsl(22 100% 65%))` }} />
        </div>
        <span className="font-bold text-primary text-sm w-9 text-right" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
          {hypeLevel}%
        </span>
      </div>
    </div>
  );
}

function TeamBadge({ img, name, color }: { img?: string; name: string; color: string }) {
  return (
    <div className="flex items-center gap-1.5">
      {img && (
        <img src={img} alt={name} className="w-6 h-6 rounded-full object-cover ring-1 ring-white/20"
          onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
      )}
      <span className="font-bold text-sm" style={{ fontFamily: "'Rajdhani', sans-serif", color }}>
        {name}
      </span>
    </div>
  );
}

// ─────────────────────── Upcoming fixtures ───────────────────────
function UpcomingMatches({ matches }: { matches: IplMatch[] }) {
  if (!matches.length) return null;
  return (
    <div className="rounded-xl border border-border p-4" style={{ background: "hsl(240 14% 10%)" }}>
      <h3 className="font-bold text-xs text-muted-foreground mb-3 tracking-[0.15em]" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
        UPCOMING FIXTURES
      </h3>
      <div className="flex flex-col gap-2">
        {matches.map((m) => {
          const dt = new Date(m.dateTimeGMT);
          const local = dt.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
          return (
            <div key={m.id} className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                {m.t1img && <img src={m.t1img} alt={m.t1} className="w-4 h-4 rounded-full flex-shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}
                <span className="truncate text-foreground font-medium">{m.t1}</span>
                <span className="text-muted-foreground flex-shrink-0 text-[10px]">vs</span>
                {m.t2img && <img src={m.t2img} alt={m.t2} className="w-4 h-4 rounded-full flex-shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}
                <span className="truncate text-foreground font-medium">{m.t2}</span>
              </div>
              <span className="text-muted-foreground whitespace-nowrap flex-shrink-0">{local}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────── Wicket overlay ───────────────────────
function WicketOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <div className="fixed inset-0 pointer-events-none z-[100] flex items-center justify-center">
      {/* Red screen flash */}
      <div className="absolute inset-0 bg-red-600 animate-wicketScreenFlash" />
      {/* Shockwave rings */}
      {[0, 120, 240].map((delay) => (
        <div key={delay} className="absolute w-40 h-40 rounded-full border-red-500 animate-wicketShockwave"
          style={{ animationDelay: `${delay}ms`, borderStyle: "solid" }} />
      ))}
      {/* WICKET text */}
      <div className="relative z-10 text-center animate-fadeSlideUp" style={{ animationDelay: "80ms" }}>
        <div className="text-5xl font-black tracking-widest text-white drop-shadow-lg" style={{ fontFamily: "'Rajdhani', sans-serif", textShadow: "0 0 40px hsl(0 84% 60%)" }}>
          💀 WICKET!
        </div>
      </div>
    </div>
  );
}

// ─────────────────────── Main component ───────────────────────
export default function FanPulse() {
  const queryClient = useQueryClient();

  const { data: cricketData, isLoading: cricketLoading } = useGetIplMatches({
    query: {
      queryKey: getGetIplMatchesQueryKey(),
      refetchInterval: 30_000,
      staleTime: 28_000,
      retry: 2,
    },
  });

  const featured = cricketData?.featured ?? null;
  const upcoming = cricketData?.upcoming ?? [];

  // ── Score change detection ──
  const prevInningsRef = useRef<InningsSnapshot[] | null>(null);
  const { flashClass: scoreFlashClass, flash: triggerScoreFlash } = useScoreFlash();
  const [showWicketOverlay, setShowWicketOverlay] = useState(false);
  const wicketOverlayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const cur = featured?.innings;
    if (!cur || !prevInningsRef.current) {
      prevInningsRef.current = cur ? [...cur] : null;
      return;
    }
    const prev = prevInningsRef.current;
    for (let i = 0; i < cur.length; i++) {
      const prevInn = prev[i];
      if (!prevInn) continue;
      const runsChanged = parseInt(cur[i].runs || "0") > parseInt(prevInn.runs || "0");
      const wicketFell = parseInt(cur[i].wickets || "0") > parseInt(prevInn.wickets || "0");
      if (wicketFell) {
        triggerScoreFlash("wicket");
        if (wicketOverlayTimerRef.current) clearTimeout(wicketOverlayTimerRef.current);
        setShowWicketOverlay(true);
        wicketOverlayTimerRef.current = setTimeout(() => setShowWicketOverlay(false), 2200);
      } else if (runsChanged) {
        triggerScoreFlash("runs");
      }
    }
    prevInningsRef.current = [...cur];
  }, [featured?.innings, triggerScoreFlash]);

  useEffect(() => () => { if (wicketOverlayTimerRef.current) clearTimeout(wicketOverlayTimerRef.current); }, []);

  // ── State ──
  const [moments, setMoments] = useState<Moment[]>([]);
  const [hypeLevel, setHypeLevel] = useState(72);
  const [poll, setPoll] = useState(INITIAL_POLL);
  const [confettiParticles, setConfettiParticles] = useState<ConfettiParticle[]>([]);
  const [hotTake, setHotTake] = useState("");
  const [submittedTake, setSubmittedTake] = useState("");
  const [aiJudgment, setAiJudgment] = useState<string | null>(null);
  const [judging, setJudging] = useState(false);
  const [predictions, setPredictions] = useState(INITIAL_PREDICTIONS);
  const [aiInsight, setAiInsight] = useState<string | null>(null);
  const [loadingInsight, setLoadingInsight] = useState(false);
  const [floatingEmojis, setFloatingEmojis] = useState<FloatingEmoji[]>([]);
  const floatingEmojiIdRef = useRef(0);

  const callClaude = useCallClaude();
  const momentIdRef = useRef(1);
  const callClaudeRef = useRef(callClaude);
  useEffect(() => { callClaudeRef.current = callClaude; }, [callClaude]);
  const featuredRef = useRef(featured);
  useEffect(() => { featuredRef.current = featured; }, [featured]);

  // ── Seed state from real match data ──
  const momentsSeededRef = useRef(false);
  useEffect(() => {
    if (momentsSeededRef.current || !featured) return;
    momentsSeededRef.current = true;
    const fallback = buildFallbackMoments(featured);
    setMoments(fallback.slice(0, 3).map((m) => ({ ...m, id: momentIdRef.current++ })));
    setPoll((prev) => ({
      ...prev,
      question: `Who wins — ${featured.t1} or ${featured.t2}?`,
      options: [`${featured.t1} wins`, `${featured.t2} wins`, "Super Over!"],
    }));
    if (featured.ms === "live") {
      const chasing = featured.innings?.[1]?.team ?? featured.t2;
      const defending = featured.innings?.[0]?.team ?? featured.t1;
      setPredictions([
        { id: 1, text: `${chasing} top scorer crosses 50`, pick: null },
        { id: 2, text: "A wicket falls in the next 2 overs", pick: null },
        { id: 3, text: `${defending} defend successfully`, pick: null },
      ]);
    } else {
      setPredictions([
        { id: 1, text: `${featured.t1} post 180+`, pick: null },
        { id: 2, text: "Match decided in last 3 overs", pick: null },
        { id: 3, text: `${featured.t2} wins`, pick: null },
      ]);
    }
  }, [featured]);

  // ── Hype fluctuation ──
  useEffect(() => {
    const interval = setInterval(() => {
      setHypeLevel((prev) => Math.min(100, Math.max(20, prev + Math.floor(Math.random() * 11) - 5)));
    }, 3500);
    return () => clearInterval(interval);
  }, []);

  // ── AI moment generator ──
  useEffect(() => {
    const interval = setInterval(async () => {
      const match = featuredRef.current;
      const ctx = buildMatchContext(match);
      try {
        const result = await callClaudeRef.current.mutateAsync({
          data: {
            system: 'You are a live IPL cricket commentator AI. Return ONE match moment as raw JSON only, no markdown, no explanation: {"over":"NUMBER.BALL","emoji":"SINGLE_EMOJI","text":"exciting commentary under 22 words","type":"wicket|six|four|run_out|review|over_complete"}',
            user: `Live match context: ${ctx}. Generate an exciting moment right now.`,
            max_tokens: 160,
          },
        });
        const cleaned = (result.text ?? "").replace(/```json|```/g, "").trim();
        const data = JSON.parse(cleaned);
        const type: MomentType = (["wicket", "six", "four", "run_out", "review", "over_complete"].includes(data.type) ? data.type : "other") as MomentType;
        const newMoment: Moment = {
          id: momentIdRef.current++,
          over: data.over || "—",
          emoji: data.emoji || "⚡",
          text: data.text || "Exciting passage of play!",
          type,
        };
        setMoments((prev) => [newMoment, ...prev].slice(0, 9));
        const shift = hypeShift(type);
        if (shift !== 0) setHypeLevel((prev) => Math.min(100, Math.max(20, prev + shift)));

        // Trigger wicket overlay from AI moment too
        if (type === "wicket" || type === "run_out") {
          if (wicketOverlayTimerRef.current) clearTimeout(wicketOverlayTimerRef.current);
          setShowWicketOverlay(true);
          wicketOverlayTimerRef.current = setTimeout(() => setShowWicketOverlay(false), 2200);
        }
      } catch {
        const fallback = buildFallbackMoments(featuredRef.current);
        const f = fallback[Math.floor(Math.random() * fallback.length)];
        setMoments((prev) => [{ ...f, id: momentIdRef.current++ }, ...prev].slice(0, 9));
        setHypeLevel((prev) => Math.min(100, Math.max(20, prev + hypeShift(f.type))));
      }
    }, 22_000);
    return () => clearInterval(interval);
  }, []);

  // ── Poll countdown ──
  useEffect(() => {
    const interval = setInterval(() => {
      setPoll((prev) => {
        if (prev.revealed || prev.loadingNext) return prev;
        if (prev.timeLeft <= 1) return { ...prev, timeLeft: 0, revealed: true };
        return { ...prev, timeLeft: prev.timeLeft - 1 };
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const fetchNextPoll = useCallback(async () => {
    setPoll((prev) => ({ ...prev, loadingNext: true }));
    try {
      const ctx = buildMatchContext(featuredRef.current);
      const result = await callClaudeRef.current.mutateAsync({
        data: {
          system: 'Generate an exciting IPL cricket fan poll as raw JSON only, no markdown: {"question":"...","options":["opt1","opt2","opt3"]}. Keep options under 6 words each.',
          user: `Match context: ${ctx}. Make it exciting and cricket-specific.`,
          max_tokens: 160,
        },
      });
      const cleaned = (result.text ?? "").replace(/```json|```/g, "").trim();
      const data = JSON.parse(cleaned);
      setPoll({
        question: data.question ?? "Who takes the next wicket?",
        options: Array.isArray(data.options) && data.options.length === 3 ? data.options : ["Team A strikes", "Team B fights back", "It's a tie!"],
        votes: [0, 0, 0],
        timeLeft: POLL_DURATION,
        revealed: false,
        loadingNext: false,
      });
    } catch {
      const m = featuredRef.current;
      setPoll({
        question: `Next boundary goes to?`,
        options: [m?.t1 ?? "Team A", m?.t2 ?? "Team B", "Either team!"],
        votes: [0, 0, 0],
        timeLeft: POLL_DURATION,
        revealed: false,
        loadingNext: false,
      });
    }
  }, []);

  const pollRevealedRef = useRef(false);
  useEffect(() => {
    if (!poll.revealed || pollRevealedRef.current) return;
    pollRevealedRef.current = true;
    setConfettiParticles(generateConfetti());
    const t1 = setTimeout(() => setConfettiParticles([]), 950);
    const t2 = setTimeout(() => { pollRevealedRef.current = false; fetchNextPoll(); }, 5500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [poll.revealed, fetchNextPoll]);

  // ── Focus refetch ──
  useEffect(() => {
    const onFocus = () => queryClient.invalidateQueries({ queryKey: getGetIplMatchesQueryKey() });
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [queryClient]);

  // ── Vote ──
  const handleVote = (index: number) => {
    if (poll.revealed || poll.loadingNext) return;
    setPoll((prev) => {
      const newVotes = [...prev.votes];
      newVotes[index]++;
      return { ...prev, votes: newVotes, revealed: true };
    });
  };

  // ── Hot take ──
  const handleTakeSubmit = async () => {
    if (!hotTake.trim() || judging) return;
    const take = hotTake.trim();
    setSubmittedTake(take);
    setHotTake("");
    setAiJudgment(null);
    setJudging(true);
    try {
      const result = await callClaudeRef.current.mutateAsync({
        data: {
          system: "You are a savage but funny IPL cricket pundit AI. Rate this fan's hot take in max 2 punchy sentences under 35 words. Use an emoji rating: 🔥🔥🔥 (elite take), 🔥🔥 (decent), 🔥 (basic), ❄️ (ice cold take). Be brutally entertaining and cricket-specific.",
          user: `Hot take: '${take}' | Match: ${buildMatchContext(featuredRef.current)}`,
          max_tokens: 160,
        },
      });
      setAiJudgment(result.text ?? "🔥 Connection dropped.");
    } catch {
      setAiJudgment("❄️ Terrible take. My circuits froze trying to process it.");
    } finally {
      setJudging(false);
    }
  };

  // ── Predictions ──
  const handlePrediction = (id: number, pick: "YES" | "NO") => {
    setPredictions((prev) => prev.map((p) => (p.id === id ? { ...p, pick } : p)));
  };

  const allPredictionsLocked = predictions.every((p) => p.pick !== null);

  const handleGetInsight = async () => {
    if (loadingInsight) return;
    setLoadingInsight(true);
    setAiInsight(null);
    try {
      const picksDesc = predictions.map((p) => `${p.text}: ${p.pick}`).join("; ");
      const result = await callClaudeRef.current.mutateAsync({
        data: {
          system: "You are an IPL cricket analytics AI commentator. Give a sharp, confident 2-sentence prediction insight under 45 words. Reference the actual match context and specific player/team dynamics.",
          user: `Fan predictions: ${picksDesc}. Match: ${buildMatchContext(featuredRef.current)}`,
          max_tokens: 160,
        },
      });
      setAiInsight(result.text ?? "Insight unavailable.");
    } catch {
      setAiInsight("Cricket gods are unpredictable. The numbers point both ways.");
    } finally {
      setLoadingInsight(false);
    }
  };

  // ── Floating emoji reactions ──
  const handleReactionClick = (emoji: string) => {
    const id = floatingEmojiIdRef.current++;
    const x = 10 + Math.random() * 80;
    const rot = `${(Math.random() - 0.5) * 40}deg`;
    setFloatingEmojis((prev) => [...prev, { id, emoji, x, rot }]);
    setTimeout(() => setFloatingEmojis((prev) => prev.filter((e) => e.id !== id)), 1700);
    setHypeLevel((prev) => Math.min(100, prev + 2));
  };

  const maxVotes = Math.max(...poll.votes, 1);
  const totalVotes = poll.votes.reduce((a, b) => a + b, 0);

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden relative" style={{ fontFamily: "'Inter', sans-serif" }}>

      {/* ── Ambient stadium glow ── */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute top-[-20%] left-[10%] w-[600px] h-[600px] rounded-full animate-stadiumBreathe"
          style={{ background: "radial-gradient(circle, hsla(22 100% 60% / 0.06) 0%, transparent 70%)" }} />
        <div className="absolute bottom-[-10%] right-[5%] w-[500px] h-[500px] rounded-full animate-stadiumBreathe"
          style={{ background: "radial-gradient(circle, hsla(195 100% 42% / 0.05) 0%, transparent 70%)", animationDelay: "2s" }} />
      </div>

      {/* ── Wicket overlay ── */}
      <WicketOverlay visible={showWicketOverlay} />

      {/* ── Floating emoji reactions ── */}
      <div className="fixed bottom-20 left-0 right-0 pointer-events-none z-50">
        {floatingEmojis.map((fe) => (
          <div key={fe.id} className="absolute text-3xl animate-emojiRise"
            style={{ left: `${fe.x}%`, bottom: 0, "--rot": fe.rot } as React.CSSProperties}>
            {fe.emoji}
          </div>
        ))}
      </div>

      {/* ── HEADER ── */}
      <header className="sticky top-0 z-40 border-b border-border px-4 py-3 md:px-6"
        style={{ background: "hsla(240 14% 8% / 0.97)", backdropFilter: "blur(12px)" }}>
        <MatchHeader match={featured} hypeLevel={hypeLevel} scoreFlashClass={scoreFlashClass} />
      </header>

      {/* ── MAIN GRID ── */}
      <main className="relative z-10 max-w-[1440px] mx-auto p-4 md:p-6 grid grid-cols-1 md:grid-cols-12 gap-6">

        {/* ── LEFT: LIVE MOMENTS + REACTIONS ── */}
        <section className="md:col-span-5 flex flex-col gap-4">

          {/* Section title */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xl">⚡</span>
              <h2 className="text-2xl font-bold text-white tracking-wide" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                LIVE MOMENTS
              </h2>
              {cricketLoading && (
                <div className="w-3.5 h-3.5 border-2 border-t-transparent rounded-full animate-spinLoader ml-1"
                  style={{ borderColor: "hsl(22 100% 60%)", borderTopColor: "transparent" }} />
              )}
            </div>
            <span className="text-xs text-muted-foreground" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
              AI-POWERED · LIVE
            </span>
          </div>

          {/* Moments list */}
          <div className="flex flex-col gap-3">
            {moments.length === 0 ? (
              <>
                <MomentSkeleton />
                <MomentSkeleton />
                <MomentSkeleton />
              </>
            ) : (
              moments.map((m, i) => (
                <div key={m.id}
                  className={`rounded-r-lg p-3 md:p-4 border-l-4 ${momentBorderColor(m.type)} shadow-md animate-slideInLeft flex gap-3 items-start transition-all`}
                  style={{
                    background: momentBg(m.type),
                    animationDelay: `${i === 0 ? 0 : 0}ms`,
                    opacity: i > 5 ? 0.6 : 1,
                  }}>
                  <div className="text-2xl mt-0.5 flex-shrink-0">{m.emoji}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-bold text-secondary text-xs tracking-widest" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                        OVER {m.over}
                      </span>
                      {i === 0 && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded tracking-widest"
                          style={{ fontFamily: "'Rajdhani', sans-serif", background: "hsla(22 100% 60% / 0.15)", color: "hsl(22 100% 60%)" }}>
                          LATEST
                        </span>
                      )}
                    </div>
                    <p className="font-medium text-sm leading-snug">{m.text}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Fan reaction bar */}
          <div className="rounded-xl border border-border p-4" style={{ background: "hsl(240 14% 10%)" }}>
            <h3 className="font-bold text-xs text-muted-foreground mb-3 tracking-widest" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
              FAN REACTIONS — TAP TO REACT LIVE
            </h3>
            <div className="flex flex-wrap gap-2">
              {REACTION_EMOJIS.map((emoji) => (
                <button key={emoji} onClick={() => handleReactionClick(emoji)}
                  className="text-2xl p-2 rounded-lg transition-all hover:scale-125 active:scale-95"
                  style={{ background: "hsl(240 14% 14%)", border: "1px solid hsl(240 14% 22%)" }}
                  title={`React with ${emoji}`}>
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          {/* Upcoming fixtures */}
          {upcoming.length > 0 && <UpcomingMatches matches={upcoming} />}
        </section>

        {/* ── RIGHT: PANELS ── */}
        <section className="md:col-span-7 flex flex-col gap-6">

          {/* ─ PULSE POLL ─ */}
          <div className="border border-border rounded-xl p-4 md:p-6 relative overflow-hidden"
            style={{ background: "hsl(240 14% 10%)" }}>

            {/* Confetti */}
            {confettiParticles.length > 0 && (
              <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
                {confettiParticles.map((p) => (
                  <div key={p.id} className="absolute w-2.5 h-2.5 rounded-sm animate-confettiFly"
                    style={{ left: "50%", top: "40%", backgroundColor: p.color, "--dx": p.dx, "--dy": p.dy } as React.CSSProperties} />
                ))}
              </div>
            )}

            <div className="flex justify-between items-start mb-4">
              <div>
                <h2 className="text-xl font-bold flex items-center gap-2" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                  🔥 PULSE POLL
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">Vote before the clock runs out!</p>
              </div>
              {!poll.revealed && !poll.loadingNext && (
                <div className="relative w-12 h-12 flex-shrink-0 flex items-center justify-center">
                  <svg className="w-12 h-12" style={{ transform: "rotate(-90deg)" }} viewBox="0 0 44 44">
                    <circle cx="22" cy="22" r="18" stroke="hsl(240 14% 18%)" strokeWidth="3" fill="none" />
                    <circle cx="22" cy="22" r="18" stroke="hsl(22 100% 60%)" strokeWidth="3" fill="none" strokeLinecap="round"
                      strokeDasharray="113.1"
                      strokeDashoffset={113.1 - 113.1 * (poll.timeLeft / POLL_DURATION)}
                      style={{ transition: "stroke-dashoffset 1s linear" }} />
                  </svg>
                  <span className="absolute font-bold text-sm text-primary" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                    {poll.timeLeft}
                  </span>
                </div>
              )}
            </div>

            <p className="text-base md:text-lg font-semibold mb-4">{poll.question}</p>

            {poll.loadingNext ? (
              <div className="flex items-center justify-center py-10 gap-3">
                <div className="w-5 h-5 border-2 border-t-transparent rounded-full animate-spinLoader"
                  style={{ borderColor: "hsl(22 100% 60%)", borderTopColor: "transparent" }} />
                <span className="text-muted-foreground text-sm">Generating next poll…</span>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {poll.options.map((opt, i) => {
                  const isWinner = poll.revealed && poll.votes[i] === maxVotes && poll.votes[i] > 0;
                  const pct = poll.revealed && totalVotes > 0 ? Math.round((poll.votes[i] / totalVotes) * 100) : 0;
                  return (
                    <button key={i} disabled={poll.revealed}
                      onClick={() => handleVote(i)}
                      className={`relative w-full text-left p-3.5 rounded-lg transition-all overflow-hidden border ${isWinner ? "animate-glowPulse" : ""} ${!poll.revealed ? "hover:scale-[1.01] hover:border-primary/50" : "cursor-default"}`}
                      style={{ borderColor: isWinner ? "hsl(22 100% 60%)" : "hsl(240 14% 20%)", background: "hsl(240 14% 13%)" }}>
                      {poll.revealed && (
                        <div className="absolute top-0 left-0 h-full rounded-lg"
                          style={{ width: `${pct}%`, background: isWinner ? "hsla(22 100% 60% / 0.22)" : "hsla(240 5% 94% / 0.06)", transition: "width 0.7s cubic-bezier(0.22,1,0.36,1)" }} />
                      )}
                      <div className="relative z-10 flex justify-between items-center gap-2">
                        <span className="font-medium text-sm md:text-base leading-snug">{opt}</span>
                        {poll.revealed && (
                          <div className="flex items-center gap-1.5">
                            {isWinner && <span className="text-primary text-sm">👑</span>}
                            <span className="font-bold text-sm whitespace-nowrap" style={{ fontFamily: "'Rajdhani', sans-serif", color: isWinner ? "hsl(22 100% 60%)" : "hsl(240 5% 65%)" }}>
                              {pct}%
                            </span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* ─ HOT TAKE BATTLE ─ */}
          <div className="border border-border rounded-xl p-4 md:p-6" style={{ background: "hsl(240 14% 10%)" }}>
            <div className="mb-4">
              <h2 className="text-xl font-bold flex items-center gap-2" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                🎤 HOT TAKE BATTLE
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">Drop your take. AI judges it ruthlessly.</p>
            </div>

            <div className="relative mb-3">
              <textarea value={hotTake} onChange={(e) => setHotTake(e.target.value)}
                placeholder="e.g. CSK can't win without Dhoni scoring a ton…"
                maxLength={120}
                className="w-full text-foreground border rounded-md p-3 min-h-[84px] focus:outline-none transition-colors resize-none text-sm"
                style={{
                  background: "hsl(240 14% 14%)",
                  borderColor: hotTake.length >= 110 ? "hsl(0 84% 60%)" : hotTake.length > 0 ? "hsl(22 100% 60%)" : "hsl(240 14% 22%)",
                }}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleTakeSubmit(); }}
              />
              <span className="absolute bottom-2 right-2 text-xs"
                style={{ color: hotTake.length >= 110 ? "hsl(0 84% 60%)" : "hsl(240 5% 50%)", fontFamily: "'Rajdhani', sans-serif" }}>
                {hotTake.length}/120
              </span>
            </div>

            <button onClick={handleTakeSubmit} disabled={judging || !hotTake.trim()}
              className="w-full text-white font-bold tracking-widest py-2.5 rounded-md transition-all disabled:opacity-50 disabled:cursor-not-allowed hover:scale-[1.02] hover:brightness-110"
              style={{ fontFamily: "'Rajdhani', sans-serif", background: "linear-gradient(135deg, hsl(22 100% 55%), hsl(22 100% 65%))" }}>
              SUBMIT TAKE
            </button>

            {(judging || aiJudgment) && (
              <div className="mt-4 rounded-lg p-4 relative animate-fadeSlideUp"
                style={{ border: "1px solid hsla(195 100% 42% / 0.4)", boxShadow: "0 0 16px hsla(195 100% 42% / 0.12)", background: "hsl(240 14% 7%)" }}>
                <div className="absolute -top-3.5 left-4 px-2 text-xl" style={{ background: "hsl(240 14% 7%)" }}>🤖</div>
                {judging ? (
                  <div className="flex items-center gap-1.5 pt-2 px-1">
                    {[0, 0.18, 0.36].map((delay, i) => (
                      <div key={i} className="w-2 h-2 rounded-full animate-bounceTyping"
                        style={{ background: "hsl(195 100% 42%)", animationDelay: `${delay}s` }} />
                    ))}
                    <span className="text-xs text-muted-foreground ml-1">AI is judging…</span>
                  </div>
                ) : (
                  <div className="pt-2">
                    <p className="text-xs mb-2 italic text-muted-foreground">"{submittedTake}"</p>
                    <p className="text-sm font-medium leading-snug">{aiJudgment}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ─ PREDICTIONS ─ */}
          <div className="border border-border rounded-xl p-4 md:p-6" style={{ background: "hsl(240 14% 10%)" }}>
            <div className="flex justify-between items-center mb-4">
              <div>
                <h2 className="text-xl font-bold flex items-center gap-2" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                  🎯 YOUR PREDICTIONS
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">Lock in your calls before it happens.</p>
              </div>
              <span className="font-bold text-sm px-2 py-1 rounded"
                style={{ fontFamily: "'Rajdhani', sans-serif", color: "hsl(195 100% 42%)", background: "hsla(195 100% 42% / 0.1)", border: "1px solid hsla(195 100% 42% / 0.3)" }}>
                {predictions.filter((p) => p.pick !== null).length}/{predictions.length} LOCKED
              </span>
            </div>

            <div className="flex flex-col gap-3 mb-5">
              {predictions.map((p) => (
                <div key={p.id}
                  className="flex items-center justify-between p-3.5 rounded-lg border transition-all duration-300"
                  style={{
                    borderColor: p.pick === "YES" ? "hsla(142 71% 45% / 0.5)" : p.pick === "NO" ? "hsla(0 84% 60% / 0.5)" : "hsl(240 14% 20%)",
                    background: p.pick === "YES" ? "hsla(142 71% 45% / 0.06)" : p.pick === "NO" ? "hsla(0 84% 60% / 0.06)" : "hsl(240 14% 13%)",
                  }}>
                  <span className="font-medium text-sm flex-1 pr-3 leading-snug">{p.text}</span>
                  {p.pick !== null ? (
                    <div className="flex items-center gap-2 animate-fadeSlideUp flex-shrink-0">
                      <span className="font-bold text-sm" style={{ fontFamily: "'Rajdhani', sans-serif", color: p.pick === "YES" ? "hsl(142 71% 45%)" : "hsl(0 84% 60%)" }}>
                        {p.pick === "YES" ? "✓ YES" : "✗ NO"}
                      </span>
                    </div>
                  ) : (
                    <div className="flex gap-2 flex-shrink-0">
                      <button onClick={() => handlePrediction(p.id, "YES")}
                        className="px-3 py-1.5 rounded font-bold text-sm transition-all hover:scale-105 active:scale-95"
                        style={{ fontFamily: "'Rajdhani', sans-serif", background: "hsla(142 71% 45% / 0.15)", color: "hsl(142 71% 45%)", border: "1px solid hsla(142 71% 45% / 0.3)" }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsl(142 71% 45%)"; (e.currentTarget as HTMLButtonElement).style.color = "#fff"; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsla(142 71% 45% / 0.15)"; (e.currentTarget as HTMLButtonElement).style.color = "hsl(142 71% 45%)"; }}>
                        YES
                      </button>
                      <button onClick={() => handlePrediction(p.id, "NO")}
                        className="px-3 py-1.5 rounded font-bold text-sm transition-all hover:scale-105 active:scale-95"
                        style={{ fontFamily: "'Rajdhani', sans-serif", background: "hsla(0 84% 60% / 0.15)", color: "hsl(0 84% 60%)", border: "1px solid hsla(0 84% 60% / 0.3)" }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsl(0 84% 60%)"; (e.currentTarget as HTMLButtonElement).style.color = "#fff"; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsla(0 84% 60% / 0.15)"; (e.currentTarget as HTMLButtonElement).style.color = "hsl(0 84% 60%)"; }}>
                        NO
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {allPredictionsLocked && !aiInsight && (
              <button onClick={handleGetInsight} disabled={loadingInsight}
                className="w-full font-bold tracking-widest py-2.5 rounded-md transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed hover:scale-[1.01]"
                style={{
                  fontFamily: "'Rajdhani', sans-serif",
                  border: "1px solid hsl(195 100% 42%)",
                  color: "hsl(195 100% 42%)",
                  background: "hsla(195 100% 42% / 0.05)",
                }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsla(195 100% 42% / 0.12)"; (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 0 18px hsla(195 100% 42% / 0.25)"; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsla(195 100% 42% / 0.05)"; (e.currentTarget as HTMLButtonElement).style.boxShadow = "none"; }}>
                {loadingInsight ? (
                  <>
                    <div className="w-4 h-4 border-2 border-t-transparent rounded-full animate-spinLoader"
                      style={{ borderColor: "hsl(195 100% 42%)", borderTopColor: "transparent" }} />
                    <span>Analyzing…</span>
                  </>
                ) : "🧠 GET AI INSIGHT"}
              </button>
            )}

            {aiInsight && (
              <div className="rounded-lg p-4 relative animate-fadeSlideUp"
                style={{ border: "1px solid hsla(195 100% 42% / 0.4)", background: "hsla(195 100% 42% / 0.05)", boxShadow: "0 0 18px hsla(195 100% 42% / 0.1)" }}>
                <div className="absolute -top-3.5 left-4 px-2 text-lg" style={{ background: "hsl(240 14% 10%)" }}>🧠</div>
                <p className="text-sm font-medium pt-1 leading-relaxed">{aiInsight}</p>
              </div>
            )}
          </div>

        </section>
      </main>
    </div>
  );
}

