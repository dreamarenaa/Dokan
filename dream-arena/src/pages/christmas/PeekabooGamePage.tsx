import type { Challenge, Answer } from '../../components/ArenaLiveContext';
import type { TournamentRoom } from '../../contexts/ChristmasDemoContext';
import { arenaFetch } from '../../lib/arenaFetch';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTonAddress } from '@tonconnect/ui-react';
import { ArrowLeft, ShieldAlert, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { TOURNAMENT_TIERS } from '../../config/tournamentConfig';
import { useChristmasDemo } from '../../contexts/ChristmasDemoContext';

// Exact timing & difficulty parameters from the attached PEEKABOO game
const CONFIG = {
  revealMs: 1250,
  coverMs: 400,
  answerMs: 5000,
  restMs: 5000,
  resultMs: 950,
  baseSwapMs: 580,
  minSwapMs: 160,
  baseSwaps: 4,
  maxSwaps: 18,
} as const;

// Exact 12 pastel themes: [bg, cup, light, dark, ball, spark]
const THEMES: readonly [string, string, string, string, string, string][] = [
  ['#eee4ff', '#c4a9ef', '#e9d8ff', '#a687d6', '#ffadcb', '#c4a9ef'],
  ['#ffe5ee', '#f0aaca', '#ffd8e9', '#d98fb4', '#a8e3cc', '#eeaac7'],
  ['#e3f7ef', '#a5dccc', '#d4f4e8', '#82c7b2', '#f8c69f', '#92ceb9'],
  ['#e2f0ff', '#a9cdef', '#d8ebff', '#83acd9', '#ffd0df', '#9fc3e9'],
  ['#fff2dc', '#efce91', '#fff0bf', '#dcb676', '#c5b4f2', '#e9ca8d'],
  ['#ffe9de', '#f0b5a1', '#ffdac9', '#d99c87', '#b9d9f6', '#efb5a0'],
  ['#e9e9ff', '#aeb6ee', '#dce0ff', '#929bd5', '#ffe2a6', '#aab4ec'],
  ['#f5e5f5', '#d8a9d8', '#f8d9f5', '#c08ec2', '#b9eee1', '#d5a5d9'],
  ['#e9f4dc', '#c0d99f', '#e3f3c9', '#a4c47f', '#ffc2c5', '#bed6a1'],
  ['#ffefd6', '#efbd8e', '#ffe3bd', '#dba16d', '#b7caff', '#edba8a'],
  ['#dff5f8', '#99d4de', '#d0f2f5', '#79bbc8', '#f8b9d8', '#9cd1df'],
  ['#f0e9fa', '#d3c3e9', '#eee1ff', '#b4a1d3', '#ffe1a1', '#cbbbeb'],
];

const SLOTS = [20, 50, 80] as const;

type GamePhase = 'idle' | 'reveal' | 'cover' | 'shuffle' | 'answer' | 'result' | 'rest' | 'finished';

interface SwapState {
  a: number;
  b: number;
  first: number;
  second: number;
}

const pick = (n: number) => Math.floor(Math.random() * n);
const ease = (t: number) => t * t * (3 - 2 * t);

function playSoftTone(freq: number, durationMs: number, enabled: boolean) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {
    // Ignore audio autoplay blocks cleanly
  }
}

