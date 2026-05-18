import { useState, useEffect, useRef, useCallback } from "react";
import { useCallClaude } from "@workspace/api-client-react";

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

const INITIAL_MOMENTS: Moment[] = [
  { id: 1, over: "15.3", emoji: "🏏", text: "SIX! Hardik smashes over long-on, ball lands in the upper tier!", type: "six" },
  { id: 2, over: "14.1", emoji: "💀", text: "WICKET! Kohli gone for 67, caught at deep midwicket!", type: "wicket" },
  { id: 3, over: "13.6", emoji: "🏏", text: "FOUR! Surya finds the gap at cover, effortless timing", type: "four" },
  { id: 4, over: "12.2", emoji: "🎯", text: "DRS Review! RCB challenge the LBW — ball tracking shows out, review lost!", type: "review" },
];

const FALLBACK_MOMENTS: Omit<Moment, "id">[] = [
  { over: "16.1", emoji: "💀", text: "WICKET! Run out! Direct hit from Jadeja — gone for a duck!", type: "run_out" },
  { over: "16.4", emoji: "🏏", text: "SIX! Pollard goes downtown — 96 metres into the crowd!", type: "six" },
  { over: "17.0", emoji: "⚡", text: "End of over 17. MI 158/4. Need 31 off 18.", type: "over_complete" },
  { over: "17.3", emoji: "🏏", text: "FOUR! Rohit cuts hard past point — boundary!", type: "four" },
  { over: "18.1", emoji: "💀", text: "WICKET! Bumrah yorker, castles the stumps — bowled!", type: "wicket" },
];

const INITIAL_POLL = {
  question: "Can MI chase 189 in this chase?",
  options: ["Yes, Hardik will finish it!", "No, CSK bowling too tight", "Super Over incoming!"],
  votes: [0, 0, 0],
  timeLeft: 30,
  revealed: false,
  loadingNext: false,
};

