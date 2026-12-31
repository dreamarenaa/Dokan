import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  CUP_BOO_ANSWER_WINDOW_MS,
  CUP_BOO_H,
  CUP_BOO_MAX_PRACTICE_ROUNDS,
  CUP_BOO_REST_WINDOW_MS,
  CUP_BOO_SLOTS,
  CUP_BOO_THEMES,
  CUP_BOO_TIMINGS,
  CUP_BOO_W,
  easeSmooth,
  generateLocalRoundMoves,
  getCupBooThemeForRound,
  getSloganForScore,
  mixHex,
  resolveBallSlot,
  type CupBooMove,
} from '../lib/cupBooEngine';
import { getTelegramAuthHeaders } from '../contexts/SupabaseContext';
import { triggerHaptic } from '../lib/haptic';

/**
 * Reusable plump, rounded cup-style snow cap with soft neutral underside
 * shadow (no blue tint or blue outline lines).
 */
function CupStyleSnowCap({
  height = 12,
  top = -6,
  inset = 8,
  variant = 'cup',
}: {
  height?: number;
  top?: number;
  inset?: number;
  variant?: 'card' | 'cup' | 'btn';
}) {
  if (variant === 'card') {
    return (
      <svg
        viewBox="0 0 420 22"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          position: 'absolute',
          top,
          left: inset,
          right: inset,
          width: `calc(100% - ${inset * 2}px)`,
          height,
          pointerEvents: 'none',
          zIndex: 5,
        }}
      >
        {/* Soft neutral underside thickness */}
        <path
          d="M0 14 Q20 3 44 9 Q70 1 98 8 Q128 2 158 9 Q188 1 218 8 Q248 2 278 9 Q308 1 338 8 Q366 2 392 9 Q408 5 420 13 Q405 21 384 16 Q356 22 326 16 Q296 22 264 16 Q234 22 204 16 Q172 22 142 16 Q110 22 80 16 Q48 22 22 16 Q8 19 0 14 Z"
          fill="#e6e8ed"
        />
        {/* Crisp white settled snow */}
        <path
          d="M0 12 Q20 2 44 7 Q70 0 98 6 Q128 1 158 7 Q188 0 218 6 Q248 1 278 7 Q308 0 338 6 Q366 1 392 7 Q408 3 420 11 Q405 18 384 13 Q356 19 326 13 Q296 19 264 13 Q234 19 204 13 Q172 19 142 13 Q110 19 80 13 Q48 19 22 13 Q8 16 0 12 Z"
          fill="#ffffff"
        />
      </svg>
    );
  }

  if (variant === 'btn') {
    return (
      <svg
        viewBox="0 0 220 14"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          position: 'absolute',
          top,
          left: inset,
          right: inset,
          width: `calc(100% - ${inset * 2}px)`,
          height,
          pointerEvents: 'none',
          zIndex: 3,
        }}
      >
        <path
          d="M0 9 Q18 2 40 6 Q68 0 98 6 Q128 1 158 6 Q186 1 206 6 Q214 7 220 9 Q206 14 186 10 Q160 14 132 10 Q104 14 76 10 Q48 14 22 10 Q9 13 0 9 Z"
          fill="#e6e8ed"
        />
        <path
          d="M0 8 Q18 1 40 5 Q68 0 98 5 Q128 0 158 5 Q186 0 206 5 Q214 6 220 8 Q206 12 186 8.5 Q160 12 132 8.5 Q104 12 76 8.5 Q48 12 22 8.5 Q9 11 0 8 Z"
          fill="#ffffff"
        />
      </svg>
    );
  }

  // Cup-style thick scalloped snow cap for stat cards (SCORE / LEVEL / TIME)
  return (
    <svg
      viewBox="0 0 120 22"
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{
        position: 'absolute',
        top,
        left: inset,
        right: inset,
        width: `calc(100% - ${inset * 2}px)`,
        height,
        pointerEvents: 'none',
        zIndex: 3,
      }}
    >
      {/* Soft underside contour matching drawSnowCapOnCup */}
      <path
        d="M2 14 Q8 4 30 3 Q58 -2 88 3 Q112 4 118 14 Q108 21 94 17 Q78 22 60 17 Q42 22 26 17 Q12 21 2 14 Z"
        fill="#e6e8ed"
      />
      {/* Crisp white rounded cup-style cap */}
      <path
        d="M4 12 Q10 3 32 2 Q59 -2 87 2 Q110 3 116 12 Q106 18 92 14.5 Q76 19 60 14.5 Q44 19 28 14.5 Q14 18 4 12 Z"
        fill="#ffffff"
      />
      {/* Glossy snow highlights matching the cups */}
      <ellipse cx="38" cy="7" rx="11" ry="2.2" fill="#ffffff" opacity="0.95" />
      <ellipse cx="78" cy="8" rx="8" ry="1.8" fill="#ffffff" opacity="0.9" />
    </svg>
  );
}

interface CupState {
  x: number;
  y: number;
  lift: number;
  id: number;
  slot: number;
}

interface BurstParticle {
  x: number;
  y: number;
  t: number;
  dx: number;
  dy: number;
  r: number;
  color: string;
}

interface ServerRoundPayload {
  roundNumber: number;
  roundToken: string;
  level: number;
  ballStartSlot: number;
  moves: CupBooMove[];
  choreographyMs: number;
  answerWindowMs: number;
  restWindowMs: number;
}

type GamePhase = 'ready' | 'show' | 'shuffle' | 'pick' | 'reveal' | 'rest' | 'paused' | 'finished';
type SubMode = 'practice' | 'official';

export interface CupAndBooGameProps {
  mode: 'offline' | 'tournament';
  roomId?: string;
  address?: string | null;
  initialDisconnectCount?: number;
  onOfficialFinalized?: (summary: { score: number; level: number; durationMs: number; reason: string }) => void;
  onDisconnectHandled?: (action: 'retry_granted' | 'finalized') => void;
  onBack?: () => void;
}