export type LiveGame = {
  room: TournamentRoom; challenge: Challenge;
  answer: (round:number,cup:number)=>Promise<Answer>;
  finished: ()=>void;
};
export default function PeekabooGamePage({live}: {live?:LiveGame}) {
  const challengeRef = useRef<Challenge|null>(live?.challenge ?? null);
  const liveFinished = useRef(false);
  const { id } = useParams();
  const navigate = useNavigate();
  const tonAddress = useTonAddress();
  const { tournaments, isOfflineSimulated, recordOfficialAttempt } = useChristmasDemo();

  const room = live?.room ?? tournaments.find((t) => t.id === id);

  const [soundOn, setSoundOn] = useState(true);
  const [practiceUnlocked, setPracticeUnlocked] = useState(false);
  const [stageDisplay, setStageDisplay] = useState(1);
  const [scoreDisplay, setScoreDisplay] = useState(0);
  const [bestDisplay, setBestDisplay] = useState(0);
  const [themeIndex, setThemeIndex] = useState(0);
  const [instruction, setInstruction] = useState('Ready to play?');
  const [subText, setSubText] = useState('Follow the ball and pick the right cup.');
  const [paused, setPaused] = useState(false);
  const [canStart, setCanStart] = useState(true);
  const [canPause, setCanPause] = useState(false);
  const [cupsEnabled, setCupsEnabled] = useState(false);
  const [finished, setFinished] = useState(false);
  const [resultText, setResultText] = useState('');
  const [showResultBadge, setShowResultBadge] = useState(false);
  const [submissionOutcome, setSubmissionOutcome] = useState<{
    status: 'pending_submission' | 'submitted';
    message: string;
  } | null>(null);

  // Direct DOM refs for 60fps compositor-friendly animation on low-end phones
  const cupRefs = useRef<(HTMLButtonElement | null)[]>([null, null, null]);
  const liftRefs = useRef<(SVGGElement | null)[]>([null, null, null]);
  const bodyRefs = useRef<(SVGPathElement | null)[]>([null, null, null]);
  const ballRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  // Mutable engine state (never causes React re-renders during shuffle loop)
  const engineRef = useRef({
    score: 0,
    best: 0,
    stage: 1,
    phase: 'idle' as GamePhase,
    clock: 0,
    phaseStart: 0,
    duration: 0,
    last: 0,
    paused: false,
    order: [0, 1, 2] as number[],
    target: 1,
    swap: null as SwapState | null,
    swapsLeft: 0,
    answerStartedAt: 0,
    reactionTimes: [] as number[],
    lastPickCorrect: false,
    soundOn: true,
    isOfficialMode: false,
  });

  const particles = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        left: `${((i * 37 + 9) % 92) + 3}%`,
        top: `${((i * 23 + 5) % 84) + 5}%`,
        size: 8 + (i % 4) * 3,
        char: i % 3 === 0 ? '✦' : '·',
      })),
    []
  );

  const alreadyCompleted = Boolean(
    room &&
      (room.userSubmissionStatus === 'submitted' ||
        room.userSubmissionStatus === 'verified' ||
        room.userSubmissionStatus === 'pending_submission')
  );

  // Official tournament mode if player holds an unplayed entry; otherwise clean Practice preview
  const isOfficialMode = Boolean(room?.userJoined && !alreadyCompleted && !practiceUnlocked);

  useEffect(() => {
    engineRef.current.soundOn = soundOn;
  }, [soundOn]);

  useEffect(() => {
    engineRef.current.isOfficialMode = isOfficialMode;
  }, [isOfficialMode]);

  const activeTheme = THEMES[themeIndex % THEMES.length];

  const applyTheme = useCallback((stageNum: number) => {
    setThemeIndex((stageNum - 1) % THEMES.length);
  }, []);

  const syncStats = useCallback(() => {
    const e = engineRef.current;
    setStageDisplay(e.stage);
    setScoreDisplay(e.score);
    setBestDisplay(e.best);
  }, []);

  const applyLayout = useCallback(() => {
    const e = engineRef.current;
    for (let i = 0; i < 3; i++) {
      const el = cupRefs.current[i];
      if (el) {
        el.style.left = `${SLOTS[e.order.indexOf(i)]}%`;
        el.style.transform = 'translate(-50%, -50%)';
        el.style.zIndex = '2';
      }
    }
    if (ballRef.current) {
      ballRef.current.style.left = `${SLOTS[e.order.indexOf(e.target)]}%`;
    }
  }, []);

  const setCupRaised = useCallback((cupIdx: number, raised: boolean) => {
    const g = liftRefs.current[cupIdx];
    if (g) {
      g.style.transform = raised ? 'translateY(-44px)' : 'translateY(0px)';
    }
  }, []);

  const setCupStroke = useCallback((cupIdx: number, mode: 'none' | 'correct' | 'wrong') => {
    const p = bodyRefs.current[cupIdx];
    if (!p) return;
    if (mode === 'correct') {
      p.setAttribute('stroke', '#319678');
      p.setAttribute('stroke-width', '2.5');
    } else if (mode === 'wrong') {
      p.setAttribute('stroke', '#d57589');
      p.setAttribute('stroke-width', '2.5');
    } else {
      p.removeAttribute('stroke');
      p.removeAttribute('stroke-width');
    }
  }, []);

  const setBallVisible = useCallback((visible: boolean) => {
    if (ballRef.current) {
      ballRef.current.style.visibility = visible ? 'visible' : 'hidden';
    }
  }, []);

  const cleanBoard = useCallback(() => {
    for (let i = 0; i < 3; i++) {
      setCupRaised(i, false);
      setCupStroke(i, 'none');
    }
    setBallVisible(false);
    setShowResultBadge(false);
    setCupsEnabled(false);
  }, [setBallVisible, setCupRaised, setCupStroke]);

  const setPhase = useCallback((p: GamePhase, ms = 0) => {
    const e = engineRef.current;
    e.phase = p;
    e.phaseStart = e.clock;
    e.duration = ms;
    if (barRef.current) {
      barRef.current.style.transform = 'scaleX(0)';
    }
    setCupsEnabled(p === 'answer' && !e.paused);
    if (p === 'answer') {
      e.answerStartedAt = e.clock;
    }
  }, []);

  const submitOfficialResult = useCallback(
    async (finalScore: number, avgReactionMs: number) => {
      if (!room) return;
      if (live) {
        setSubmissionOutcome({status:"submitted",message:"Official record saved."});
        setFinished(true); live.finished(); return;
      }
      const clampedScore = Math.max(0, Math.min(500, Math.round(finalScore)));
      const clampedReaction = Math.max(100, Math.min(60000, Math.round(avgReactionMs)));

      // If live TON wallet is connected and online, attempt real backend submission first
      const onlineNow = !isOfflineSimulated && (typeof navigator === 'undefined' || navigator.onLine);
      if (tonAddress && onlineNow && room.userAttemptId) {
        try {
          const res = await arenaFetch(`/api/christmas/tournaments/${encodeURIComponent(room.id)}/submit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              address: tonAddress,
              attemptId: room.userAttemptId,
              score: clampedScore,
              reactionMs: clampedReaction,
              roundsCleared: clampedScore,
            }),
          });
          const data = await res.json();
          if (res.ok && data?.ok) {
            const outcome = {
              status: 'submitted' as const,
              message: data.message || 'Official score recorded on server.',
            };
            setSubmissionOutcome(outcome);
            setFinished(true);
            toast.success(outcome.message);
            return;
          }
        } catch {
          // Fall through cleanly to local pending save
        }
      }

      const demoRes = recordOfficialAttempt(room.id, clampedScore, clampedReaction, clampedScore);
      setSubmissionOutcome(demoRes);
      setFinished(true);
      if (demoRes.status === 'pending_submission') {
        toast.warning('Offline: Result saved locally as Pending Submission.');
      } else {
        toast.success('Official attempt recorded!');
      }
    },
    [isOfflineSimulated, recordOfficialAttempt, room, tonAddress, live]
  );

  const beginRound = useCallback(() => {
    const e = engineRef.current;
    cleanBoard();
    if (live && challengeRef.current && e.score === 0) e.score = challengeRef.current.round - 1;
    e.stage = e.score + 1;
    applyTheme(e.stage);
    syncStats();
    e.order = [0, 1, 2];
    e.target = live && challengeRef.current ? challengeRef.current.initialCup : pick(3);
    applyLayout();
    setCupRaised(e.target, true);
    setBallVisible(true);
    setInstruction('Remember the ball!');
    setSubText('Watch carefully…');
    setPhase('reveal', CONFIG.revealMs);
    setCanPause(true);
    setCanStart(false);
    playSoftTone(587, 130, e.soundOn);
  }, [applyLayout, applyTheme, cleanBoard, setBallVisible, setCupRaised, setPhase, syncStats, live]);

  const coverBall = useCallback(() => {
    const e = engineRef.current;
    setCupRaised(e.target, false);
    setInstruction('Ready?');
    setSubText('The cups are about to move.');
    setPhase('cover', CONFIG.coverMs);
  }, [setCupRaised, setPhase]);

  const newSwap = useCallback(() => {
    const e = engineRef.current;
    if (e.swapsLeft <= 0) {
      applyLayout();
      setInstruction('Where is the ball?');
      setSubText('Choose a cup.');
      setPhase('answer', CONFIG.answerMs);
      return;
    }
    const challenge = live ? challengeRef.current : null;
    const pair = challenge?.swaps[challenge.swaps.length - e.swapsLeft];
    const a = pair ? pair[0] : pick(3);
    let b = pair ? pair[1] : pick(2);
    if (!pair && b >= a) b++;
    e.swap = { a, b, first: e.order[a], second: e.order[b] };
    e.swapsLeft -= 1;
    const ms = Math.max(CONFIG.minSwapMs, CONFIG.baseSwapMs * Math.pow(0.94, e.stage - 1));
    setPhase('shuffle', ms);
    playSoftTone(330 + (e.swapsLeft % 3) * 45, 55, e.soundOn);
  }, [applyLayout, setPhase, live]);

  const startShuffle = useCallback(() => {
    const e = engineRef.current;
    setBallVisible(false);
    e.swapsLeft = live && challengeRef.current ? challengeRef.current.swaps.length : Math.min(CONFIG.maxSwaps, CONFIG.baseSwaps + Math.floor((e.stage - 1) / 2));
    setInstruction('Follow the cups!');
    setSubText('');
    newSwap();
  }, [newSwap, setBallVisible, live]);

  const chooseCup = useCallback(
    async (cupIdx: number | null) => {
      const e = engineRef.current;
      if (e.phase !== 'answer' || e.paused) return;

      if (live && challengeRef.current) {
        const round = challengeRef.current.round;
        const slot = cupIdx === null ? -1 : e.order.indexOf(cupIdx);
        setPhase('idle');
        try {
          const result = await live.answer(round, slot);
          liveFinished.current = result.finished;
          if (result.next) challengeRef.current = result.next;
        } catch {
          toast.error('Unable to verify the answer. Return to History and resume.');
          navigate('/history'); return;
        }
      }
      const rt = Math.max(120, Math.min(CONFIG.answerMs, Math.round(e.clock - e.answerStartedAt)));
      e.reactionTimes.push(rt);

      const correct = cupIdx === e.target;
      e.lastPickCorrect = correct;

      if (correct) {
        e.score += 1;
        e.best = Math.max(e.best, e.score);
        playSoftTone(784, 150, e.soundOn);
      } else {
        playSoftTone(240, 240, e.soundOn);
        if (!e.isOfficialMode) {
          e.score = 0;
        }
      }

      syncStats();
      setCupRaised(e.target, true);
      setCupStroke(e.target, 'correct');
      if (cupIdx !== null && cupIdx !== e.target) {
        setCupStroke(cupIdx, 'wrong');
      }
      if (ballRef.current) {
        ballRef.current.style.left = `${SLOTS[e.order.indexOf(e.target)]}%`;
      }
      setBallVisible(true);
      setResultText(correct ? '✨ +1' : cupIdx === null ? 'Time is up!' : e.isOfficialMode ? 'Attempt ended' : 'Try again!');
      setShowResultBadge(true);

      if (correct) {
        setInstruction('Nice catch!');
        setSubText('Next stage coming up.');
      } else if (e.isOfficialMode) {
        setInstruction(cupIdx === null ? 'Time is up!' : 'Not quite!');
        setSubText('Locking in your official tournament score…');
      } else {
        setInstruction(cupIdx === null ? 'Time is up!' : 'Not quite!');
        setSubText('Your best score is saved for this session.');
      }

      setPhase('result', CONFIG.resultMs);
    },
    [setBallVisible, setCupRaised, setCupStroke, setPhase, syncStats, live, navigate]
  );

  const startRest = useCallback(() => {
    const e = engineRef.current;
    setShowResultBadge(false);
    setPhase('rest', CONFIG.restMs);
    setInstruction('Get ready!');
    setSubText(`Next round in ${Math.ceil(CONFIG.restMs / 1000)}s`);
    if (e.phase === 'rest') {
      setCanPause(true);
    }
  }, [setPhase]);

  const advancePhase = useCallback(() => {
    const e = engineRef.current;
    switch (e.phase) {
      case 'reveal':
        coverBall();
        break;
      case 'cover':
        startShuffle();
        break;
      case 'shuffle': {
        if (e.swap) {
          const { a, b } = e.swap;
          const tmp = e.order[a];
          e.order[a] = e.order[b];
          e.order[b] = tmp;
        }
        applyLayout();
        newSwap();
        break;
      }
      case 'answer':
        chooseCup(null);
        break;
      case 'result': {
        if (e.isOfficialMode && (!e.lastPickCorrect || liveFinished.current)) {
          e.phase = 'finished';
          e.duration = 0;
          setCanPause(false);
          setCupsEnabled(false);
          setShowResultBadge(false);
          const avgRt =
            e.reactionTimes.length > 0
              ? Math.round(e.reactionTimes.reduce((s, v) => s + v, 0) / e.reactionTimes.length)
              : 1200;
          void submitOfficialResult(e.score, avgRt);
        } else {
          startRest();
        }
        break;
      }
      case 'rest':
        beginRound();
        break;
      default:
        break;
    }
  }, [applyLayout, beginRound, chooseCup, coverBall, newSwap, startRest, startShuffle, submitOfficialResult]);

  const setPausedState = useCallback((v: boolean) => {
    const e = engineRef.current;
    e.paused = v;
    setPaused(v);
    setCupsEnabled(!v && e.phase === 'answer');
  }, []);

  const resetPractice = useCallback(() => {
    const e = engineRef.current;
    setPausedState(false);
    e.score = 0;
    e.stage = 1;
    e.order = [0, 1, 2];
    e.target = 1;
    e.swap = null;
    e.reactionTimes = [];
    e.lastPickCorrect = false;
    cleanBoard();
    applyLayout();
    applyTheme(1);
    syncStats();
    setFinished(false);
    setSubmissionOutcome(null);
    setPhase('idle');
    setInstruction('Ready to play?');
    setSubText('Follow the ball and pick the right cup.');
    setCanPause(false);
    setCanStart(true);
  }, [applyLayout, applyTheme, cleanBoard, setPausedState, setPhase, syncStats]);

  // Core 60fps requestAnimationFrame loop (exact timing & arc physics from attached HTML)
  useEffect(() => {
    applyLayout();
    applyTheme(1);
    let rafId = 0;
    let lastRestSec = -1;

    const tick = (now: number) => {
      const e = engineRef.current;
      const dt = e.last ? Math.min(now - e.last, 100) : 0;
      e.last = now;

      if (!e.paused && e.phase !== 'idle' && e.phase !== 'finished') {
        e.clock += dt;
        const elapsed = e.clock - e.phaseStart;
        const t = e.duration ? Math.min(1, elapsed / e.duration) : 0;

        if (e.phase === 'shuffle' && e.swap) {
          const { a, b, first, second } = e.swap;
          const q = ease(t);
          const arc = Math.sin(Math.PI * t) * 14;
          const c1 = cupRefs.current[first];
          const c2 = cupRefs.current[second];
          if (c1) {
            c1.style.left = `${SLOTS[a] + (SLOTS[b] - SLOTS[a]) * q}%`;
            c1.style.transform = `translate(-50%, calc(-50% - ${arc}px))`;
            c1.style.zIndex = '2';
          }
          if (c2) {
            c2.style.left = `${SLOTS[b] + (SLOTS[a] - SLOTS[b]) * q}%`;
            c2.style.transform = `translate(-50%, calc(-50% + ${arc}px))`;
            c2.style.zIndex = '3';
          }
        }

        if ((e.phase === 'answer' || e.phase === 'rest') && barRef.current) {
          barRef.current.style.transform = `scaleX(${Math.max(0, 1 - t)})`;
        }

        if (e.phase === 'rest') {
          const sec = Math.max(1, Math.ceil((e.duration - elapsed) / 1000));
          if (sec !== lastRestSec) {
            lastRestSec = sec;
            setSubText(`Next round in ${sec}s`);
          }
        } else {
          lastRestSec = -1;
        }

        if (e.duration && elapsed >= e.duration) {
          advancePhase();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    const onVisibility = () => {
      const e = engineRef.current;
      if (document.hidden && e.phase !== 'idle' && e.phase !== 'finished' && !e.paused) {
        setPausedState(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [advancePhase, applyLayout, applyTheme, setPausedState]);

  if (!room) {
    return (
      <div className="clay-card p-8 text-center max-w-md mx-auto mt-8 space-y-4">
        <h1 className="font-display font-bold text-xl">Tournament Room Not Found</h1>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="min-h-[44px] px-5 rounded-2xl clay-btn-primary text-sm font-bold cursor-pointer"
        >
          Back to Tournaments
        </button>
      </div>
    );
  }

  const tier = TOURNAMENT_TIERS[room.tierId];
  const [bgCol, cupCol, lightCol, darkCol, ballCol, sparkCol] = activeTheme;

  return (
    <div
      className="game-stage max-w-lg mx-auto space-y-3 rounded-[28px] p-3.5 sm:p-5 transition-colors duration-500 border border-white/70 shadow-lg"
      style={
        {
          backgroundColor: bgCol,
          color: '#443958',
          ['--bg' as string]: bgCol,
          ['--cup' as string]: cupCol,
          ['--light' as string]: lightCol,
          ['--dark' as string]: darkCol,
          ['--ball' as string]: ballCol,
          ['--spark' as string]: sparkCol,
        } as React.CSSProperties
      }
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="min-h-[40px] px-3.5 rounded-2xl bg-white/70 border border-white/80 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Exit</span>
        </button>

        <div className="text-center min-w-0">
          <div className="text-[10px] font-black tracking-[2px] opacity-65">DREAM ARENA</div>
          <h1 className="font-display font-black text-xl sm:text-2xl leading-none tracking-tight">
            PEEKABOO!
          </h1>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSoundOn((s) => !s)}
            className="min-h-[40px] min-w-[40px] rounded-2xl bg-white/70 border border-white/80 flex items-center justify-center cursor-pointer"
            aria-label={soundOn ? 'Mute sound' : 'Unmute sound'}
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            disabled={!canPause}
            onClick={() => {
              if (engineRef.current.phase !== 'idle' && engineRef.current.phase !== 'finished') {
                setPausedState(!paused);
              }
            }}
            className="min-h-[40px] px-3.5 rounded-2xl bg-white/70 border border-white/80 text-xs font-extrabold cursor-pointer disabled:opacity-45 disabled:cursor-default"
          >
            {paused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </header>

      {/* Mode & Connection Strip */}
      <div className="flex items-center justify-between px-1 text-[11px] font-extrabold opacity-80">
        <span>
          {room.roomCode} · {isOfficialMode ? 'Official Attempt (1 Try)' : 'Practice Mode'}
        </span>
        <span className="inline-flex items-center gap-1">
          {isOfflineSimulated ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
          {isOfflineSimulated ? 'Offline' : 'Online'}
        </span>
      </div>

      {/* Exact 3-Stat Bar from attached PEEKABOO */}
      <section className="grid grid-cols-3 gap-2" aria-label="Game statistics">
        <div className="rounded-2xl bg-white/55 border border-white/70 py-2.5 px-2 text-center">
          <small className="block text-[10px] font-extrabold uppercase tracking-wider opacity-65">
            Stage
          </small>
          <strong className="text-2xl font-black tabular-nums">{stageDisplay}</strong>
        </div>
        <div className="rounded-2xl bg-white/55 border border-white/70 py-2.5 px-2 text-center">
          <small className="block text-[10px] font-extrabold uppercase tracking-wider opacity-65">
            Score
          </small>
          <strong className="text-2xl font-black tabular-nums">{scoreDisplay}</strong>
        </div>
        <div className="rounded-2xl bg-white/55 border border-white/70 py-2.5 px-2 text-center">
          <small className="block text-[10px] font-extrabold uppercase tracking-wider opacity-65">
            Best
          </small>
          <strong className="text-2xl font-black tabular-nums">{bestDisplay}</strong>
        </div>
      </section>

      {/* Already Completed Official Attempt Guard */}
      {alreadyCompleted && !practiceUnlocked && !finished ? (
        <section className="rounded-[26px] bg-white/70 border border-white/80 p-6 text-center space-y-4">
          <h2 className="font-display font-bold text-xl text-[#443958]">
            Official Attempt Already Used
          </h2>
          <p className="text-sm opacity-80">
            Each entry allows 1 official {tier.gameName} attempt. Your recorded score for{' '}
            <strong>{room.roomCode}</strong> is{' '}
            <strong className="tabular-nums">{room.userScore ?? 0}</strong>{' '}
            ({room.userSubmissionStatus.replace('_', ' ')}).
          </p>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => navigate(`/tournaments/${room.id}/leaderboard`)}
              className="w-full min-h-[46px] rounded-2xl text-white font-extrabold text-sm cursor-pointer"
              style={{ backgroundColor: darkCol }}
            >
              View Leaderboard
            </button>
            <button
              type="button"
              onClick={() => setPracticeUnlocked(true)}
              className="w-full min-h-[44px] rounded-2xl bg-white/85 border border-white font-extrabold text-xs cursor-pointer"
            >
              Play Unranked Practice
            </button>
          </div>
        </section>
      ) : finished ? (
        /* Official Attempt Finished Screen */
        <section className="rounded-[26px] bg-white/75 border border-white p-6 text-center space-y-4">
          <h2 className="font-display font-bold text-xl text-[#443958]">
            Official Attempt Complete
          </h2>
          <div className="rounded-2xl bg-white/90 p-4 space-y-1 border border-[#443958]/10">
            <span className="text-xs font-bold opacity-65 block">Recorded Score</span>
            <span className="font-display font-black text-4xl tabular-nums">{scoreDisplay}</span>
            <span className="text-xs font-extrabold block" style={{ color: darkCol }}>
              {submissionOutcome?.status === 'pending_submission'
                ? 'Pending Submission (Saved Locally)'
                : 'Submitted for Verification'}
            </span>
          </div>
          <p className="text-xs opacity-80 leading-relaxed">{submissionOutcome?.message}</p>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() =>
                navigate(
                  submissionOutcome?.status === 'pending_submission'
                    ? '/history'
                    : `/tournaments/${room.id}/leaderboard`
                )
              }
              className="w-full min-h-[48px] rounded-2xl text-white font-extrabold text-sm cursor-pointer"
              style={{ backgroundColor: darkCol }}
            >
              {submissionOutcome?.status === 'pending_submission'
                ? 'Go to History to Sync'
                : 'View Leaderboard'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="w-full min-h-[44px] rounded-2xl bg-white/85 border border-white font-extrabold text-xs cursor-pointer"
            >
              Back to Tournaments
            </button>
          </div>
        </section>
      ) : (
        /* Exact PEEKABOO Interactive Board */
        <>
          <div
            className="relative overflow-hidden isolate aspect-[1.28] rounded-[28px] border border-white/80 touch-manipulation select-none"
            style={{
              background:
                'radial-gradient(ellipse at 50% 30%, rgba(255,255,255,0.68), transparent 65%), linear-gradient(180deg, rgba(255,255,255,0.22), rgba(255,255,255,0.42))',
              boxShadow: 'inset 0 1px 1px #fff, 0 12px 30px rgba(68,57,88,0.06)',
            }}
          >
            {/* Floor ellipse */}
            <div
              className="absolute left-[4%] right-[4%] h-[28%] bottom-[13%] rounded-[50%] -z-10"
              style={{
                background: 'rgba(255,255,255,0.25)',
                boxShadow: '0 1px 0 rgba(255,255,255,0.4)',
              }}
            />

            {/* Particles */}
            <div aria-hidden="true">
              {particles.map((p, idx) => (
                <span
                  key={idx}
                  className="absolute pointer-events-none leading-none opacity-45"
                  style={{
                    left: p.left,
                    top: p.top,
                    fontSize: p.size,
                    color: sparkCol,
                  }}
                >
                  {p.char}
                </span>
              ))}
            </div>

            {/* Glossy Ball */}
            <div
              ref={ballRef}
              aria-hidden="true"
              className="absolute top-[68%] left-1/2 w-[7.6%] aspect-square rounded-full pointer-events-none z-[1]"
              style={{
                transform: 'translate(-50%, -50%)',
                visibility: 'hidden',
                background: `radial-gradient(circle at 31% 25%, #fff 0%, color-mix(in srgb, ${ballCol} 25%, white) 13%, ${ballCol} 50%, color-mix(in srgb, ${ballCol} 83%, #7a507b) 100%)`,
              }}
            />

            {/* 3 Cute Pastel SVG Cups (pure JSX, zero dangerouslySetInnerHTML) */}
            {[0, 1, 2].map((i) => (
              <button
                key={i}
                ref={(el) => {
                  cupRefs.current[i] = el;
                }}
                type="button"
                disabled={!cupsEnabled}
                aria-label={`Cup ${i + 1}`}
                onClick={() => chooseCup(i)}
                className="absolute top-[56%] left-0 w-[25%] aspect-[0.86] border-0 bg-transparent p-0 z-[2] cursor-pointer disabled:cursor-default focus-visible:outline-[#69509c]"
                style={{
                  transform: 'translate(-50%, -50%)',
                  willChange: 'left, transform',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                <svg viewBox="0 0 100 116" className="block w-full h-full overflow-visible" aria-hidden="true">
                  <defs>
                    <linearGradient id={`pk_g${i}`} x1="0" x2="1" y1="0" y2="0.18">
                      <stop stopColor={darkCol} />
                      <stop offset="0.22" stopColor={cupCol} />
                      <stop offset="0.53" stopColor={lightCol} />
                      <stop offset="0.8" stopColor={cupCol} />
                      <stop offset="1" stopColor={darkCol} />
                    </linearGradient>
                  </defs>
                  <ellipse cx="50" cy="105" rx="45" ry="8" fill={darkCol} opacity="0.15" />
                  <ellipse cx="50" cy="101" rx="36" ry="5" fill={darkCol} opacity="0.23" />
                  <g
                    ref={(el) => {
                      liftRefs.current[i] = el;
                    }}
                    style={{
                      transition: 'transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1)',
                    }}
                  >
                    <path
                      ref={(el) => {
                        bodyRefs.current[i] = el;
                      }}
                      d="M24 13 Q50 3 76 13 L92 88 Q95 100 50 102 Q5 100 8 88Z"
                      fill={`url(#pk_g${i})`}
                    />
                    <ellipse cx="50" cy="13" rx="26" ry="8" fill={lightCol} />
                    <ellipse cx="50" cy="13" rx="21" ry="5" fill={cupCol} opacity="0.55" />
                    <path
                      d="M27 27 Q23 45 21 65"
                      fill="none"
                      stroke="white"
                      strokeWidth="5"
                      strokeLinecap="round"
                      opacity="0.38"
                    />
                    <circle cx="39" cy="60" r="3" fill="#57455e" />
                    <circle cx="61" cy="60" r="3" fill="#57455e" />
                    <path
                      d="M45 68 Q50 74 55 68"
                      fill="none"
                      stroke="#57455e"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <ellipse cx="32" cy="68" rx="5" ry="2.5" fill="#f49eb3" opacity="0.64" />
                    <ellipse cx="68" cy="68" rx="5" ry="2.5" fill="#f49eb3" opacity="0.64" />
                  </g>
                </svg>
              </button>
            ))}

            {/* Floating Result Badge */}
            <div
              aria-hidden="true"
              className={`absolute inset-0 grid place-items-center pointer-events-none z-[5] font-black text-2xl sm:text-3xl transition-all duration-200 ${
                showResultBadge ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
              }`}
            >
              <span className="-translate-y-[110%] px-4 py-2 rounded-2xl bg-white/90 shadow-md text-[#443958]">
                {resultText}
              </span>
            </div>

            {/* Opaque Anti-Peek Pause Overlay */}
            {paused && (
              <div
                className="absolute inset-0 grid place-items-center z-[9] font-black text-2xl tracking-[4px]"
                style={{
                  background: `color-mix(in srgb, ${bgCol} 96%, white)`,
                }}
              >
                PAUSED
              </div>
            )}
          </div>

          {/* Instruction & Timer Bar */}
          <div className="text-center">
            <div className="font-black text-lg min-h-[26px]" role="status" aria-live="polite">
              {instruction}
            </div>
            <div className="text-xs opacity-75 min-h-[18px] mt-0.5">{subText}</div>
          </div>

          <div className="h-1.5 rounded-full bg-white/50 overflow-hidden mx-2" aria-hidden="true">
            <div
              ref={barRef}
              className="h-full rounded-full origin-left"
              style={{ backgroundColor: darkCol, transform: 'scaleX(0)' }}
            />
          </div>

          {/* Action Controls */}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={!canStart}
              onClick={() => {
                if (engineRef.current.phase === 'idle') beginRound();
              }}
              className="flex-1 min-h-[46px] rounded-2xl text-white font-extrabold text-sm cursor-pointer disabled:opacity-50 disabled:cursor-default shadow-sm"
              style={{ backgroundColor: darkCol }}
            >
              {isOfficialMode ? 'Start Official Attempt' : 'Start'}
            </button>

            {!isOfficialMode && (
              <button
                type="button"
                onClick={resetPractice}
                className="flex-1 min-h-[46px] rounded-2xl bg-white/85 border border-white font-extrabold text-sm cursor-pointer shadow-sm"
              >
                Restart
              </button>
            )}
          </div>

          <div className="text-center text-[10px] font-bold opacity-60 tracking-[1.5px] pt-1">
            {isOfficialMode
              ? 'DREAM ARENA · OFFICIAL SINGLE ATTEMPT'
              : 'DREAM ARENA · PRACTICE EDITION'}
          </div>
        </>
      )}

      {/* Honest Offline-First Note */}
      <div className="rounded-2xl bg-white/60 border border-white/80 p-3 text-[11px] text-[#4C4261] flex items-start gap-2 leading-relaxed">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#6B52C9]" aria-hidden="true" />
        <span>
          <strong>Fair Play Note:</strong> Runs smoothly offline even on low-end phones. Local gameplay scores require server-side verification before prize payouts are released.
        </span>
      </div>
    </div>
  );
}