const INITIAL_PREDICTIONS = [
  { id: 1, text: "Hardik scores 50+ this innings", pick: null as "YES" | "NO" | null },
  { id: 2, text: "A wicket falls in the next 2 overs", pick: null as "YES" | "NO" | null },
  { id: 3, text: "MI win the match", pick: null as "YES" | "NO" | null },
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

export default function FanPulse() {
  const [moments, setMoments] = useState<Moment[]>(INITIAL_MOMENTS);
  const [hypeLevel, setHypeLevel] = useState(78);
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
  const momentIdRef = useRef(5);

  // Stable ref so useEffect closures don't capture stale mutation objects
  const callClaudeRef = useRef(callClaude);
  useEffect(() => { callClaudeRef.current = callClaude; }, [callClaude]);

  // Hype Fluctuation — random drift every 3s
  useEffect(() => {
    const interval = setInterval(() => {
      setHypeLevel((prev) => {
        const drift = Math.floor(Math.random() * 11) - 5;
        return Math.min(100, Math.max(20, prev + drift));
      });
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  // Fetch next poll via stable ref — avoids race conditions
  const fetchNextPoll = useCallback(async () => {
    setPoll((prev) => ({ ...prev, loadingNext: true }));
    try {
      const result = await callClaudeRef.current.mutateAsync({
        data: {
          system: 'Generate an IPL cricket fan poll as raw JSON only: {"question":"...","options":["opt1","opt2","opt3"]}',
          user: "Match: MI vs CSK, over 15.3, MI need 47 off 27 balls, Hardik batting on 38",
          max_tokens: 150,
        },
      });
      const cleaned = (result.text ?? "").replace(/```json|```/g, "").trim();
      const data = JSON.parse(cleaned);
      setPoll({
        question: data.question || "Who wins this thriller?",
        options: Array.isArray(data.options) && data.options.length === 3
          ? data.options
          : ["Mumbai Indians", "Chennai Super Kings", "Super Over!"],
        votes: [0, 0, 0],
        timeLeft: 30,
        revealed: false,
        loadingNext: false,
      });
    } catch {
      setPoll({
        question: "Who finishes it for MI?",
        options: ["Hardik Pandya", "Rohit Sharma", "Tim David"],
        votes: [0, 0, 0],
        timeLeft: 30,
        revealed: false,
        loadingNext: false,
      });
    }
  }, []);

  // Moment Auto-Generator — stable interval, callClaudeRef never changes
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const result = await callClaudeRef.current.mutateAsync({
          data: {
            system:
              'You are a live IPL cricket commentator AI. Return ONE match moment as raw JSON only, no markdown: {"over":"NUMBER.BALL","emoji":"SINGLE_EMOJI","text":"exciting description under 20 words","type":"wicket|six|four|run_out|review|over_complete"}',
            user: "Generate a random exciting IPL moment. Match: MI vs CSK, over 15.3, MI chasing 189, currently 142/4.",
            max_tokens: 150,
          },
        });
        const cleaned = (result.text ?? "").replace(/```json|```/g, "").trim();
        const data = JSON.parse(cleaned);
        const type: MomentType = data.type || "other";
        const newMoment: Moment = {
          id: momentIdRef.current++,
          over: data.over || "16.0",
          emoji: data.emoji || "⚡",
          text: data.text || "Exciting passage of play!",
          type,
        };
        setMoments((prev) => [newMoment, ...prev].slice(0, 8));
        // Hype reacts to match events
        const shift = hypeShift(type);
        if (shift !== 0) {
          setHypeLevel((prev) => Math.min(100, Math.max(20, prev + shift)));
        }
      } catch {
        const fallback = FALLBACK_MOMENTS[Math.floor(Math.random() * FALLBACK_MOMENTS.length)];
        const newMoment: Moment = { ...fallback, id: momentIdRef.current++ };
        setMoments((prev) => [newMoment, ...prev].slice(0, 8));
        setHypeLevel((prev) => Math.min(100, Math.max(20, prev + hypeShift(fallback.type))));
      }
    }, 20000);
    return () => clearInterval(interval);
  }, []); // no deps — stable via ref

  // Poll Countdown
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

  // Poll post-reveal: confetti + refresh — runs once when revealed flips to true
  const pollRevealedRef = useRef(false);
  useEffect(() => {
    if (!poll.revealed || pollRevealedRef.current) return;
    pollRevealedRef.current = true;

    setConfettiParticles(generateConfetti());
    const clearConfetti = setTimeout(() => setConfettiParticles([]), 900);
    const refresh = setTimeout(() => {
      pollRevealedRef.current = false;
      fetchNextPoll();
    }, 5000);

    return () => {
      clearTimeout(clearConfetti);
      clearTimeout(refresh);
    };
  }, [poll.revealed, fetchNextPoll]);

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
          system:
            "You are a savage but funny IPL cricket pundit AI judge. Rate this fan hot take in max 2 sentences, under 35 words. Use emoji ratings: 🔥🔥🔥 (fire), 🔥🔥 (decent), ❄️ (cold take). Be brutally entertaining.",
          user: `Hot take: '${take}' | Match: MI vs CSK, over 15.3, MI 142/4 chasing 189`,
          max_tokens: 150,
        },
      });
      setAiJudgment(result.text ?? "🔥 Connection dropped, try again.");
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
          system:
            "You are an IPL cricket analytics AI. Give a sharp 2-sentence prediction insight. Under 45 words. Be confident and specific.",
          user: `Fan predictions: ${picksDesc}. Match: MI vs CSK, over 15.3, MI 142/4 chasing 189`,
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
      <header className="sticky top-0 z-50 border-b border-border shadow-lg flex flex-col md:flex-row md:items-center justify-between px-4 py-3 md:px-6 gap-3" style={{ background: "hsl(240 14% 10%)" }}>
        <div className="flex items-center justify-between w-full md:w-auto gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-wider text-primary" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
              FANPULSE
            </h1>
            <div className="w-2.5 h-2.5 rounded-full bg-destructive animate-pulseDot" />
            <span className="text-destructive text-xs font-bold tracking-widest">LIVE</span>
          </div>
          <div className="text-base md:text-lg font-semibold tracking-wide flex items-center gap-1 flex-wrap" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
            <span className="text-primary">MI</span>
            <span className="text-muted-foreground mx-1">vs</span>
            <span className="text-yellow-400">CSK</span>
            <span className="mx-2 text-muted-foreground">|</span>
            <span>Over 15.3</span>
            <span className="mx-2 text-muted-foreground">|</span>
            <span className="text-secondary font-bold">MI 142/4</span>
            <span className="text-muted-foreground text-sm ml-1">(need 47 off 27)</span>
          </div>
        </div>
        <div className="flex items-center gap-3 w-full md:w-72">
          <span className="font-bold text-sm text-muted-foreground whitespace-nowrap" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
            CROWD HYPE
          </span>
          <div className="flex-1 h-3 rounded-full overflow-hidden" style={{ background: "hsl(240 14% 14%)" }}>
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${hypeLevel}%`, transition: "width 0.8s ease" }}
            />
          </div>
          <span className="font-bold text-primary w-9 text-right" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
            {hypeLevel}%
          </span>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto p-4 md:p-6 grid grid-cols-1 md:grid-cols-12 gap-6">

        {/* LEFT COLUMN: LIVE MOMENTS */}
        <section className="md:col-span-5 flex flex-col gap-4">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xl">⚡</span>
            <h2 className="text-2xl font-bold text-white" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
              LIVE MOMENTS
            </h2>
          </div>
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
                  <span
                    className="font-bold text-secondary text-sm block mb-1"
                    style={{ fontFamily: "'Rajdhani', sans-serif" }}
                  >
                    Over {m.over}
                  </span>
                  <p className="font-medium text-sm md:text-base leading-snug" style={{ color: "hsl(240 5% 94%)" }}>
                    {m.text}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* RIGHT COLUMN */}
        <section className="md:col-span-7 flex flex-col gap-6">

          {/* PANEL A: PULSE POLL */}
          <div
            className="border border-border rounded-xl p-4 md:p-6 relative overflow-hidden"
            style={{ background: "hsl(240 14% 10%)" }}
          >
            {/* Confetti */}
            {confettiParticles.length > 0 && (
              <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
                {confettiParticles.map((p) => (
                  <div
                    key={p.id}
                    className="absolute w-2 h-2 rounded-sm animate-confettiFly"
                    style={{
                      left: "50%",
                      top: "40%",
                      backgroundColor: p.color,
                      "--dx": p.dx,
                      "--dy": p.dy,
                    } as React.CSSProperties}
                  />
                ))}
              </div>
            )}

            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold flex items-center gap-2" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                🔥 PULSE POLL
              </h2>
              {/* SVG countdown timer */}
              {!poll.revealed && !poll.loadingNext && (
                <div className="relative w-12 h-12 flex items-center justify-center flex-shrink-0">
                  <svg className="w-12 h-12" style={{ transform: "rotate(-90deg)" }} viewBox="0 0 44 44">
                    <circle cx="22" cy="22" r="18" stroke="hsl(240 14% 18%)" strokeWidth="3" fill="none" />
                    <circle
                      cx="22"
                      cy="22"
                      r="18"
                      stroke="hsl(22 100% 60%)"
                      strokeWidth="3"
                      fill="none"
                      strokeLinecap="round"
                      strokeDasharray="113.1"
                      strokeDashoffset={113.1 - 113.1 * (poll.timeLeft / 30)}
                      style={{ transition: "stroke-dashoffset 1s linear" }}
                    />
                  </svg>
                  <span
                    className="absolute font-bold text-sm text-primary"
                    style={{ fontFamily: "'Rajdhani', sans-serif" }}
                  >
                    {poll.timeLeft}
                  </span>
                </div>
              )}
              {(poll.revealed || poll.loadingNext) && (
                <span className="text-xs text-muted-foreground font-medium">
                  {poll.loadingNext ? "Loading next poll…" : "Results in"}
                </span>
              )}
            </div>

            <p className="text-base md:text-lg font-medium mb-4" data-testid="poll-question">
              {poll.question}
            </p>

            {poll.loadingNext ? (
              <div className="flex items-center justify-center py-8 gap-3">
                <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spinLoader" />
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
                      className={`relative w-full text-left p-3 rounded-lg transition-all overflow-hidden border ${
                        isWinner ? "animate-glowPulse" : ""
                      } ${poll.revealed ? "cursor-default" : "cursor-pointer"}`}
                      style={{
                        borderColor: isWinner
                          ? "hsl(22 100% 60%)"
                          : poll.revealed
                          ? "hsl(240 14% 20%)"
                          : "hsl(240 14% 20%)",
                        background: poll.revealed ? "transparent" : "hsl(240 14% 13%)",
                      }}
                      data-testid={`poll-option-${i}`}
                    >
                      {poll.revealed && (
                        <div
                          className="absolute top-0 left-0 h-full rounded-lg"
                          style={{
                            width: `${pct}%`,
                            background: isWinner
                              ? "hsla(22 100% 60% / 0.25)"
                              : "hsla(240 5% 94% / 0.07)",
                            transition: "width 0.6s ease-out",
                          }}
                        />
                      )}
                      <div className="relative z-10 flex justify-between items-center gap-2">
                        <span className="font-medium text-sm md:text-base leading-snug">{opt}</span>
                        {poll.revealed && (
                          <span className="font-bold text-sm whitespace-nowrap" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                            {pct}%
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* PANEL B: HOT TAKE BATTLE */}
          <div
            className="border border-border rounded-xl p-4 md:p-6"
            style={{ background: "hsl(240 14% 10%)" }}
          >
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
                style={{
                  background: "hsl(240 14% 14%)",
                  borderColor: hotTake.length >= 110 ? "hsl(0 84% 60%)" : "hsl(240 14% 22%)",
                }}
                data-testid="input-hottake"
              />
              <span
                className="absolute bottom-2 right-2 text-xs"
                style={{
                  color: hotTake.length >= 110 ? "hsl(0 84% 60%)" : "hsl(240 5% 50%)",
                  fontFamily: "'Rajdhani', sans-serif",
                }}
              >
                {hotTake.length}/120
              </span>
            </div>
            <button
              onClick={handleTakeSubmit}
              disabled={judging || !hotTake.trim()}
              className="w-full text-white font-bold tracking-wide py-2.5 rounded-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                fontFamily: "'Rajdhani', sans-serif",
                background: "hsl(22 100% 60%)",
                transform: judging || !hotTake.trim() ? "scale(1)" : undefined,
              }}
              onMouseEnter={(e) => { if (!judging && hotTake.trim()) (e.currentTarget as HTMLButtonElement).style.transform = "scale(1.03)"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.transform = "scale(1)"; }}
              data-testid="btn-submit-take"
            >
              SUBMIT TAKE
            </button>

            {(judging || aiJudgment) && (
              <div
                className="mt-4 rounded-lg p-4 relative animate-fadeSlideUp"
                style={{
                  border: "1px solid hsla(195 100% 42% / 0.5)",
                  boxShadow: "0 0 12px hsla(195 100% 42% / 0.15)",
                  background: "hsl(240 14% 7%)",
                }}
              >
                <div
                  className="absolute -top-3 left-4 px-2 text-xl"
                  style={{ background: "hsl(240 14% 7%)" }}
                >
                  🤖
                </div>
                {judging ? (
                  <div className="flex items-center gap-1.5 pt-2 px-2 h-8">
                    {[0, 0.15, 0.3].map((delay, i) => (
                      <div
                        key={i}
                        className="w-2 h-2 rounded-full animate-bounceTyping"
                        style={{ background: "hsl(195 100% 42%)", animationDelay: `${delay}s` }}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="pt-2">
                    <p className="text-xs mb-1.5 italic" style={{ color: "hsl(240 5% 50%)" }}>
                      "{submittedTake}"
                    </p>
                    <p className="text-sm font-medium leading-snug">{aiJudgment}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* PANEL C: PREDICTIONS */}
          <div
            className="border border-border rounded-xl p-4 md:p-6"
            style={{ background: "hsl(240 14% 10%)" }}
          >
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold flex items-center gap-2" style={{ fontFamily: "'Rajdhani', sans-serif" }}>
                🎯 YOUR PREDICTIONS
              </h2>
              <span
                className="font-bold text-sm px-2 py-0.5 rounded"
                style={{
                  fontFamily: "'Rajdhani', sans-serif",
                  color: "hsl(195 100% 42%)",
                  background: "hsla(195 100% 42% / 0.1)",
                }}
              >
                {predictions.filter((p) => p.pick !== null).length}/3 locked
              </span>
            </div>

            <div className="flex flex-col gap-3 mb-5">
              {predictions.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between p-3 rounded-md border transition-colors"
                  style={{
                    borderColor:
                      p.pick === "YES"
                        ? "hsla(142 71% 45% / 0.5)"
                        : p.pick === "NO"
                        ? "hsla(0 84% 60% / 0.5)"
                        : "hsl(240 14% 20%)",
                    background:
                      p.pick === "YES"
                        ? "hsla(142 71% 45% / 0.06)"
                        : p.pick === "NO"
                        ? "hsla(0 84% 60% / 0.06)"
                        : "hsl(240 14% 13%)",
                  }}
                  data-testid={`prediction-card-${p.id}`}
                >
                  <span className="font-medium text-sm flex-1 pr-3">{p.text}</span>
                  {p.pick !== null ? (
                    <div className="flex items-center gap-2 animate-fadeSlideUp">
                      <span
                        className="font-bold text-sm"
                        style={{
                          fontFamily: "'Rajdhani', sans-serif",
                          color: p.pick === "YES" ? "hsl(142 71% 45%)" : "hsl(0 84% 60%)",
                        }}
                      >
                        {p.pick}
                      </span>
                      <div
                        className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold"
                        style={{ background: "hsl(240 5% 94%)", color: "hsl(240 14% 6%)" }}
                      >
                        ✓
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2 flex-shrink-0">
                      <button
                        onClick={() => handlePrediction(p.id, "YES")}
                        className="px-3 py-1 rounded font-bold text-sm transition-all hover:scale-105"
                        style={{
                          fontFamily: "'Rajdhani', sans-serif",
                          background: "hsla(142 71% 45% / 0.15)",
                          color: "hsl(142 71% 45%)",
                        }}
                        onMouseEnter={(e) => {
                          (e.currentTarget as HTMLButtonElement).style.background = "hsl(142 71% 45%)";
                          (e.currentTarget as HTMLButtonElement).style.color = "#fff";
                        }}
                        onMouseLeave={(e) => {
                          (e.currentTarget as HTMLButtonElement).style.background = "hsla(142 71% 45% / 0.15)";
                          (e.currentTarget as HTMLButtonElement).style.color = "hsl(142 71% 45%)";
                        }}
                        data-testid={`btn-pred-yes-${p.id}`}
                      >
                        YES
                      </button>
                      <button
                        onClick={() => handlePrediction(p.id, "NO")}
                        className="px-3 py-1 rounded font-bold text-sm transition-all hover:scale-105"
                        style={{
                          fontFamily: "'Rajdhani', sans-serif",
                          background: "hsla(0 84% 60% / 0.15)",
                          color: "hsl(0 84% 60%)",
                        }}
                        onMouseEnter={(e) => {
                          (e.currentTarget as HTMLButtonElement).style.background = "hsl(0 84% 60%)";
                          (e.currentTarget as HTMLButtonElement).style.color = "#fff";
                        }}
                        onMouseLeave={(e) => {
                          (e.currentTarget as HTMLButtonElement).style.background = "hsla(0 84% 60% / 0.15)";
                          (e.currentTarget as HTMLButtonElement).style.color = "hsl(0 84% 60%)";
                        }}
                        data-testid={`btn-pred-no-${p.id}`}
                      >
                        NO
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {allPredictionsLocked && !aiInsight && (
              <button
                onClick={handleGetInsight}
                disabled={loadingInsight}
                className="w-full font-bold tracking-wide py-2.5 rounded-md transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                style={{
                  fontFamily: "'Rajdhani', sans-serif",
                  border: "1px solid hsl(195 100% 42%)",
                  color: "hsl(195 100% 42%)",
                  background: "transparent",
                  boxShadow: loadingInsight ? "0 0 15px hsla(195 100% 42% / 0.3)" : "none",
                }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "hsla(195 100% 42% / 0.1)"; (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 0 15px hsla(195 100% 42% / 0.3)"; }}
                onMouseLeave={(e) => { if (!loadingInsight) { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; (e.currentTarget as HTMLButtonElement).style.boxShadow = "none"; } }}
                data-testid="btn-get-insight"
              >
                {loadingInsight ? (
                  <>
                    <div
                      className="w-4 h-4 border-2 border-t-transparent rounded-full animate-spinLoader"
                      style={{ borderColor: "hsl(195 100% 42%)", borderTopColor: "transparent" }}
                    />
                    <span>Analyzing…</span>
                  </>
                ) : (
                  "GET AI INSIGHT"
                )}
              </button>
            )}

            {aiInsight && (
              <div
                className="rounded-lg p-4 relative animate-fadeSlideUp"
                style={{
                  border: "1px solid hsla(195 100% 42% / 0.5)",
                  background: "hsla(195 100% 42% / 0.05)",
                  boxShadow: "0 0 15px hsla(195 100% 42% / 0.1)",
                }}
              >
                <div
                  className="absolute -top-3 left-4 px-2 text-xl"
                  style={{ background: "hsl(240 14% 10%)" }}
                >
                  🧠
                </div>
                <p className="text-sm font-medium pt-1 leading-relaxed">{aiInsight}</p>
              </div>
            )}
          </div>

        </section>
      </main>
    </div>
  );
}
