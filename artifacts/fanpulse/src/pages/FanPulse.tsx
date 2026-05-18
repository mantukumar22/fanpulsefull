import { useState, useEffect, useRef, useCallback } from "react";
import { useCallClaude, useGetIplMatches, getGetIplMatchesQueryKey } from "@workspace/api-client-react";
import type { IplMatch } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

type MomentType = "wicket" | "six" | "four" | "run_out" | "review" | "over_complete" | "other";

interface Moment {
  id: number;
  over: string;
  emoji: string;
  text: string;
  type: MomentType;
}

interface ConfettiParticle {
  id: number;
  dx: string;
  dy: string;
  color: string;
}

const INITIAL_POLL = {
  question: "Who wins today's IPL match?",
  options: ["Team 1", "Team 2", "Super Over!"],
  votes: [0, 0, 0],
  timeLeft: 30,
  revealed: false,
  loadingNext: false,
};

const INITIAL_PREDICTIONS = [
  { id: 1, text: "Top scorer gets 50+", pick: null as "YES" | "NO" | null },
  { id: 2, text: "A wicket in the next 2 overs", pick: null as "YES" | "NO" | null },
  { id: 3, text: "Chasing team wins", pick: null as "YES" | "NO" | null },
];

function momentBorderColor(type: MomentType) {
  if (type === "wicket" || type === "run_out") return "border-l-destructive";
  if (type === "six") return "border-l-primary";
  if (type === "four") return "border-l-yellow-400";
  if (type === "review") return "border-l-secondary";
  return "border-l-border";
}

function hypeShift(type: MomentType): number {
  if (type === "six") return 8;
  if (type === "four") return 4;
  if (type === "wicket" || type === "run_out") return -6;
  return 0;
}

function generateConfetti(): ConfettiParticle[] {
  const colors = ["#ff6b35", "#00d4ff", "#22c55e", "#facc15"];
  return Array.from({ length: 14 }, (_, i) => ({
    id: i,
    dx: `${(Math.random() - 0.5) * 220}px`,
    dy: `${(Math.random() - 0.5) * 220}px`,
    color: colors[i % colors.length],
  }));
}

function buildMatchContext(match: IplMatch | null | undefined): string {
  if (!match) return "IPL 2026 match";
  const inn = match.innings ?? [];
  const scoreStr = inn.map((i) => `${i.team} ${i.runs}/${i.wickets} (${i.overs})`).join(", ");
  return `${match.t1} vs ${match.t2}. ${scoreStr}. Status: ${match.status}`;
}

function buildFallbackMoments(match: IplMatch | null | undefined): Omit<Moment, "id">[] {
  const t1 = match?.t1 ?? "Team A";
  const t2 = match?.t2 ?? "Team B";
  return [
    { over: "—", emoji: "🏏", text: `SIX! ${t1} batter launches one over deep midwicket!`, type: "six" },
    { over: "—", emoji: "💀", text: `WICKET! ${t2} take a crucial breakthrough!`, type: "wicket" },
    { over: "—", emoji: "🏏", text: `FOUR! Stunning cover drive finds the boundary!`, type: "four" },
    { over: "—", emoji: "🎯", text: `DRS Review called — decision stands!`, type: "review" },
    { over: "—", emoji: "💀", text: `RUNOUT! Brilliant direct hit ends the innings!`, type: "run_out" },
  ];
}