const FONT_STACK = '"Outfit", system-ui, sans-serif';

export default function CupAndBooGame({
  mode,
  roomId,
  address,
  initialDisconnectCount = 0,
  onOfficialFinalized,
  onDisconnectHandled,
  onBack,
}: CupAndBooGameProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scoreValRef = useRef<HTMLDivElement | null>(null);
  const levelValRef = useRef<HTMLDivElement | null>(null);
  const timeValRef = useRef<HTMLDivElement | null>(null);
  const clockRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const choicesRef = useRef<HTMLDivElement | null>(null);
  const startBtnRef = useRef<HTMLButtonElement | null>(null);
  const pauseBtnRef = useRef<HTMLButtonElement | null>(null);
  const backBtnRef = useRef<HTMLButtonElement | null>(null);

  const [msg, setMsg] = useState<string>('Ready to play?');
  const [showSkip, setShowSkip] = useState<boolean>(mode === 'tournament');
  const [showChoices, setShowChoices] = useState<boolean>(false);
  const [showStartBtn, setShowStartBtn] = useState<boolean>(true);
  const [startLabel, setStartLabel] = useState<string>('START PRACTICE');
  const [showPauseBtn, setShowPauseBtn] = useState<boolean>(false);
  const [pauseLabel, setPauseLabel] = useState<string>('PAUSE AFTER ROUND');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Mutable animation & gameplay refs (matching reference HTML zero-overhead loop)
  const mountedRef = useRef<boolean>(true);
  const rafRef = useRef<number | null>(null);
  const generationRef = useRef<number>(0);
  const cupsRef = useRef<CupState[]>(CUP_BOO_SLOTS.map((x, id) => ({ x, y: 0, lift: 0, id, slot: id })));
  const scoreRef = useRef<number>(0);
  const levelRef = useRef<number>(1);
  const ballRef = useRef<number>(1);
  const phaseRef = useRef<GamePhase>('ready');
  const subModeRef = useRef<SubMode>('practice');
  const attemptRef = useRef<number>(0);
  const roundIdRef = useRef<number>(0);
  const themeRef = useRef<string[]>([...CUP_BOO_THEMES[0]]);
  const particlesRef = useRef<BurstParticle[]>([]);
  const deadlineRef = useRef<number>(0);
  const pauseRequestedRef = useRef<boolean>(false);
  const zoomRef = useRef<number>(1);
  const focusRef = useRef<number>(210);
  const elapsedRef = useRef<number>(0);
  const runStartRef = useRef<number | null>(null);
  const choosingRef = useRef<boolean>(false);

  // Server-authoritative official session refs
  const sessionTokenRef = useRef<string | null>(null);
  const currentServerRoundRef = useRef<ServerRoundPayload | null>(null);
  const officialActiveRef = useRef<boolean>(false);
  const officialFinalizedRef = useRef<boolean>(false);
  const disconnectSentRef = useRef<boolean>(false);
  const disconnectCountRef = useRef<number>(initialDisconnectCount);
  const startingOfficialRef = useRef<boolean>(false);

  const onOfficialFinalizedRef = useRef(onOfficialFinalized);
  const onDisconnectHandledRef = useRef(onDisconnectHandled);
  useEffect(() => {
    onOfficialFinalizedRef.current = onOfficialFinalized;
    onDisconnectHandledRef.current = onDisconnectHandled;
  }, [onOfficialFinalized, onDisconnectHandled]);

  useEffect(() => {
    disconnectCountRef.current = initialDisconnectCount;
  }, [initialDisconnectCount]);

  const applyThemeToDom = (nextTheme?: readonly string[]) => {
    const t = nextTheme ?? themeRef.current;
    if (rootRef.current) {
      rootRef.current.style.background = t[0];
      rootRef.current.style.color = t[4];
      rootRef.current.querySelectorAll<HTMLElement>('.cb-stat,.cb-choice').forEach((el) => {
        el.style.background = t[3];
        el.style.color = t[4];
      });
    }
    if (clockRef.current) clockRef.current.style.color = t[4];
    if (trackRef.current) trackRef.current.style.background = t[3];
    if (barRef.current) barRef.current.style.background = t[5];
    if (startBtnRef.current) {
      startBtnRef.current.style.background = t[2];
      startBtnRef.current.style.color = t[4];
    }
    if (pauseBtnRef.current) {
      pauseBtnRef.current.style.color = t[4];
      pauseBtnRef.current.style.background = t[3];
    }
    if (backBtnRef.current) {
      backBtnRef.current.style.color = t[4];
      backBtnRef.current.style.background = t[3];
    }
  };

  const resetCups = () => {
    cupsRef.current = CUP_BOO_SLOTS.map((x, id) => ({ x, y: 0, lift: 0, id, slot: id }));
  };

  const getTotalMs = (t: number = performance.now()) => {
    return elapsedRef.current + (runStartRef.current === null ? 0 : t - runStartRef.current);
  };

  const stopTime = () => {
    elapsedRef.current = getTotalMs();
    runStartRef.current = null;
  };

  const resumeTime = () => {
    if (runStartRef.current === null) {
      runStartRef.current = performance.now();
    }
  };

  const sleep = (ms: number, token: number) =>
    new Promise<boolean>((resolve) => {
      const id = window.setTimeout(() => {
        resolve(mountedRef.current && generationRef.current === token);
      }, ms);
      void id;
    });

  const tween = (ms: number, token: number, fn: (p: number) => void) =>
    new Promise<void>((done) => {
      const start = performance.now();
      const step = (now: number) => {
        if (!mountedRef.current || generationRef.current !== token) {
          done();
          return;
        }
        const p = Math.min(1, (now - start) / ms);
        fn(p);
        if (p < 1) {
          requestAnimationFrame(step);
        } else {
          done();
        }
      };
      requestAnimationFrame(step);
    });

  const liftCup = (cup: CupState, h: number, token: number) => {
    const from = cup.lift;
    return tween(CUP_BOO_TIMINGS.liftMs, token, (p) => {
      cup.lift = from + (h - from) * easeSmooth(p);
    });
  };

  const animateCamera = (target: number, x: number, token: number, ms = 300) => {
    const z0 = zoomRef.current;
    const f0 = focusRef.current;
    return tween(ms, token, (p) => {
      const e = easeSmooth(p);
      zoomRef.current = z0 + (target - z0) * e;
      focusRef.current = f0 + (x - f0) * e;
    });
  };

  const changeTheme = async (next: readonly string[], token: number) => {
    const old = themeRef.current.slice();
    await tween(CUP_BOO_TIMINGS.themeTransitionMs, token, (p) => {
      const e = easeSmooth(p);
      themeRef.current = next.map((c, i) => mixHex(old[i], c, e));
      applyThemeToDom();
    });
    if (mountedRef.current && generationRef.current === token) {
      themeRef.current = [...next];
      applyThemeToDom();
    }
  };

  const animateMove = async (dest: readonly number[], ms: number, arcs: readonly number[], token: number) => {
    const initial = cupsRef.current.map((c) => ({ x: c.x, slot: c.slot }));
    await tween(ms, token, (p) => {
      const e = easeSmooth(p);
      cupsRef.current.forEach((c, i) => {
        const oldSlot = initial[i].slot;
        c.x = initial[i].x + (CUP_BOO_SLOTS[dest[oldSlot]] - initial[i].x) * e;
        c.y = Math.sin(Math.PI * p) * arcs[oldSlot];
      });
    });
    if (!mountedRef.current || generationRef.current !== token) return;
    cupsRef.current.forEach((c, i) => {
      c.slot = dest[initial[i].slot];
      c.x = CUP_BOO_SLOTS[c.slot];
      c.y = 0;
    });
  };

  const burst = (x: number, y: number) => {
    const t = themeRef.current;
    const now = performance.now();
    for (let i = 0; i < 28; i++) {
      particlesRef.current.push({
        x,
        y,
        t: now,
        dx: Math.cos(i * 2.4) * 82,
        dy: Math.sin(i * 2.4) * 80,
        r: 2 + (i % 4),
        color: [t[2], t[5], '#ffffff'][i % 3],
      });
    }
  };

  const setClockVisible = (visible: boolean, text?: string) => {
    if (!clockRef.current) return;
    clockRef.current.style.display = visible ? 'block' : 'none';
    if (text !== undefined) {
      clockRef.current.textContent = text;
    }
  };

  const setBarPercent = (pct: number) => {
    if (!barRef.current) return;
    barRef.current.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  };

  const syncScoreDom = () => {
    if (scoreValRef.current) scoreValRef.current.textContent = String(scoreRef.current);
    if (levelValRef.current) levelValRef.current.textContent = String(levelRef.current);
  };

  const fireDisconnectBeacon = () => {
    if (
      mode !== 'tournament' ||
      !roomId ||
      !address ||
      !officialActiveRef.current ||
      officialFinalizedRef.current ||
      disconnectSentRef.current ||
      !sessionTokenRef.current
    ) {
      return;
    }
    disconnectSentRef.current = true;
    officialActiveRef.current = false;
    const payload = JSON.stringify({
      roomId,
      address,
      sessionToken: sessionTokenRef.current,
    });

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'text/plain' });
        const queued = navigator.sendBeacon('/api/tournaments/cup-boo/disconnect', blob);
        if (queued) return;
      }
    } catch {
      // Fallback below
    }

    try {
      void fetch('/api/tournaments/cup-boo/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: payload,
        keepalive: true,
      }).then((r) =>
        r
          .json()
          .then((d) => {
            if (d?.action === 'retry_granted' || d?.action === 'finalized') {
              onDisconnectHandledRef.current?.(d.action);
            }
          })
          .catch(() => {})
      );
    } catch {
      // Best-effort beacon
    }
  };

  const resetRun = (nextSubMode: SubMode) => {
    generationRef.current += 1;
    subModeRef.current = nextSubMode;
    scoreRef.current = 0;
    levelRef.current = 1;
    attemptRef.current = 0;
    roundIdRef.current = 0;
    elapsedRef.current = 0;
    runStartRef.current = null;
    zoomRef.current = 1;
    focusRef.current = 210;
    particlesRef.current = [];
    pauseRequestedRef.current = false;
    phaseRef.current = 'ready';
    choosingRef.current = false;
    resetCups();
    syncScoreDom();
    if (timeValRef.current) timeValRef.current.textContent = '0';
    setShowChoices(false);
    setClockVisible(false);
    setShowSkip(mode === 'tournament' && nextSubMode === 'practice');
    setPauseLabel('PAUSE AFTER ROUND');
    setShowPauseBtn(false);
    setErrorBanner(null);
  };

  const fetchOfficialStart = async (): Promise<ServerRoundPayload | null> => {
    if (!roomId || !address || startingOfficialRef.current) return null;
    startingOfficialRef.current = true;
    setErrorBanner(null);
    try {
      const res = await fetch('/api/tournaments/cup-boo/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getTelegramAuthHeaders(),
        },
        body: JSON.stringify({ roomId, address }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.session?.activeRound) {
        setErrorBanner(data.error || 'Could not start official attempt.');
        return null;
      }

      sessionTokenRef.current = data.session.sessionToken;
      currentServerRoundRef.current = data.session.activeRound;
      scoreRef.current = data.session.score ?? 0;
      levelRef.current = data.session.level ?? 1;
      elapsedRef.current = data.session.lastValidTimeMs ?? 0;
      disconnectCountRef.current = data.session.disconnectCount ?? disconnectCountRef.current;
      officialActiveRef.current = true;
      officialFinalizedRef.current = false;
      disconnectSentRef.current = false;
      syncScoreDom();
      return data.session.activeRound;
    } catch {
      setErrorBanner('Network error while starting official attempt.');
      return null;
    } finally {
      startingOfficialRef.current = false;
    }
  };

  const startOfficialMode = async () => {
    if (mode !== 'tournament') return;
    resetRun('official');
    const serverRound = await fetchOfficialStart();
    if (!serverRound || !mountedRef.current) {
      setShowStartBtn(true);
      setStartLabel("LET'S PLAY!");
      setMsg('Ready to play?');
      return;
    }
    await playRoundWithSequence(serverRound.ballStartSlot, serverRound.moves, serverRound.roundNumber);
  };

  const startRound = async () => {
    if (!['ready', 'rest', 'paused'].includes(phaseRef.current)) return;

    if (mode === 'tournament' && subModeRef.current === 'official') {
      if (phaseRef.current === 'ready') {
        await startOfficialMode();
        return;
      }
      const nextServer = currentServerRoundRef.current;
      if (nextServer) {
        await playRoundWithSequence(nextServer.ballStartSlot, nextServer.moves, nextServer.roundNumber);
      }
      return;
    }

    // Practice / Free Play local choreography
    const nextRoundNum = roundIdRef.current + 1;
    const { ballStartSlot, moves } = generateLocalRoundMoves(levelRef.current);
    await playRoundWithSequence(ballStartSlot, moves, nextRoundNum);
  };

  const playRoundWithSequence = async (
    ballStartSlot: number,
    moves: readonly CupBooMove[],
    roundNumber: number
  ) => {
    const token = generationRef.current;
    phaseRef.current = 'show';
    resumeTime();
    roundIdRef.current = roundNumber;

    const isPracticeSub = mode === 'tournament' && subModeRef.current === 'practice';
    if (isPracticeSub) {
      attemptRef.current += 1;
    }

    setShowStartBtn(false);
    setShowPauseBtn(mode === 'offline');
    setShowSkip(false);
    setErrorBanner(null);

    if (isPracticeSub) {
      setClockVisible(true, `ATTEMPT · ${attemptRef.current}`);
    } else {
      setClockVisible(false);
    }
    setBarPercent(100);

    await changeTheme(getCupBooThemeForRound(roundNumber), token);
    if (!mountedRef.current || generationRef.current !== token) return;

    resetCups();
    ballRef.current = ballStartSlot;
    setMsg('Remember the cup!');

    const ballCup = cupsRef.current[ballStartSlot];
    await Promise.all([liftCup(ballCup, 70, token), animateCamera(1.09, ballCup.x, token)]);
    if (!mountedRef.current || generationRef.current !== token) return;

    const okHold = await sleep(CUP_BOO_TIMINGS.revealHoldStartMs, token);
    if (!okHold) return;

    await Promise.all([liftCup(ballCup, 0, token), animateCamera(1, 210, token)]);
    if (!mountedRef.current || generationRef.current !== token) return;

    phaseRef.current = 'shuffle';
    setMsg('Follow the cup!');

    for (let i = 0; i < moves.length; i++) {
      await animateMove(moves[i].dest, moves[i].speed, moves[i].arcs, token);
      if (!mountedRef.current || generationRef.current !== token) return;
    }

    phaseRef.current = 'pick';
    choosingRef.current = false;
    deadlineRef.current = performance.now() + CUP_BOO_ANSWER_WINDOW_MS;
    setMsg('Which cup hides the ball?');
    setClockVisible(true, 'ANSWER · 5');
    setShowChoices(true);
  };

  const handleChoose = async (slot: number) => {
    if (phaseRef.current !== 'pick' || choosingRef.current) return;
    choosingRef.current = true;
    const token = generationRef.current;

    let effectiveSlot = slot;
    if (performance.now() >= deadlineRef.current) {
      effectiveSlot = -1;
    }

    phaseRef.current = 'reveal';
    setShowChoices(false);
    setClockVisible(false);
    triggerHaptic('light');

    const isOfficialTournament = mode === 'tournament' && subModeRef.current === 'official';
    let actualSlot = resolveBallSlot(
      ballRef.current,
      []
    );
    const actualCupFallback = cupsRef.current.find((c) => c.id === ballRef.current);
    if (actualCupFallback) actualSlot = actualCupFallback.slot;

    let correct = effectiveSlot !== -1 && effectiveSlot === actualSlot;
    let timedOut = effectiveSlot === -1;
    let serverFinalized = false;
    let nextServerRound: ServerRoundPayload | null = null;

    if (isOfficialTournament && roomId && address && sessionTokenRef.current && currentServerRoundRef.current) {
      try {
        const res = await fetch('/api/tournaments/cup-boo/answer', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getTelegramAuthHeaders(),
          },
          body: JSON.stringify({
            roomId,
            address,
            sessionToken: sessionTokenRef.current,
            roundToken: currentServerRoundRef.current.roundToken,
            roundNumber: currentServerRoundRef.current.roundNumber,
            selectedSlot: effectiveSlot,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setErrorBanner(data.error || 'Unable to verify your answer.');
          // A failed HTTP/DB request is not a recorded game result.
          stopTime();
          phaseRef.current = 'finished';
          setShowChoices(false);
          setShowStartBtn(false);
          return;
        } else {
          correct = Boolean(data.correct);
          timedOut = Boolean(data.timedOut);
          actualSlot = typeof data.actualSlot === 'number' ? data.actualSlot : actualSlot;
          scoreRef.current = data.score;
          levelRef.current = data.level;
          elapsedRef.current = data.lastValidTimeMs ?? elapsedRef.current;
          serverFinalized = Boolean(data.finalized);
          runStartRef.current = serverFinalized ? null : performance.now();
          nextServerRound = data.nextRound ?? null;
          if (serverFinalized) {
            officialActiveRef.current = false;
            officialFinalizedRef.current = true;
          }
          syncScoreDom();
        }
      } catch {
        setErrorBanner('Connection lost while verifying your answer.');
        fireDisconnectBeacon();
        return;
      }
    } else {
      if (correct) {
        scoreRef.current += 1;
        levelRef.current += 1;
        syncScoreDom();
      } else if (mode === 'offline') {
        stopTime();
        setShowPauseBtn(false);
      }
    }

    const actual = cupsRef.current.find((c) => c.slot === actualSlot) ?? cupsRef.current.find((c) => c.id === ballRef.current);
    const chosen = effectiveSlot >= 0 ? cupsRef.current.find((c) => c.slot === effectiveSlot) : undefined;

    if (chosen) {
      await liftCup(chosen, 70, token);
      if (!mountedRef.current || generationRef.current !== token) return;
    }

    if (!correct && actual) {
      if (chosen) {
        const okWait = await sleep(CUP_BOO_TIMINGS.wrongDelayBeforeActualMs, token);
        if (!okWait) return;
      }
      await liftCup(actual, 70, token);
      if (!mountedRef.current || generationRef.current !== token) return;
    }

    const endMsg = correct
      ? getSloganForScore(scoreRef.current)
      : timedOut
      ? 'Time’s up! Well played!'
      : 'Well played!';
    setMsg(endMsg);

    if (correct && actual) {
      burst(actual.x, 172);
    }

    if (actual) {
      await animateCamera(1.08, actual.x, token, CUP_BOO_TIMINGS.revealCameraInMs);
      if (!mountedRef.current || generationRef.current !== token) return;
      const okHold = await sleep(CUP_BOO_TIMINGS.revealHoldEndMs, token);
      if (!okHold) return;
      await animateCamera(1, 210, token, CUP_BOO_TIMINGS.revealCameraOutMs);
      if (!mountedRef.current || generationRef.current !== token) return;
    }

    // Practice inside tournament mode finishes after exactly 3 rounds → reset to official ready state
    if (mode === 'tournament' && subModeRef.current === 'practice' && attemptRef.current >= CUP_BOO_MAX_PRACTICE_ROUNDS) {
      resetRun('official');
      themeRef.current = [...CUP_BOO_THEMES[0]];
      applyThemeToDom();
      phaseRef.current = 'ready';
      setMsg('Ready to play?');
      setBarPercent(100);
      setShowStartBtn(true);
      setStartLabel("LET'S PLAY!");
      setShowSkip(false);
      return;
    }

    // Official tournament run finished (wrong / timeout / finalized)
    if (isOfficialTournament && (!correct || serverFinalized)) {
      stopTime();
      phaseRef.current = 'finished';
      setMsg(`Well played! · Final score: ${scoreRef.current}`);
      setBarPercent(0);
      setShowStartBtn(false); // No Free Play / replay button inside official tournament game!
      setShowPauseBtn(false);
      onOfficialFinalizedRef.current?.({
        score: scoreRef.current,
        level: Math.max(0, levelRef.current - 1),
        durationMs: elapsedRef.current,
        reason: timedOut ? 'timeout' : 'wrong',
      });
      return;
    }

    // Offline Free Play run finished on wrong/timeout
    if (mode === 'offline' && !correct) {
      phaseRef.current = 'finished';
      setMsg(`Well played! · Final score: ${scoreRef.current}`);
      setBarPercent(0);
      setShowPauseBtn(false);
      setShowStartBtn(true);
      setStartLabel('NEW PRACTICE');
      return;
    }

    // Offline Pause after round
    if (mode === 'offline' && pauseRequestedRef.current) {
      phaseRef.current = 'paused';
      stopTime();
      pauseRequestedRef.current = false;
      setShowPauseBtn(false);
      setShowStartBtn(true);
      setStartLabel('CONTINUE');
      setMsg('Ready for the next round?');
      return;
    }

    // Advance next server round pointer for official tournament
    if (isOfficialTournament && nextServerRound) {
      currentServerRoundRef.current = nextServerRound;
    }

    // Automatic 5s rest between rounds
    phaseRef.current = 'rest';
    deadlineRef.current = performance.now() + CUP_BOO_REST_WINDOW_MS;
    setClockVisible(true, 'NEXT · 5');
    setMsg('Next round is coming!');
    setShowSkip(mode === 'tournament' && subModeRef.current === 'practice');
  };

  // Canvas animation loop & responsive DPR setup
  useEffect(() => {
    mountedRef.current = true;
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    cv.width = CUP_BOO_W * 2;
    cv.height = CUP_BOO_H * 2;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    applyThemeToDom();

    const drawEllipse = (x: number, y: number, rx: number, ry: number, color: string) => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    };

    const drawStar = (x: number, y: number, r: number, color: string) => {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 - Math.PI / 2;
        const rr = i % 2 ? r * 0.35 : r;
        const px = x + Math.cos(a) * rr;
        const py = y + Math.sin(a) * rr;
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };

    const drawSnowCapOnCup = () => {
      // Soft neutral underside shadow beneath snow cap (no blue line/tint)
      ctx.beginPath();
      ctx.moveTo(-30, -79);
      ctx.quadraticCurveTo(-28, -94, -10, -96);
      ctx.quadraticCurveTo(0, -102, 12, -96);
      ctx.quadraticCurveTo(28, -94, 30, -79);
      ctx.quadraticCurveTo(24, -71, 16, -75);
      ctx.quadraticCurveTo(8, -69, 0, -74);
      ctx.quadraticCurveTo(-10, -68, -18, -75);
      ctx.quadraticCurveTo(-26, -71, -30, -79);
      ctx.closePath();
      ctx.fillStyle = '#e6e8ed';
      ctx.fill();

      // Main crisp white snow cap perched on top of the cup
      ctx.beginPath();
      ctx.moveTo(-29, -81);
      ctx.quadraticCurveTo(-26, -95, -9, -97);
      ctx.quadraticCurveTo(1, -103, 13, -97);
      ctx.quadraticCurveTo(27, -95, 29, -81);
      ctx.quadraticCurveTo(22, -74, 14, -78);
      ctx.quadraticCurveTo(6, -72, -1, -77);
      ctx.quadraticCurveTo(-10, -72, -17, -78);
      ctx.quadraticCurveTo(-24, -74, -29, -81);
      ctx.closePath();
      ctx.fillStyle = '#f8fafc';
      ctx.fill();

      // Tiny glossy snow highlight
      drawEllipse(-10, -90, 6.5, 2.8, '#ffffff');
      drawEllipse(9, -88, 4.5, 2.1, '#ffffff');
    };

    const drawCup = (c: CupState, theme: readonly string[]) => {
      ctx.save();
      ctx.translate(c.x, 190 + c.y - c.lift);
      ctx.beginPath();
      ctx.moveTo(-39, 0);
      ctx.quadraticCurveTo(-45, -3, -42, -14);
      ctx.lineTo(-28, -79);
      ctx.quadraticCurveTo(0, -95, 28, -79);
      ctx.lineTo(42, -14);
      ctx.quadraticCurveTo(45, -3, 39, 0);
      ctx.closePath();
      ctx.fillStyle = theme[2];
      ctx.fill();
      drawEllipse(0, -80, 28, 8, theme[2]);
      drawEllipse(0, -2, 39, 6, theme[5]);
      drawEllipse(0, -6, 39, 4, theme[2]);
      // Light rim frost edge along bottom skirt
      ctx.beginPath();
      ctx.moveTo(-37, -14);
      ctx.quadraticCurveTo(0, -9, 37, -14);
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Accumulated snow sitting on top of every cup (moves & lifts with cup)
      drawSnowCapOnCup();
      ctx.restore();
    };

    const drawTableSnowBank = () => {
      ctx.beginPath();
      ctx.moveTo(0, 200);
      for (let x = 0; x <= CUP_BOO_W + 40; x += 42) {
        const peak = 193 + Math.sin(x * 0.045) * 2.6;
        ctx.quadraticCurveTo(x + 21, peak, x + 42, 199 + Math.cos(x * 0.03) * 1.4);
      }
      ctx.lineTo(CUP_BOO_W, 210);
      ctx.lineTo(0, 210);
      ctx.closePath();
      ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.fill();
    };

    const snowFlakes = Array.from({ length: 48 }, (_, i) => ({
      baseX: (i * 89 + 13) % CUP_BOO_W,
      speed: 0.011 + (i % 4) * 0.0045,
      offset: i * 57,
      radius: 1.2 + (i % 4) * 0.65,
      sway: 4 + (i % 3) * 3.5,
      alpha: 0.55 + (i % 3) * 0.16,
    }));

    const render = (t: number) => {
      if (!mountedRef.current) return;
      const theme = themeRef.current;

      ctx.clearRect(0, 0, CUP_BOO_W, CUP_BOO_H);
      // Clean flat stage background (no cloudy/hazy sky gradient or misty blobs)
      ctx.fillStyle = theme[1];
      ctx.fillRect(0, 0, CUP_BOO_W, CUP_BOO_H);

      // Gentle falling background snowflakes
      for (let i = 0; i < snowFlakes.length; i++) {
        const f = snowFlakes[i];
        const x = (f.baseX + Math.sin(t / (1800 + (i % 5) * 260) + i) * f.sway + CUP_BOO_W) % CUP_BOO_W;
        const y = (f.offset + t * f.speed) % (CUP_BOO_H + 8) - 4;
        ctx.globalAlpha = f.alpha;
        drawEllipse(x, y, f.radius, f.radius, '#ffffff');
      }
      ctx.globalAlpha = 1;

      // 10 crisp ambient stars
      for (let i = 0; i < 10; i++) {
        drawStar(22 + i * 43, 24 + (i % 3) * 15, 3 + (i % 3), '#ffffffc0');
      }

      // Snowy table surface strip
      ctx.fillStyle = mixHex(theme[1], '#f8fafc', 0.65);
      ctx.fillRect(0, 198, CUP_BOO_W, 72);
      drawTableSnowBank();

      // Camera transform
      ctx.save();
      ctx.translate(focusRef.current, 150);
      ctx.scale(zoomRef.current, zoomRef.current);
      ctx.translate(-focusRef.current, -150);

      // Slot shadows & labels 01 / 02 / 03
      CUP_BOO_SLOTS.forEach((x, i) => {
        drawEllipse(x, 212, 44, 7, mixHex(theme[1], theme[5], 0.22));
        ctx.fillStyle = theme[4];
        ctx.font = '500 11px "Outfit", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('0' + (i + 1), x, 245);
      });

      // Sorted cups + ball (no face, no extra shadow)
      [...cupsRef.current]
        .sort((a, b) => a.y - b.y)
        .forEach((c) => {
          if (c.id === ballRef.current && c.lift > 0) {
            drawEllipse(c.x, 172 + c.y, 17, 17, theme[5]);
          }
          drawCup(c, theme);
        });

      // 28 star burst particles
      const alive: BurstParticle[] = [];
      for (const p of particlesRef.current) {
        const age = t - p.t;
        if (age < CUP_BOO_TIMINGS.particleLifetimeMs) {
          alive.push(p);
          const f = age / CUP_BOO_TIMINGS.particleLifetimeMs;
          ctx.globalAlpha = Math.max(0, 1 - f);
          drawStar(p.x + p.dx * f, p.y + p.dy * f + 28 * f * f, p.r * (1 - f * 0.5), p.color);
          ctx.globalAlpha = 1;
        }
      }
      particlesRef.current = alive;
      ctx.restore();

      // Subtle foreground snowflakes drifting across the frosty scene
      for (let i = 0; i < 12; i++) {
        const f = snowFlakes[i * 3];
        const x = ((f.baseX * 1.3 + 41) % CUP_BOO_W) + Math.cos(t / 1500 + i) * 6;
        const y = (f.offset * 1.7 + t * (f.speed * 1.35)) % (CUP_BOO_H + 8) - 4;
        ctx.globalAlpha = 0.72;
        drawEllipse(x, y, f.radius * 1.15, f.radius * 1.15, '#ffffff');
      }
      ctx.globalAlpha = 1;

      // Displayed integer time (raw ms preserved in refs & server)
      if (timeValRef.current) {
        timeValRef.current.textContent = String(Math.floor(getTotalMs(t) / 1000));
      }

      if (phaseRef.current === 'pick' || phaseRef.current === 'rest') {
        const left = Math.max(0, deadlineRef.current - performance.now());
        const sec = Math.ceil(left / 1000);
        if (clockRef.current) {
          clockRef.current.textContent = (phaseRef.current === 'pick' ? 'ANSWER · ' : 'NEXT · ') + sec;
        }
        setBarPercent(left / 50);
        if (left <= 0) {
          if (phaseRef.current === 'pick') {
            void handleChoose(-1);
          } else {
            void startRound();
          }
        }
      }

      rafRef.current = requestAnimationFrame(render);
    };

    rafRef.current = requestAnimationFrame(render);

    const handlePageHide = () => {
      fireDisconnectBeacon();
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      window.removeEventListener('pagehide', handlePageHide);
      fireDisconnectBeacon();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phaseRef.current !== 'pick' || choosingRef.current) return;
    const cv = canvasRef.current;
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    const x = ((e.clientX - r.left) * CUP_BOO_W) / r.width;
    const y = ((e.clientY - r.top) * CUP_BOO_H) / r.height;
    if (y < 85 || y > 255) return;
    const slotIdx = CUP_BOO_SLOTS.reduce(
      (best, pos, idx) => (Math.abs(pos - x) < Math.abs(CUP_BOO_SLOTS[best] - x) ? idx : best),
      0
    );
    if (Math.abs(CUP_BOO_SLOTS[slotIdx] - x) < 58) {
      void handleChoose(slotIdx);
    }
  };

  const handleStartClick = () => {
    triggerHaptic('medium');
    if (mode === 'offline' && phaseRef.current === 'finished') {
      resetRun('practice');
      setPauseLabel('PAUSE AFTER ROUND');
      void startRound();
      return;
    }
    if (mode === 'tournament' && subModeRef.current === 'official' && phaseRef.current === 'ready') {
      void startOfficialMode();
      return;
    }
    setPauseLabel('PAUSE AFTER ROUND');
    void startRound();
  };

  const handleSkipClick = () => {
    if (mode !== 'tournament' || subModeRef.current !== 'practice') return;
    if (!['ready', 'rest'].includes(phaseRef.current)) return;
    triggerHaptic('medium');
    void startOfficialMode();
  };

  const handlePauseClick = () => {
    if (mode !== 'offline') return;
    triggerHaptic('light');
    if (phaseRef.current === 'rest') {
      phaseRef.current = 'paused';
      stopTime();
      setClockVisible(false);
      setShowPauseBtn(false);
      setShowStartBtn(true);
      setStartLabel('CONTINUE');
      setMsg('Ready for the next round?');
    } else if (['show', 'shuffle', 'pick', 'reveal'].includes(phaseRef.current)) {
      pauseRequestedRef.current = !pauseRequestedRef.current;
      setPauseLabel(pauseRequestedRef.current ? 'PAUSE REQUESTED · CANCEL' : 'PAUSE AFTER ROUND');
    }
  };

  return (
    <div
      ref={rootRef}
      data-no-snow="true"
      style={{
        fontFamily: FONT_STACK,
        borderRadius: 22,
        padding: 14,
        paddingTop: onBack ? 14 : 16,
        transition: 'background .3s',
        color: CUP_BOO_THEMES[0][4],
        background: CUP_BOO_THEMES[0][0],
        width: '100%',
        boxSizing: 'border-box',
        position: 'relative',
        overflow: 'visible',
        border: 'none',
        marginTop: 8,
      }}
    >
      {/* Prominent settled snow sitting clearly on the main game card head (no blue line) */}
      <CupStyleSnowCap variant="card" height={18} top={-10} inset={12} />

      {/* Optional in-card Back button with settled snow cap (for both Offline & Tournament) */}
      {onBack && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            marginBottom: 14,
            marginTop: 4,
          }}
        >
          <button
            ref={backBtnRef}
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onBack();
            }}
            aria-label="Back"
            style={{
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 12,
              border: 'none',
              background: CUP_BOO_THEMES[0][3],
              color: CUP_BOO_THEMES[0][4],
              fontFamily: FONT_STACK,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              cursor: 'pointer',
              overflow: 'visible',
            }}
          >
            <CupStyleSnowCap variant="btn" height={10} top={-6} inset={4} />
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        </div>
      )}

      {/* 3 Stat Cards: SCORE / LEVEL / TIME with thick cup-style snow caps on their roofs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, marginTop: onBack ? 2 : 6 }}>
        {[
          { label: 'SCORE', initial: 0, ref: scoreValRef },
          { label: 'LEVEL', initial: 1, ref: levelValRef },
          { label: 'TIME', initial: 0, ref: timeValRef },
        ].map((item) => (
          <div
            key={item.label}
            className="cb-stat"
            data-no-snow="true"
            style={{
              flex: 1,
              textAlign: 'center',
              borderRadius: 13,
              padding: '12px 10px 10px',
              background: CUP_BOO_THEMES[0][3],
              color: CUP_BOO_THEMES[0][4],
              position: 'relative',
              overflow: 'visible',
              border: 'none',
            }}
          >
            <CupStyleSnowCap variant="cup" height={14} top={-8} inset={3} />
            <div style={{ fontSize: 10, fontWeight: 500, letterSpacing: '0.6px' }}>{item.label}</div>
            <div
              ref={item.ref}
              style={{
                fontSize: 25,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                marginTop: 3,
                lineHeight: 1.1,
              }}
            >
              {item.initial}
            </div>
          </div>
        ))}
      </div>

      {/* Arena Canvas + Floating Pill Clock (no blue borders) */}
      <div style={{ position: 'relative' }}>
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          style={{
            display: 'block',
            width: '100%',
            aspectRatio: '420 / 270',
            borderRadius: 18,
            touchAction: 'manipulation',
            cursor: showChoices ? 'pointer' : 'default',
            border: 'none',
          }}
        />
        <div
          ref={clockRef}
          style={{
            display: 'none',
            position: 'absolute',
            top: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(255,255,255,0.96)',
            borderRadius: 99,
            padding: '5px 16px',
            fontSize: 12,
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
            color: CUP_BOO_THEMES[0][4],
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            border: 'none',
          }}
        />
      </div>

      {/* 4px Progress Bar */}
      <div
        ref={trackRef}
        style={{
          height: 4,
          borderRadius: 9,
          margin: '12px 0',
          overflow: 'hidden',
          background: CUP_BOO_THEMES[0][3],
        }}
      >
        <div
          ref={barRef}
          style={{
            height: '100%',
            width: '100%',
            borderRadius: 9,
            background: CUP_BOO_THEMES[0][5],
          }}
        />
      </div>

      {/* Message & Skip & Start Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          minHeight: 36,
          flexWrap: 'wrap',
        }}
      >
        <div
          style={{
            textAlign: 'center',
            fontSize: 13,
            fontWeight: 500,
            padding: 4,
          }}
        >
          {msg}
        </div>
        {showSkip && (
          <button
            type="button"
            onClick={handleSkipClick}
            style={{
              position: 'relative',
              border: 0,
              background: 'rgba(255,255,255,0.65)',
              color: 'inherit',
              fontFamily: FONT_STACK,
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              padding: '6px 12px',
              borderRadius: 10,
              overflow: 'visible',
            }}
          >
            <CupStyleSnowCap variant="btn" height={8} top={-5} inset={4} />
            Skip &amp; Start
          </button>
        )}
      </div>

      {errorBanner && (
        <div
          style={{
            textAlign: 'center',
            fontSize: 12,
            fontWeight: 600,
            color: '#991b1b',
            padding: '4px 8px 8px',
          }}
        >
          {errorBanner}
        </div>
      )}

      {/* Cup Slot Buttons 1 / 2 / 3 with settled snow caps */}
      <div
        ref={choicesRef}
        style={{
          display: showChoices ? 'flex' : 'none',
          gap: 8,
          marginBottom: 12,
          marginTop: 6,
        }}
      >
        {[0, 1, 2].map((slotIdx) => (
          <button
            key={slotIdx}
            type="button"
            className="cb-choice"
            onClick={() => void handleChoose(slotIdx)}
            style={{
              position: 'relative',
              flex: 1,
              border: 0,
              borderRadius: 11,
              padding: '13px 12px 11px',
              fontFamily: FONT_STACK,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              background: CUP_BOO_THEMES[0][3],
              color: CUP_BOO_THEMES[0][4],
              overflow: 'visible',
            }}
          >
            <CupStyleSnowCap variant="btn" height={9} top={-5} inset={4} />
            {slotIdx + 1}
          </button>
        ))}
      </div>

      {/* Primary Action Button with prominent settled snow cap */}
      <button
        ref={startBtnRef}
        type="button"
        onClick={handleStartClick}
        style={{
          position: 'relative',
          display: showStartBtn ? 'block' : 'none',
          width: '100%',
          marginTop: 6,
          border: 0,
          borderRadius: 13,
          padding: '15px 14px 13px',
          fontFamily: FONT_STACK,
          fontSize: 12,
          fontWeight: 600,
          cursor: 'pointer',
          background: CUP_BOO_THEMES[0][2],
          color: CUP_BOO_THEMES[0][4],
          overflow: 'visible',
        }}
      >
        <CupStyleSnowCap variant="btn" height={12} top={-7} inset={10} />
        {startLabel}
      </button>

      {/* Pause Button — ONLY in Offline Free Play, with settled snow cap */}
      {mode === 'offline' && (
        <button
          ref={pauseBtnRef}
          type="button"
          onClick={handlePauseClick}
          style={{
            position: 'relative',
            display: showPauseBtn ? 'block' : 'none',
            margin: '14px auto 2px',
            border: 0,
            borderRadius: 11,
            background: CUP_BOO_THEMES[0][3],
            fontFamily: FONT_STACK,
            fontSize: 11,
            fontWeight: 600,
            padding: '10px 20px 8px',
            cursor: 'pointer',
            color: CUP_BOO_THEMES[0][4],
            overflow: 'visible',
          }}
        >
          <CupStyleSnowCap variant="btn" height={9} top={-5} inset={6} />
          {pauseLabel}
        </button>
      )}
    </div>
  );
}
