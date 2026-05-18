import { useState, useEffect, useRef } from "react";
import { useCallClaude } from "@workspace/api-client-react";

type MomentType = "wicket" | "six" | "four" | "run_out" | "review" | "over_complete" | "other";

interface Moment {
  id: number;
  over: string;
  emoji: string;
  text: string;
  type: MomentType;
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
};

const INITIAL_PREDICTIONS = [
  { id: 1, text: "Hardik scores 50+ this innings", pick: null as "YES" | "NO" | null },
  { id: 2, text: "A wicket falls in the next 2 overs", pick: null as "YES" | "NO" | null },
  { id: 3, text: "MI win the match", pick: null as "YES" | "NO" | null },
];

export default function FanPulse() {
  const [moments, setMoments] = useState<Moment[]>(INITIAL_MOMENTS);
  const [hypeLevel, setHypeLevel] = useState(78);

  const [poll, setPoll] = useState(INITIAL_POLL);
  const [showConfetti, setShowConfetti] = useState(false);

  const [hotTake, setHotTake] = useState("");
  const [submittedTake, setSubmittedTake] = useState("");
  const [aiJudgment, setAiJudgment] = useState<string | null>(null);
  const [judging, setJudging] = useState(false);

  const [predictions, setPredictions] = useState(INITIAL_PREDICTIONS);
  const [aiInsight, setAiInsight] = useState<string | null>(null);
  const [loadingInsight, setLoadingInsight] = useState(false);

  const callClaude = useCallClaude();
  const momentIdRef = useRef(5);

  useEffect(() => {
    const interval = setInterval(() => {
      setHypeLevel((prev) => {
        const change = Math.floor(Math.random() * 11) - 5;
        return Math.min(100, Math.max(0, prev + change));
      });
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const result = await callClaude.mutateAsync({
          data: {
            system:
              'You are a live IPL cricket commentator AI. Return ONE match moment as raw JSON only, no markdown, no explanation: {"over":"NUMBER.BALL","emoji":"SINGLE_EMOJI","text":"exciting description under 20 words","type":"wicket|six|four|run_out|review|over_complete"}',
            user: "Generate a random exciting IPL moment. Match: Mumbai Indians vs CSK, over 15.3, MI chasing 189, currently 142/4.",
            max_tokens: 150,
          },
        });
        const cleaned = (result.text ?? "").replace(/```json|```/g, "").trim();
        const data = JSON.parse(cleaned);
        const newMoment: Moment = {
          id: momentIdRef.current++,
          over: data.over || "16.0",
          emoji: data.emoji || "⚡",
          text: data.text || "Exciting passage of play!",
          type: data.type || "other",
        };
        setMoments((prev) => [newMoment, ...prev].slice(0, 8));
      } catch {
        const fallback = FALLBACK_MOMENTS[Math.floor(Math.random() * FALLBACK_MOMENTS.length)];
        setMoments((prev) => [{ ...fallback, id: momentIdRef.current++ }, ...prev].slice(0, 8));
      }
    }, 20000);
    return () => clearInterval(interval);
  }, [callClaude]);

  useEffect(() => {
    const interval = setInterval(() => {
      setPoll((prev) => {
        if (prev.revealed) return prev;
        if (prev.timeLeft <= 1) return { ...prev, timeLeft: 0, revealed: true };
        return { ...prev, timeLeft: prev.timeLeft - 1 };
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!poll.revealed) return;
    setShowConfetti(true);
    const t1 = setTimeout(() => setShowConfetti(false), 900);
    const t2 = setTimeout(async () => {
      try {
        const result = await callClaude.mutateAsync({
          data: {
            system: 'Generate an IPL cricket fan poll as raw JSON only: {"question":"...","options":["opt1","opt2","opt3"]}',
            user: "Match: MI vs CSK, over 15.3, MI need 47 off 27 balls, Hardik batting on 38",
            max_tokens: 100,
          },
        });
        const cleaned = (result.text ?? "").replace(/```json|```/g, "").trim();
        const data = JSON.parse(cleaned);
        setPoll({
          question: data.question || "Who wins this thriller?",
          options: data.options || ["Mumbai Indians", "Chennai Super Kings", "Super Over!"],
          votes: [0, 0, 0],
          timeLeft: 30,
          revealed: false,
        });
      } catch {
        setPoll({
          question: "Who finishes it for MI?",
          options: ["Hardik Pandya", "Rohit Sharma", "Tim David"],
          votes: [0, 0, 0],
          timeLeft: 30,
          revealed: false,
        });
      }
    }, 5000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [poll.revealed, callClaude]);

  const handleVote = (index: number) => {
    if (poll.revealed) return;
    setPoll((prev) => {
      const newVotes = [...prev.votes];
      newVotes[index]++;
      return { ...prev, votes: newVotes, revealed: true };
    });
  };

  const handleTakeSubmit = async () => {
    if (!hotTake.trim() || judging) return;
    setSubmittedTake(hotTake);
    setHotTake("");
    setAiJudgment(null);
    setJudging(true);
    try {
      const result = await callClaude.mutateAsync({
        data: {
          system:
            "You are a savage but funny IPL cricket pundit AI judge. Rate this fan hot take in max 2 sentences, under 35 words. Use emoji ratings: 🔥🔥🔥 (fire), 🔥🔥 (decent), ❄️ (cold take). Be brutally entertaining.",
          user: `Hot take: '${hotTake}' | Match: MI vs CSK, over 15.3, MI 142/4 chasing 189`,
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
    setLoadingInsight(true);
    try {
      const picksDesc = predictions.map((p) => `${p.text}: ${p.pick}`).join(", ");
      const result = await callClaude.mutateAsync({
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

  const momentBorder = (type: MomentType) => {
    if (type === "wicket") return "border-l-destructive";
    if (type === "six") return "border-l-primary";
    if (type === "four") return "border-l-yellow-400";
    if (type === "run_out") return "border-l-orange-500";
    return "border-l-border";
  };

  return (
    <div className="min-h-screen bg-background text-foreground font-sans overflow-x-hidden">
      {/* HEADER */}
      <header className="sticky top-0 z-50 bg-card border-b border-border shadow-lg flex flex-col md:flex-row md:items-center justify-between px-4 py-3 md:px-6 gap-3">
        <div className="flex items-center justify-between w-full md:w-auto gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <h1 className="font-rajdhani text-2xl font-bold tracking-wider text-primary">FANPULSE</h1>
            <div className="w-2.5 h-2.5 rounded-full bg-destructive animate-pulseDot" />
          </div>
          <div className="font-rajdhani text-base md:text-lg font-semibold tracking-wide text-foreground flex items-center gap-1 flex-wrap">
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
        <div className="flex items-center gap-3 w-full md:w-64">
          <span className="font-rajdhani font-bold text-sm text-muted-foreground whitespace-nowrap">CROWD HYPE</span>
          <div className="flex-1 h-3 bg-muted rounded-full overflow-hidden relative">
            <div
              className="absolute top-0 left-0 h-full bg-primary rounded-full"
              style={{ width: `${hypeLevel}%`, transition: "width 0.8s ease" }}
            />
          </div>
          <span className="font-rajdhani font-bold text-primary w-8 text-right">{hypeLevel}%</span>
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto p-4 md:p-6 grid grid-cols-1 md:grid-cols-12 gap-6">

        {/* LEFT: LIVE MOMENTS */}
        <section className="md:col-span-5 flex flex-col gap-4">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xl">⚡</span>
            <h2 className="font-rajdhani text-2xl font-bold text-white">LIVE MOMENTS</h2>
          </div>
          <div className="flex flex-col gap-3">
            {moments.map((m) => (
              <div
                key={m.id}
                className={`bg-card rounded-r-lg p-3 md:p-4 border-l-4 ${momentBorder(m.type)} shadow-md animate-slideInLeft flex gap-3 items-start`}
              >
                <div className="text-2xl mt-0.5">{m.emoji}</div>
                <div className="flex-1">
                  <span className="font-rajdhani font-bold text-secondary text-sm block mb-1">Over {m.over}</span>
                  <p className="font-medium text-sm md:text-base leading-tight text-card-foreground">{m.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* RIGHT: PANELS */}
        <section className="md:col-span-7 flex flex-col gap-6">

          {/* PANEL A: PULSE POLL */}
          <div className="bg-card border border-border rounded-xl p-4 md:p-6 relative overflow-hidden">
            {showConfetti && (
              <div className="absolute inset-0 pointer-events-none z-10">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div
                    key={i}
                    className="absolute w-2 h-2 rounded-sm animate-confettiFly"
                    style={{
                      left: "50%",
                      top: "50%",
                      backgroundColor: ["#ff6b35", "#00d4ff", "#22c55e", "#facc15"][i % 4],
                      "--dx": `${(Math.random() - 0.5) * 200}px`,
                      "--dy": `${(Math.random() - 0.5) * 200}px`,
                    } as React.CSSProperties}
                  />
                ))}
              </div>
            )}
            <div className="flex justify-between items-center mb-4">
              <h2 className="font-rajdhani text-xl font-bold flex items-center gap-2">🔥 PULSE POLL</h2>
              <div className="relative w-10 h-10 flex items-center justify-center">
                <svg className="w-10 h-10 transform -rotate-90" viewBox="0 0 40 40">
                  <circle cx="20" cy="20" r="16" stroke="currentColor" strokeWidth="3" fill="none" className="text-muted" />
                  <circle
                    cx="20"
                    cy="20"
                    r="16"
                    stroke="currentColor"
                    strokeWidth="3"
                    fill="none"
                    className="text-primary"
                    strokeDasharray="100.53"
                    strokeDashoffset={100.53 - 100.53 * (poll.timeLeft / 30)}
                    style={{ transition: "stroke-dashoffset 1s linear" }}
                  />
                </svg>
                <span className="absolute font-rajdhani font-bold text-xs">{poll.timeLeft}</span>
              </div>
            </div>
            <p className="text-lg font-medium mb-4">{poll.question}</p>
            <div className="flex flex-col gap-3">
              {poll.options.map((opt, i) => {
                const isWinner = poll.revealed && poll.votes[i] === maxVotes && poll.votes[i] > 0;
                const percent = poll.revealed ? (poll.votes[i] / maxVotes) * 100 : 0;
                return (
                  <button
                    key={i}
                    disabled={poll.revealed}
                    onClick={() => handleVote(i)}
                    className={`relative w-full text-left p-3 rounded-md transition-all overflow-hidden border ${
                      isWinner
                        ? "border-primary animate-glowPulse"
                        : "border-border hover:border-muted-foreground"
                    } ${poll.revealed ? "cursor-default" : "cursor-pointer hover:bg-muted/50"}`}
                    data-testid={`poll-option-${i}`}
                  >
                    {poll.revealed && (
                      <div
                        className="absolute top-0 left-0 h-full bg-primary/20"
                        style={{ width: `${percent}%`, transition: "width 0.6s ease-out" }}
                      />
                    )}
                    <div className="relative z-10 flex justify-between items-center">
                      <span className="font-medium text-sm md:text-base">{opt}</span>
                      {poll.revealed && (
                        <span className="font-rajdhani font-bold">{poll.votes[i]}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* PANEL B: HOT TAKE BATTLE */}
          <div className="bg-card border border-border rounded-xl p-4 md:p-6">
            <h2 className="font-rajdhani text-xl font-bold mb-4 flex items-center gap-2">🎤 HOT TAKE BATTLE</h2>
            <div className="relative mb-3">
              <textarea
                value={hotTake}
                onChange={(e) => setHotTake(e.target.value)}
                placeholder="Drop your IPL hot take... (120 chars max)"
                maxLength={120}
                className="w-full bg-input text-foreground border border-border rounded-md p-3 min-h-[80px] focus:outline-none focus:border-secondary transition-colors resize-none text-sm"
                data-testid="input-hottake"
              />
              <span
                className={`absolute bottom-2 right-2 text-xs font-rajdhani ${
                  hotTake.length >= 110 ? "text-destructive" : "text-muted-foreground"
                }`}
              >
                {hotTake.length}/120
              </span>
            </div>
            <button
              onClick={handleTakeSubmit}
              disabled={judging || !hotTake.trim()}
              className="w-full bg-primary text-primary-foreground font-rajdhani font-bold tracking-wide py-2.5 rounded-md hover:scale-[1.03] transition-transform disabled:opacity-50 disabled:hover:scale-100 disabled:cursor-not-allowed"
              data-testid="btn-submit-take"
            >
              SUBMIT TAKE
            </button>
            {(judging || aiJudgment) && (
              <div className="mt-4 border border-secondary/40 rounded-lg p-4 bg-background relative animate-fadeSlideUp">
                <div className="absolute -top-3 left-4 bg-background px-2 text-xl">🤖</div>
                {judging ? (
                  <div className="flex items-center gap-1.5 pt-2 px-2">
                    <div className="w-2 h-2 rounded-full bg-secondary animate-bounceTyping" style={{ animationDelay: "0s" }} />
                    <div className="w-2 h-2 rounded-full bg-secondary animate-bounceTyping" style={{ animationDelay: "0.15s" }} />
                    <div className="w-2 h-2 rounded-full bg-secondary animate-bounceTyping" style={{ animationDelay: "0.3s" }} />
                  </div>
                ) : (
                  <div className="pt-2">
                    <p className="text-xs text-muted-foreground mb-1 italic">"{submittedTake}"</p>
                    <p className="text-sm font-medium leading-snug">{aiJudgment}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* PANEL C: PREDICTIONS */}
          <div className="bg-card border border-border rounded-xl p-4 md:p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="font-rajdhani text-xl font-bold flex items-center gap-2">🎯 YOUR PREDICTIONS</h2>
              <span className="font-rajdhani font-bold text-sm text-secondary bg-secondary/10 px-2 py-0.5 rounded">
                {predictions.filter((p) => p.pick !== null).length}/3 locked
              </span>
            </div>
            <div className="flex flex-col gap-3 mb-5">
              {predictions.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between p-3 rounded-md border ${
                    p.pick === "YES"
                      ? "border-green-500/50 bg-green-500/5"
                      : p.pick === "NO"
                      ? "border-destructive/50 bg-destructive/5"
                      : "border-border bg-input/50"
                  } transition-colors`}
                >
                  <span className="font-medium text-sm flex-1">{p.text}</span>
                  {p.pick !== null ? (
                    <div className="flex items-center gap-2 animate-fadeSlideUp">
                      <span className={`font-rajdhani font-bold text-sm ${p.pick === "YES" ? "text-green-500" : "text-destructive"}`}>
                        {p.pick}
                      </span>
                      <div className="w-5 h-5 rounded-full bg-foreground text-background flex items-center justify-center text-xs font-bold">
                        ✓
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handlePrediction(p.id, "YES")}
                        className="px-3 py-1 rounded bg-green-500/20 text-green-500 hover:bg-green-500 hover:text-white font-rajdhani font-bold text-sm transition-colors"
                        data-testid={`btn-pred-yes-${p.id}`}
                      >
                        YES
                      </button>
                      <button
                        onClick={() => handlePrediction(p.id, "NO")}
                        className="px-3 py-1 rounded bg-destructive/20 text-destructive hover:bg-destructive hover:text-white font-rajdhani font-bold text-sm transition-colors"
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
                className="w-full border border-secondary text-secondary font-rajdhani font-bold tracking-wide py-2.5 rounded-md hover:bg-secondary/10 hover:shadow-[0_0_15px_rgba(0,212,255,0.3)] transition-all flex items-center justify-center gap-2"
                data-testid="btn-get-insight"
              >
                {loadingInsight ? (
                  <div className="w-4 h-4 border-2 border-secondary border-t-transparent rounded-full animate-spinLoader" />
                ) : (
                  "GET AI INSIGHT"
                )}
              </button>
            )}
            {aiInsight && (
              <div className="border border-secondary/50 rounded-lg p-4 bg-secondary/5 relative animate-fadeSlideUp shadow-[0_0_15px_rgba(0,212,255,0.1)]">
                <div className="absolute -top-3 left-4 bg-background px-2 text-xl">🧠</div>
                <p className="text-sm font-medium pt-1">{aiInsight}</p>
              </div>
            )}
          </div>

        </section>
      </main>
    </div>
  );
}