function MatchHeader({ match, hypeLevel }: { match: IplMatch | null | undefined; hypeLevel: number }) {
  if (!match) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground text-sm">
        <div className="w-4 h-4 border-2 border-t-transparent rounded-full animate-spinLoader" style={{ borderColor: "hsl(22 100% 60%)", borderTopColor: "transparent" }} />
        Loading IPL data…
      </div>
    );
  }

  const msColor = match.ms === "live" ? "hsl(0 84% 60%)" : match.ms === "fixture" ? "hsl(48 96% 53%)" : "hsl(240 5% 50%)";
  const msLabel = match.ms === "live" ? "LIVE" : match.ms === "fixture" ? "UPCOMING" : "RESULT";

  return (
    <div className="flex flex-col md:flex-row md:items-center gap-3 w-full md:w-auto flex-wrap">
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-bold tracking-wider text-primary" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
          FANPULSE
        </h1>
        {match.ms === "live" && <div className="w-2.5 h-2.5 rounded-full bg-destructive animate-pulseDot" />}
        <span className="text-xs font-bold tracking-widest px-1.5 py-0.5 rounded" style={{ color: msColor, border: `1px solid ${msColor}`, fontFamily: "'Rajdhani', sans-serif" }}>
          {msLabel}
        </span>
      </div>
      <div className="flex items-center gap-2 flex-wrap" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
        <div className="flex items-center gap-1.5">
          {match.t1img && <img src={match.t1img} alt={match.t1} className="w-6 h-6 rounded-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}
          <span className="font-bold text-base text-primary">{match.t1}</span>
        </div>
        <span className="text-muted-foreground">vs</span>
        <div className="flex items-center gap-1.5">
          {match.t2img && <img src={match.t2img} alt={match.t2} className="w-6 h-6 rounded-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}
          <span className="font-bold text-base text-yellow-400">{match.t2}</span>
        </div>
        {match.innings && match.innings.length > 0 && (
          <>
            <span className="text-muted-foreground mx-1">|</span>
            {match.innings.map((inn, i) => (
              <span key={i} className="text-secondary font-bold text-sm">
                {inn.runs}/{inn.wickets}
                {inn.overs && <span className="text-muted-foreground font-normal"> ({inn.overs})</span>}
                {i < match.innings.length - 1 && <span className="text-muted-foreground mx-1">·</span>}
              </span>
            ))}
          </>
        )}
      </div>
      {match.status && (
        <span className="text-xs text-muted-foreground max-w-xs truncate hidden lg:block">{match.status}</span>
      )}
      <div className="flex items-center gap-3 w-full md:w-64 md:ml-auto">
        <span className="font-bold text-sm text-muted-foreground whitespace-nowrap" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
          CROWD HYPE
        </span>
        <div className="flex-1 h-3 rounded-full overflow-hidden" style={{ background: "hsl(240 14% 14%)" }}>
          <div className="h-full rounded-full bg-primary" style={{ width: `${hypeLevel}%`, transition: "width 0.8s ease" }} />
        </div>
        <span className="font-bold text-primary w-9 text-right" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
          {hypeLevel}%
        </span>
      </div>
    </div>
  );
}

function UpcomingMatches({ matches }: { matches: IplMatch[] }) {
  if (!matches.length) return null;
  return (
    <div className="rounded-xl border border-border p-4" style={{ background: "hsl(240 14% 10%)" }}>
      <h3 className="font-bold text-sm text-muted-foreground mb-3 tracking-widest" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
        UPCOMING IPL FIXTURES
      </h3>
      <div className="flex flex-col gap-2">
        {matches.map((m) => {
          const dt = new Date(m.dateTimeGMT);
          const local = dt.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
          return (
            <div key={m.id} className="flex items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 min-w-0">
                {m.t1img && <img src={m.t1img} alt={m.t1} className="w-5 h-5 rounded-full object-cover flex-shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}
                <span className="truncate text-foreground font-medium">{m.t1}</span>
                <span className="text-muted-foreground flex-shrink-0">vs</span>
                {m.t2img && <img src={m.t2img} alt={m.t2} className="w-5 h-5 rounded-full object-cover flex-shrink-0" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />}
                <span className="truncate text-foreground font-medium">{m.t2}</span>
              </div>
              <span className="text-xs text-muted-foreground whitespace-nowrap flex-shrink-0">{local}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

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
  const matchContext = buildMatchContext(featured);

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

  const callClaude = useCallClaude();
  const momentIdRef = useRef(1);
  const callClaudeRef = useRef(callClaude);
  useEffect(() => { callClaudeRef.current = callClaude; }, [callClaude]);

  const featuredRef = useRef(featured);
  useEffect(() => { featuredRef.current = featured; }, [featured]);

  // Seed initial moments from real match data once loaded
  const momentsSeededRef = useRef(false);
  useEffect(() => {
    if (momentsSeededRef.current || !featured) return;
    momentsSeededRef.current = true;
    const fallback = buildFallbackMoments(featured);
    const seeded = fallback.slice(0, 3).map((m) => ({ ...m, id: momentIdRef.current++ }));
    setMoments(seeded);
    // Seed poll with real teams
    setPoll((prev) => ({
      ...prev,
      question: `Who wins — ${featured.t1} or ${featured.t2}?`,
      options: [`${featured.t1} dominate`, `${featured.t2} pull off a heist`, "Super Over!"],
    }));
    // Seed predictions with real team context
    if (featured.ms === "live") {
      const batting = featured.innings?.[1]?.team ?? featured.t2;
      const bowling = featured.innings?.[0]?.team ?? featured.t1;
      setPredictions([
        { id: 1, text: `${batting} top scorer gets 50+`, pick: null },
        { id: 2, text: "A wicket falls in the next 2 overs", pick: null },
        { id: 3, text: `${batting} wins the chase`, pick: null },
      ]);
    } else {
      setPredictions([
        { id: 1, text: `${featured.t1} post 180+`, pick: null },
        { id: 2, text: "Match decided in last 3 overs", pick: null },
        { id: 3, text: `${featured.t2} wins`, pick: null },
      ]);
    }
  }, [featured]);

  // Hype fluctuation
  useEffect(() => {
    const interval = setInterval(() => {
      setHypeLevel((prev) => Math.min(100, Math.max(20, prev + Math.floor(Math.random() * 11) - 5)));
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  // AI moment generator — anchored to real match context
  useEffect(() => {
    const interval = setInterval(async () => {
      const match = featuredRef.current;
      const ctx = buildMatchContext(match);
      try {
        const result = await callClaudeRef.current.mutateAsync({
          data: {
            system: 'You are a live IPL cricket commentator AI. Return ONE match moment as raw JSON only, no markdown: {"over":"NUMBER.BALL","emoji":"SINGLE_EMOJI","text":"exciting description under 20 words","type":"wicket|six|four|run_out|review|over_complete"}',
            user: `Generate an exciting IPL moment. Match context: ${ctx}`,
            max_tokens: 150,
          },
        });
        const cleaned = (result.text ?? "").replace(/```json|```/g, "").trim();
        const data = JSON.parse(cleaned);
        const type: MomentType = data.type || "other";
        const newMoment: Moment = {
          id: momentIdRef.current++,
          over: data.over || "—",
          emoji: data.emoji || "⚡",
          text: data.text || "Exciting passage of play!",
          type,
        };
        setMoments((prev) => [newMoment, ...prev].slice(0, 8));
        const shift = hypeShift(type);
        if (shift !== 0) setHypeLevel((prev) => Math.min(100, Math.max(20, prev + shift)));
      } catch {
        const fallback = buildFallbackMoments(match);
        const f = fallback[Math.floor(Math.random() * fallback.length)];
        setMoments((prev) => [{ ...f, id: momentIdRef.current++ }, ...prev].slice(0, 8));
        setHypeLevel((prev) => Math.min(100, Math.max(20, prev + hypeShift(f.type))));
      }
    }, 20000);
    return () => clearInterval(interval);
  }, []);

  // Poll countdown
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
    const ctx = buildMatchContext(featuredRef.current);
    try {
      const result = await callClaudeRef.current.mutateAsync({
        data: {
          system: 'Generate an IPL cricket fan poll as raw JSON only: {"question":"...","options":["opt1","opt2","opt3"]}',
          user: `Match context: ${ctx}. Make it exciting and relevant.`,
          max_tokens: 150,
        },
      });
      const cleaned = (result.text ?? "").replace(/```json|```/g, "").trim();
      const data = JSON.parse(cleaned);
      setPoll({
        question: data.question || "Who takes the next wicket?",
        options: Array.isArray(data.options) && data.options.length === 3 ? data.options : ["Team A", "Team B", "A draw!"],
        votes: [0, 0, 0],
        timeLeft: 30,
        revealed: false,
        loadingNext: false,
      });
    } catch {
      const m = featuredRef.current;
      setPoll({
        question: `Who wins — ${m?.t1 ?? "Team A"} or ${m?.t2 ?? "Team B"}?`,
        options: [m?.t1 ?? "Team A", m?.t2 ?? "Team B", "Super Over!"],
        votes: [0, 0, 0],
        timeLeft: 30,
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
    const t1 = setTimeout(() => setConfettiParticles([]), 900);
    const t2 = setTimeout(() => { pollRevealedRef.current = false; fetchNextPoll(); }, 5000);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [poll.revealed, fetchNextPoll]);

  // Refresh cricket data from server (already handled by refetchInterval on the query)
  // Also invalidate when tab regains focus
  useEffect(() => {
    const onFocus = () => queryClient.invalidateQueries({ queryKey: getGetIplMatchesQueryKey() });
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [queryClient]);

  const handleVote = (index: number) => {
    if (poll.revealed || poll.loadingNext) return;
    setPoll((prev) => {
      const newVotes = [...prev.votes];
      newVotes[index]++;
      return { ...prev, votes: newVotes, revealed: true };
    });
  };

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
          system: "You are a savage but funny IPL cricket pundit AI judge. Rate this fan hot take in max 2 sentences, under 35 words. Use emoji ratings: 🔥🔥🔥 (fire), 🔥🔥 (decent), ❄️ (cold take). Be brutally entertaining.",
          user: `Hot take: '${take}' | Match: ${matchContext}`,
          max_tokens: 150,
        },
      });
      setAiJudgment(result.text ?? "🔥 Connection dropped.");
    } catch {
      setAiJudgment("❄️ Terrible take. My circuits froze trying to process it.");
    } finally {
      setJudging(false);
    }
  };

  const handlePrediction = (id: number, pick: "YES" | "NO") => {
    setPredictions((prev) => prev.map((p) => (p.id === id ? { ...p, pick } : p)));
  };

  const allPredictionsLocked = predictions.every((p) => p.pick !== null);

  const handleGetInsight = async () => {
    if (loadingInsight) return;
    setLoadingInsight(true);
    setAiInsight(null);
    try {
      const picksDesc = predictions.map((p) => `${p.text}: ${p.pick}`).join(", ");
      const result = await callClaudeRef.current.mutateAsync({
        data: {
          system: "You are an IPL cricket analytics AI. Give a sharp 2-sentence prediction insight. Under 45 words. Be confident and specific.",
          user: `Fan predictions: ${picksDesc}. Match context: ${matchContext}`,
          max_tokens: 150,
        },
      });
      setAiInsight(result.text ?? "Insight unavailable.");
    } catch {
      setAiInsight("Analytics failed. Cricket is gloriously unpredictable.");
    } finally {
      setLoadingInsight(false);
    }
  };

  const maxVotes = Math.max(...poll.votes, 1);
  const totalVotes = poll.votes.reduce((a, b) => a + b, 0);

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden" style={{ fontFamily: "'Inter', sans-serif" }}>

      {/* HEADER */}
      <header
        className="sticky top-0 z-50 border-b border-border shadow-lg px-4 py-3 md:px-6"
        style={{ background: "hsl(240 14% 10%)" }}
      >
        <MatchHeader match={featured} hypeLevel={hypeLevel} />
      </header>

      <main className="max-w-[1440px] mx-auto p-4 md:p-6 grid grid-cols-1 md:grid-cols-12 gap-6">

        {/* LEFT: LIVE MOMENTS */}
        <section className="md:col-span-5 flex flex-col gap-4">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xl">⚡</span>
            <h2 className="text-2xl font-bold text-white" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
              LIVE MOMENTS
            </h2>
            {cricketLoading && (
              <div className="w-3.5 h-3.5 border-2 border-t-transparent rounded-full animate-spinLoader ml-1" style={{ borderColor: "hsl(22 100% 60%)", borderTopColor: "transparent" }} />
            )}
          </div>

          {moments.length === 0 ? (
            <div className="rounded-r-lg p-6 border-l-4 border-l-border text-muted-foreground text-sm animate-pulse" style={{ background: "hsl(240 14% 10%)" }}>
              Fetching live match moments…
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {moments.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-r-lg p-3 md:p-4 border-l-4 ${momentBorderColor(m.type)} shadow-md animate-slideInLeft flex gap-3 items-start`}
                  style={{ background: "hsl(240 14% 10%)" }}
                  data-testid={`moment-card-${m.id}`}
                >
                  <div className="text-2xl mt-0.5 flex-shrink-0">{m.emoji}</div>
                  <div className="flex-1 min-w-0">
                    <span className="font-bold text-secondary text-sm block mb-1" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                      Over {m.over}
                    </span>
                    <p className="font-medium text-sm md:text-base leading-snug">{m.text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Upcoming fixtures below moments */}
          {upcoming.length > 0 && (
            <div className="mt-2">
              <UpcomingMatches matches={upcoming} />
            </div>
          )}
        </section>

        {/* RIGHT: PANELS */}
        <section className="md:col-span-7 flex flex-col gap-6">

          {/* PANEL A: PULSE POLL */}
          <div className="border border-border rounded-xl p-4 md:p-6 relative overflow-hidden" style={{ background: "hsl(240 14% 10%)" }}>
            {confettiParticles.length > 0 && (
              <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
                {confettiParticles.map((p) => (
                  <div
                    key={p.id}
                    className="absolute w-2 h-2 rounded-sm animate-confettiFly"
                    style={{ left: "50%", top: "40%", backgroundColor: p.color, "--dx": p.dx, "--dy": p.dy } as React.CSSProperties}
                  />
                ))}
              </div>
            )}
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold flex items-center gap-2" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                🔥 PULSE POLL
              </h2>
              {!poll.revealed && !poll.loadingNext && (
                <div className="relative w-12 h-12 flex items-center justify-center flex-shrink-0">
                  <svg className="w-12 h-12" style={{ transform: "rotate(-90deg)" }} viewBox="0 0 44 44">
                    <circle cx="22" cy="22" r="18" stroke="hsl(240 14% 18%)" strokeWidth="3" fill="none" />
                    <circle cx="22" cy="22" r="18" stroke="hsl(22 100% 60%)" strokeWidth="3" fill="none" strokeLinecap="round"
                      strokeDasharray="113.1" strokeDashoffset={113.1 - 113.1 * (poll.timeLeft / 30)}
                      style={{ transition: "stroke-dashoffset 1s linear" }} />
                  </svg>
                  <span className="absolute font-bold text-sm text-primary" style={{ fontFamily: "'Rajdhani', sans-serif" }}>{poll.timeLeft}</span>
                </div>
              )}
            </div>

            <p className="text-base md:text-lg font-medium mb-4" data-testid="poll-question">{poll.question}</p>

            {poll.loadingNext ? (
              <div className="flex items-center justify-center py-8 gap-3">
                <div className="w-5 h-5 border-2 border-t-transparent rounded-full animate-spinLoader" style={{ borderColor: "hsl(22 100% 60%)", borderTopColor: "transparent" }} />
                <span className="text-muted-foreground text-sm">Generating next poll…</span>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {poll.options.map((opt, i) => {
                  const isWinner = poll.revealed && poll.votes[i] === maxVotes && poll.votes[i] > 0;
                  const pct = poll.revealed && totalVotes > 0 ? Math.round((poll.votes[i] / totalVotes) * 100) : 0;
                  return (
                    <button
                      key={i}
                      disabled={poll.revealed}
                      onClick={() => handleVote(i)}
                      className={`relative w-full text-left p-3 rounded-lg transition-all overflow-hidden border ${isWinner ? "animate-glowPulse" : ""} ${poll.revealed ? "cursor-default" : "cursor-pointer"}`}
                      style={{ borderColor: isWinner ? "hsl(22 100% 60%)" : "hsl(240 14% 20%)", background: poll.revealed ? "transparent" : "hsl(240 14% 13%)" }}
                      data-testid={`poll-option-${i}`}
                    >
                      {poll.revealed && (
                        <div className="absolute top-0 left-0 h-full rounded-lg" style={{ width: `${pct}%`, background: isWinner ? "hsla(22 100% 60% / 0.25)" : "hsla(240 5% 94% / 0.07)", transition: "width 0.6s ease-out" }} />
                      )}
                      <div className="relative z-10 flex justify-between items-center gap-2">
                        <span className="font-medium text-sm md:text-base leading-snug">{opt}</span>
                        {poll.revealed && <span className="font-bold text-sm whitespace-nowrap" style={{ fontFamily: "'Rajdhani', sans-serif" }}>{pct}%</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* PANEL B: HOT TAKE BATTLE */}
          <div className="border border-border rounded-xl p-4 md:p-6" style={{ background: "hsl(240 14% 10%)" }}>
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
              🎤 HOT TAKE BATTLE
            </h2>
            <div className="relative mb-3">
              <textarea
                value={hotTake}
                onChange={(e) => setHotTake(e.target.value)}
                placeholder="Drop your IPL hot take... (120 chars max)"
                maxLength={120}
                className="w-full text-foreground border rounded-md p-3 min-h-[80px] focus:outline-none transition-colors resize-none text-sm"
                style={{ background: "hsl(240 14% 14%)", borderColor: hotTake.length >= 110 ? "hsl(0 84% 60%)" : "hsl(240 14% 22%)" }}
                data-testid="input-hottake"
              />
              <span className="absolute bottom-2 right-2 text-xs" style={{ color: hotTake.length >= 110 ? "hsl(0 84% 60%)" : "hsl(240 5% 50%)", fontFamily: "'Rajdhani', sans-serif" }}>
                {hotTake.length}/120
              </span>
            </div>
            <button
              onClick={handleTakeSubmit}
              disabled={judging || !hotTake.trim()}
              className="w-full text-white font-bold tracking-wide py-2.5 rounded-md transition-transform disabled:opacity-50 disabled:cursor-not-allowed hover:scale-[1.02]"
              style={{ fontFamily: "'Rajdhani', sans-serif", background: "hsl(22 100% 60%)" }}
              data-testid="btn-submit-take"
            >
              SUBMIT TAKE
            </button>
            {(judging || aiJudgment) && (
              <div className="mt-4 rounded-lg p-4 relative animate-fadeSlideUp" style={{ border: "1px solid hsla(195 100% 42% / 0.5)", boxShadow: "0 0 12px hsla(195 100% 42% / 0.15)", background: "hsl(240 14% 7%)" }}>
                <div className="absolute -top-3 left-4 px-2 text-xl" style={{ background: "hsl(240 14% 7%)" }}>🤖</div>
                {judging ? (
                  <div className="flex items-center gap-1.5 pt-2 px-2 h-8">
                    {[0, 0.15, 0.3].map((delay, i) => (
                      <div key={i} className="w-2 h-2 rounded-full animate-bounceTyping" style={{ background: "hsl(195 100% 42%)", animationDelay: `${delay}s` }} />
                    ))}
                  </div>
                ) : (
                  <div className="pt-2">
                    <p className="text-xs mb-1.5 italic" style={{ color: "hsl(240 5% 50%)" }}>"{submittedTake}"</p>
                    <p className="text-sm font-medium leading-snug">{aiJudgment}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* PANEL C: PREDICTIONS */}
          <div className="border border-border rounded-xl p-4 md:p-6" style={{ background: "hsl(240 14% 10%)" }}>
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold flex items-center gap-2" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                🎯 YOUR PREDICTIONS
              </h2>
              <span className="font-bold text-sm px-2 py-0.5 rounded" style={{ fontFamily: "'Rajdhani', sans-serif", color: "hsl(195 100% 42%)", background: "hsla(195 100% 42% / 0.1)" }}>
                {predictions.filter((p) => p.pick !== null).length}/3 locked
              </span>
            </div>
            <div className="flex flex-col gap-3 mb-5">
              {predictions.map((p) => (
                <div key={p.id} className="flex items-center justify-between p-3 rounded-md border transition-colors"
                  style={{
                    borderColor: p.pick === "YES" ? "hsla(142 71% 45% / 0.5)" : p.pick === "NO" ? "hsla(0 84% 60% / 0.5)" : "hsl(240 14% 20%)",
                    background: p.pick === "YES" ? "hsla(142 71% 45% / 0.06)" : p.pick === "NO" ? "hsla(0 84% 60% / 0.06)" : "hsl(240 14% 13%)",
                  }}
                  data-testid={`prediction-card-${p.id}`}
                >
                  <span className="font-medium text-sm flex-1 pr-3">{p.text}</span>
                  {p.pick !== null ? (
                    <div className="flex items-center gap-2 animate-fadeSlideUp">
                      <span className="font-bold text-sm" style={{ fontFamily: "'Rajdhani', sans-serif", color: p.pick === "YES" ? "hsl(142 71% 45%)" : "hsl(0 84% 60%)" }}>
                        {p.pick}
                      </span>
                      <div className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold" style={{ background: "hsl(240 5% 94%)", color: "hsl(240 14% 6%)" }}>✓</div>
                    </div>
                  ) : (
                    <div className="flex gap-2 flex-shrink-0">
                      <button onClick={() => handlePrediction(p.id, "YES")} className="px-3 py-1 rounded font-bold text-sm transition-all hover:scale-105"
                        style={{ fontFamily: "'Rajdhani', sans-serif", background: "hsla(142 71% 45% / 0.15)", color: "hsl(142 71% 45%)" }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsl(142 71% 45%)"; (e.currentTarget as HTMLButtonElement).style.color = "#fff"; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsla(142 71% 45% / 0.15)"; (e.currentTarget as HTMLButtonElement).style.color = "hsl(142 71% 45%)"; }}
                        data-testid={`btn-pred-yes-${p.id}`}>YES</button>
                      <button onClick={() => handlePrediction(p.id, "NO")} className="px-3 py-1 rounded font-bold text-sm transition-all hover:scale-105"
                        style={{ fontFamily: "'Rajdhani', sans-serif", background: "hsla(0 84% 60% / 0.15)", color: "hsl(0 84% 60%)" }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsl(0 84% 60%)"; (e.currentTarget as HTMLButtonElement).style.color = "#fff"; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsla(0 84% 60% / 0.15)"; (e.currentTarget as HTMLButtonElement).style.color = "hsl(0 84% 60%)"; }}
                        data-testid={`btn-pred-no-${p.id}`}>NO</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {allPredictionsLocked && !aiInsight && (
              <button onClick={handleGetInsight} disabled={loadingInsight}
                className="w-full font-bold tracking-wide py-2.5 rounded-md transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                style={{ fontFamily: "'Rajdhani', sans-serif", border: "1px solid hsl(195 100% 42%)", color: "hsl(195 100% 42%)", background: "transparent" }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsla(195 100% 42% / 0.1)"; (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 0 15px hsla(195 100% 42% / 0.3)"; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; (e.currentTarget as HTMLButtonElement).style.boxShadow = "none"; }}
                data-testid="btn-get-insight">
                {loadingInsight ? (
                  <><div className="w-4 h-4 border-2 border-t-transparent rounded-full animate-spinLoader" style={{ borderColor: "hsl(195 100% 42%)", borderTopColor: "transparent" }} /><span>Analyzing…</span></>
                ) : "GET AI INSIGHT"}
              </button>
            )}
            {aiInsight && (
              <div className="rounded-lg p-4 relative animate-fadeSlideUp" style={{ border: "1px solid hsla(195 100% 42% / 0.5)", background: "hsla(195 100% 42% / 0.05)", boxShadow: "0 0 15px hsla(195 100% 42% / 0.1)" }}>
                <div className="absolute -top-3 left-4 px-2 text-xl" style={{ background: "hsl(240 14% 10%)" }}>🧠</div>
                <p className="text-sm font-medium pt-1 leading-relaxed">{aiInsight}</p>
              </div>
            )}
          </div>

        </section>
      </main>
    </div>
  );
}
