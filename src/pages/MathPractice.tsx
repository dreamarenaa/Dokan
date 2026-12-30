import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { triggerHaptic, triggerHapticNotification } from '../lib/haptic';
import { ArrowLeft, ShieldAlert, Award, Target, Sparkles, Flame, Crown } from 'lucide-react';

declare global {
  interface Window {
    Telegram?: any;
  }
}

// SECURE 64-BIT DOUBLE-MIX HASHING UTILITY (Anti-Memory Snooping Engine)
const hashValue = (value: number | string, salt: string) => {
  const combined = `${value}-${salt}`;
  let h1 = 0xdeadbeef, h2 = 0x41c64e6d;
  for (let i = 0; i < combined.length; i++) {
    const ch = combined.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h1 >>> 0).toString(16) + (h2 >>> 0).toString(16));
};

// SECURE SCRAMBLED SVG-BASED QUESTION RENDERER:
// Renders math symbols by shuffling the characters' DOM order, but positioning them correctly via x coordinates.
// This completely destroys the linear text order in DOM readers, making math scraping bots read garbage.
function SecureSVGQuestion({ text }: { text: string }) {
  const chars = text.split('');
  const charWidth = 32;
  const totalWidth = chars.length * charWidth;
  const startX = 200 - totalWidth / 2;

  const items = chars.map((char, idx) => ({
    char,
    x: startX + idx * charWidth + charWidth / 2,
    dy: idx % 2 === 0 ? "0.012em" : "-0.012em"
  }));

  // Shuffle the items to scramble DOM order
  const shuffledItems = React.useMemo(() => {
    return [...items].sort(() => Math.random() - 0.5);
  }, [text]);

  return (
    <svg viewBox="0 0 400 80" className="w-full h-full select-none pointer-events-none" style={{ maxHeight: '80px' }}>
      <g fontSize="42" fontWeight="900" fill="#ffffff">
        {shuffledItems.map((item, index) => (
          <text
            key={index}
            x={item.x}
            y="55%"
            textAnchor="middle"
            dominantBaseline="central"
          >
            <tspan dy={item.dy}>
              {item.char}
            </tspan>
          </text>
        ))}
      </g>
    </svg>
  );
}

// SECURE CHOICE SVG RENDERER:
// Shuffles the digits' DOM order, rendering them centered with correct x offsets.
function SecureChoiceSVG({ value }: { value: number }) {
  const text = value.toString();
  const chars = text.split('');
  const charWidth = 18;
  const totalWidth = chars.length * charWidth;
  const startX = 50 - totalWidth / 2;

  const items = chars.map((char, idx) => ({
    char,
    x: startX + idx * charWidth + charWidth / 2
  }));

  const shuffled = React.useMemo(() => {
    return [...items].sort(() => Math.random() - 0.5);
  }, [value]);

  return (
    <svg viewBox="0 0 100 50" className="w-full h-full select-none pointer-events-none" style={{ maxHeight: '55px', maxWidth: '100px' }}>
      <g fontSize="28" fontWeight="900" fill="currentColor">
        {shuffled.map((item, index) => (
          <text
            key={index}
            x={item.x}
            y="50%"
            textAnchor="middle"
            dominantBaseline="central"
          >
            {item.char}
          </text>
        ))}
      </g>
    </svg>
  );
}

export default function MathPractice() {
  const navigate = useNavigate();

  // Core Game States
  const [gameState, setGameState] = useState<'menu' | 'countdown' | 'playing' | 'result'>('menu');
  const [currentMode, setCurrentMode] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [countdownNum, setCountdownNum] = useState<number>(3);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  // Synced state variables
  const [scoreP, setScoreP] = useState<number>(0);
  const [scoreAI, setScoreAI] = useState<number>(0);
  const [question, setQuestion] = useState<string>('?');
  const [choices, setChoices] = useState<number[]>([]);

  // Feedback and animation indexes
  const [playerClickedIndex, setPlayerClickedIndex] = useState<number | null>(null);
  const [aiClickedIndex, setAiClickedIndex] = useState<number | null>(null);

  // Hidden references for math engine parameters & anti-cheat
  const lockRef = useRef<boolean>(false);
  const aiTimeoutRef = useRef<any>(null);
  const saltRef = useRef<string>(Math.random().toString(36).substring(2));
  const hashedAnsRef = useRef<string>('');
  const scoreSaltRef = useRef<string>(Math.random().toString(36).substring(2));
  const scorePChecksumRef = useRef<string>('');
  const scoreAIChecksumRef = useRef<string>('');
  const roundStartTimeRef = useRef<number>(0);

  // References to keep state values up to date without stale closures in native Telegram handlers
  const gameStateRef = useRef(gameState);
  const isPausedRef = useRef(isPaused);
  const choicesRef = useRef(choices);
  const scorePRef = useRef(scoreP);
  const scoreAIRef = useRef(scoreAI);

  useEffect(() => { gameStateRef.current = gameState; }, [gameState]);
  useEffect(() => { isPausedRef.current = isPaused; }, [isPaused]);
  useEffect(() => { choicesRef.current = choices; }, [choices]);
  useEffect(() => { scorePRef.current = scoreP; }, [scoreP]);
  useEffect(() => { scoreAIRef.current = scoreAI; }, [scoreAI]);

  const WIN_SCORE = 10;

  const config = {
    easy: { minT: 2500, maxT: 4500, err: 0.25 },
    medium: { minT: 1600, maxT: 2800, err: 0.12 },
    hard: { minT: 700, maxT: 1400, err: 0.04 }
  };

  // Secure score modification functions to sync checksums seamlessly
  const updateScoreP = (val: number) => {
    scorePChecksumRef.current = hashValue(val, scoreSaltRef.current);
    setScoreP(val);
  };

  const updateScoreAI = (val: number) => {
    scoreAIChecksumRef.current = hashValue(val, scoreSaltRef.current);
    setScoreAI(val);
  };

  // Telegram Integration
  useEffect(() => {
    if (window.Telegram && window.Telegram.WebApp) {
      const tg = window.Telegram.WebApp;
      tg.ready();
      tg.expand();

      const backButton = tg.BackButton;
      backButton.show();
      const handleBack = () => {
        triggerHaptic('light');
        if (gameStateRef.current === 'playing') {
          const newPause = !isPausedRef.current;
          setIsPaused(newPause);
          if (newPause) {
            if (aiTimeoutRef.current) clearTimeout(aiTimeoutRef.current);
          } else {
            if (!lockRef.current) {
              const correctAns = choicesRef.current.find(c => hashValue(c, saltRef.current) === hashedAnsRef.current) || 0;
              aiThink(correctAns, choicesRef.current, scorePRef.current, scoreAIRef.current);
            }
          }
        } else {
          navigate('/games');
        }
      };
      backButton.onClick(handleBack);

      return () => {
        backButton.offClick(handleBack);
        backButton.hide();
      };
    }
  }, [navigate]);

  // Desktop keyboard escape listener to pause
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && gameStateRef.current === 'playing') {
        triggerHaptic('light');
        const newPause = !isPausedRef.current;
        setIsPaused(newPause);
        if (newPause) {
          if (aiTimeoutRef.current) clearTimeout(aiTimeoutRef.current);
        } else {
          if (!lockRef.current) {
            const correctAns = choicesRef.current.find(c => hashValue(c, saltRef.current) === hashedAnsRef.current) || 0;
            aiThink(correctAns, choicesRef.current, scorePRef.current, scoreAIRef.current);
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Cleanup timers on component destruction
  useEffect(() => {
    return () => {
      if (aiTimeoutRef.current) clearTimeout(aiTimeoutRef.current);
    };
  }, []);

  // SECURE ANTI-DEBUGGER AND PAGE-FREEZE DETECTOR
  useEffect(() => {
    if (gameState !== 'playing') return;

    let lastTime = performance.now();
    const check = setInterval(() => {
      const now = performance.now();
      const delta = now - lastTime;
      // If code execution is halted by debugger breakpoint, delta will spike significantly
      if (delta > 2000) {
        console.warn("[Anti-Cheat] Debugger pause or time-dilation script detected! Resetting progress...");
        triggerHapticNotification('error');
        updateScoreP(0);
      }
      lastTime = now;
    }, 200);

    return () => clearInterval(check);
  }, [gameState]);

  // Anti-Cheat State Tampering Protection (Prevents changing values directly in React DevTools)
  useEffect(() => {
    if (gameState === 'playing' || gameState === 'result') {
      const expectedP = hashValue(scoreP, scoreSaltRef.current);
      const expectedAI = hashValue(scoreAI, scoreSaltRef.current);
      
      if (scorePChecksumRef.current && scorePChecksumRef.current !== expectedP) {
        console.warn("[Anti-Cheat] Player score tampering detected! Resetting state...");
        triggerHapticNotification('error');
        updateScoreP(0);
      }
      if (scoreAIChecksumRef.current && scoreAIChecksumRef.current !== expectedAI) {
        console.warn("[Anti-Cheat] AI score tampering detected! Resetting state...");
        updateScoreAI(0);
      }
    }
  }, [scoreP, scoreAI, gameState]);

  // Helper random generator
  const rand = (min: number, max: number) => {
    return Math.floor(Math.random() * (max - min + 1) + min);
  };

  // Flow launcher
  const startFlow = (mode: 'easy' | 'medium' | 'hard') => {
    triggerHaptic('medium');
    setCurrentMode(mode);
    setGameState('countdown');
    setCountdownNum(3);
  };

  // Countdown timer matching interval of original HTML
  useEffect(() => {
    if (gameState !== 'countdown') return;

    const timer = setInterval(() => {
      setCountdownNum((prev) => {
        triggerHaptic('light');
        if (prev <= 1) {
          clearInterval(timer);
          updateScoreP(0);
          updateScoreAI(0);
          setGameState('playing');
          return 3;
        }
        return prev - 1;
      });
    }, 750);

    return () => clearInterval(timer);
  }, [gameState]);

  // Round Initializer (Instantly computes math formula - NO latency lag)
  const newRound = (currentScoreP: number, currentScoreAI: number) => {
    if (currentScoreP >= WIN_SCORE || currentScoreAI >= WIN_SCORE) return;
    
    lockRef.current = false;
    setPlayerClickedIndex(null);
    setAiClickedIndex(null);

    const ops = ['+', '-', '×', '÷'];
    const op = ops[Math.floor(Math.random() * ops.length)];
    let a = 0, b = 0, q = '', ansVal = 0;

    if (op === '+') {
      a = rand(10, 80);
      b = rand(10, 80);
      ansVal = a + b;
      q = `${a} + ${b}`;
    } else if (op === '-') {
      a = rand(20, 95);
      b = rand(5, a - 5);
      ansVal = a - b;
      q = `${a} - ${b}`;
    } else if (op === '×') {
      a = rand(2, 11);
      b = rand(3, 10);
      ansVal = a * b;
      q = `${a} × ${b}`;
    } else {
      ansVal = rand(2, 11);
      b = rand(2, 9);
      a = ansVal * b;
      q = `${a} ÷ ${b}`;
    }

    const quest = q + " = ?";
    setQuestion(quest);

    // Generate new salt and hash the answer for memory safety
    saltRef.current = Math.random().toString(36).substring(2);
    hashedAnsRef.current = hashValue(ansVal, saltRef.current);
    
    roundStartTimeRef.current = Date.now();

    // Create unique choices
    let choicesList = [ansVal];
    while (choicesList.length < 3) {
      let w = ansVal + rand(-7, 7);
      if (w > 0 && !choicesList.includes(w)) {
        choicesList.push(w);
      }
    }
    choicesList.sort(() => Math.random() - 0.5);
    setChoices(choicesList);

    // AI thinking starts
    aiThink(ansVal, choicesList, currentScoreP, currentScoreAI);
  };

  // Launch new round when transition to playing screen occurs
  useEffect(() => {
    if (gameState === 'playing') {
      newRound(0, 0);
    }
  }, [gameState]);

  // AI simulated response behavior (matches difficulty timing configured in HTML exactly)
  const aiThink = (correctAns: number, roundChoices: number[], currentScoreP: number, currentScoreAI: number) => {
    if (lockRef.current) return;
    if (aiTimeoutRef.current) clearTimeout(aiTimeoutRef.current);

    const m = config[currentMode];
    const time = rand(m.minT, m.maxT);

    aiTimeoutRef.current = setTimeout(() => {
      if (lockRef.current) return;

      const isErr = Math.random() < m.err;
      let aiSelectedValue: number;

      if (isErr) {
        const wrongOpts = roundChoices.filter(c => c !== correctAns);
        aiSelectedValue = wrongOpts[Math.floor(Math.random() * wrongOpts.length)] || correctAns;
      } else {
        aiSelectedValue = correctAns;
      }

      const aiIdx = roundChoices.indexOf(aiSelectedValue);
      handleMove(2, aiSelectedValue, aiIdx, currentScoreP, currentScoreAI);
    }, time);
  };

  // Handle choice execution (unified logic for player & AI matching original class transitions)
  const handleMove = (
    p: number, 
    value: number, 
    index: number, 
    currentScoreP: number, 
    currentScoreAI: number, 
    e?: React.MouseEvent
  ) => {
    if (lockRef.current) return;

    // PHYSICAL HUMANOID VERIFICATION (ANTI-BOT CHEATS)
    if (p === 1 && e) {
      // 1. isTrusted click validation
      if (!e.isTrusted) {
        console.warn("[Anti-Cheat] Simulated automation click blocked.");
        return;
      }
      // 2. Minimum human neural speed limit (clicks under 180ms are physically impossible)
      const elapsed = Date.now() - roundStartTimeRef.current;
      if (elapsed < 180) {
        console.warn("[Anti-Cheat] Speed click anomaly blocked.");
        return;
      }
      // 3. Absolute center click verification (bots click the absolute coordinate center with 0 variance)
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const relativeX = e.clientX - rect.left;
      const relativeY = e.clientY - rect.top;
      if (Math.abs(relativeX - rect.width / 2) < 0.01 && Math.abs(relativeY - rect.height / 2) < 0.01) {
        console.warn("[Anti-Cheat] Mathematical absolute center-click blocked.");
        return;
      }
    }

    lockRef.current = true;
    if (aiTimeoutRef.current) clearTimeout(aiTimeoutRef.current);

    const isCorrect = hashValue(value, saltRef.current) === hashedAnsRef.current;

    if (p === 1) {
      setPlayerClickedIndex(index);
    } else {
      setAiClickedIndex(index);
    }

    let nextScoreP = currentScoreP;
    let nextScoreAI = currentScoreAI;

    if (isCorrect) {
      if (p === 1) {
        nextScoreP = currentScoreP + 1;
        updateScoreP(nextScoreP);
        triggerHapticNotification('success');
      } else {
        nextScoreAI = currentScoreAI + 1;
        updateScoreAI(nextScoreAI);
      }
    } else {
      if (p === 1) {
        nextScoreP = Math.max(0, currentScoreP - 1);
        updateScoreP(nextScoreP);
        triggerHapticNotification('error');
      } else {
        nextScoreAI = Math.max(0, currentScoreAI - 1);
        updateScoreAI(nextScoreAI);
      }
    }

    // Feedback visual freeze transition matches HTML's 600ms exactly
    setTimeout(() => {
      if (nextScoreP >= WIN_SCORE || nextScoreAI >= WIN_SCORE) {
        setGameState('result');
      } else {
        newRound(nextScoreP, nextScoreAI);
      }
    }, 600);
  };

  // Pause Controls
  const togglePause = (show: boolean) => {
    triggerHaptic('light');
    setIsPaused(show);
    if (show) {
      if (aiTimeoutRef.current) clearTimeout(aiTimeoutRef.current);
    } else {
      if (!lockRef.current) {
        const correctAns = choices.find(c => hashValue(c, saltRef.current) === hashedAnsRef.current) || 0;
        aiThink(correctAns, choices, scoreP, scoreAI);
      }
    }
  };

  // Rematch restarter
  const resetGame = () => {
    updateScoreP(0);
    updateScoreAI(0);
    setGameState('countdown');
    setCountdownNum(3);
  };

  return (
    <div className="math-practice-outer">
      {/* SCOPED GLOBAL CSS FOR MATHEMATICAL ARENA */}
      <style>{`
        :root {
            --bg: #080808;
            --white: #ffffff;
            --lime: #1dd1a1;
            --red: #ff6b6b;
            --secondary: #ff6b6b; 
            --win-glow: rgba(29, 209, 161, 0.35);
            --loss-glow: rgba(255, 107, 107, 0.35);
        }
        
        .math-practice-outer {
            margin: 0; padding: 0; background: #080808;
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
            min-height: 100dvh;
            display: flex; flex-direction: column;
            -webkit-user-select: none; user-select: none;
            color: #ffffff;
            position: relative;
            width: 100%;
        }

        .header-custom { 
            width: 100%; background-color: #080808; 
            padding-top: calc(env(safe-area-inset-top) + 14px);
            padding-bottom: 14px; text-align: center; position: relative; z-index: 1100;
            border-bottom: 1px solid #111;
            transition: opacity 0.3s;
        }
        .header-text { color: var(--white); font-size: 14px; font-weight: 900; letter-spacing: 2px; text-transform: uppercase; }
        .back-btn { position: absolute; left: 15px; bottom: 12px; color: #666; text-decoration: none; font-weight: 800; font-size: 14px; display: flex; align-items: center; gap: 4px; transition: color 0.2s; background: none; border: none; cursor: pointer; }
        .back-btn:active { color: #fff; }

        #game-container, .game-container { 
            display: flex; flex-grow: 1; flex: 1; flex-direction: column; align-items: center; justify-content: center; width: 100%; height: 100%; margin: auto 0; transition: filter 0.3s; 
        }

        .game-area {
            flex: 1; display: flex; flex-direction: column;
            justify-content: center; align-items: center;
            padding: 24px;
            padding-top: calc(env(safe-area-inset-top) + 12px);
            padding-bottom: calc(env(safe-area-inset-bottom) + 12px);
            width: 100%; max-width: 420px;
            margin: auto;
        }

        .score-board { display: flex; gap: 15px; transform: rotate(-1.5deg); }
        .score-box { background: #fff; color: #000; padding: 10px 20px; border-radius: 15px; font-weight: 900; font-size: 18px; box-shadow: 4px 4px 0px rgba(255,255,255,0.1); min-width: 80px; text-align: center; }

        .divider {
            width: 100%;
            height: 1px;
            background: linear-gradient(90deg, transparent, rgba(255,255,255,0.15) 20%, rgba(255,255,255,0.5) 50%, rgba(255,255,255,0.15) 80%, transparent);
            margin: 30px 0;
            position: relative;
            box-shadow: 0 0 8px rgba(255, 255, 255, 0.2);
        }
        .divider::after {
            display: none;
        }

        .top-section { transform: rotate(180deg); display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%; }
        .bottom-section { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%; }

        .board { width: 100%; max-width: 390px; }
        .q-text { color: var(--white); font-size: 55px; font-weight: 900; letter-spacing: -2px; line-height: 1; text-align: center; margin-bottom: 5px; width: 100%; display: flex; justify-content: center; align-items: center; height: 80px; }

        .options { display: flex; flex-direction: row; gap: 10px; width: 100%; }
        .opt {
            flex: 1; height: 75px; background: var(--white); border: none;
            border-radius: 20px; display: flex; justify-content: center;
            align-items: center; font-size: 30px; font-weight: 900;
            transition: all 0.1s; color: #000; cursor: pointer;
        }

        #opts2 { pointer-events: none; } 
        #opts1 { pointer-events: auto; }

        .win-anim { background: var(--lime) !important; color: #fff !important; transform: scale(1.05); z-index: 10; box-shadow: 0 0 15px var(--lime); }
        .lose-anim { background: var(--red) !important; color: #fff !important; transform: scale(0.95); }

        /* منوی انتخاب حالت بازی */
        #selection-menu { 
            flex-grow: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; 
            padding: 16px 24px;
            padding-top: calc(env(safe-area-inset-top) + 16px);
            padding-bottom: calc(env(safe-area-inset-bottom) + 16px);
            transition: opacity 0.3s; width: 100%; 
        }
        .menu-grid { display: flex; flex-direction: column; gap: 15px; width: 100%; max-width: 300px; }
        
        .mode-card {
            background: #1f1f1f; border-radius: 22px; padding: 22px; color: #fff;
            display: flex; justify-content: space-between; align-items: center;
            cursor: pointer; border: 1px solid #222; transition: 0.2s;
            width: 100%;
        }
        .mode-card:active { transform: scale(0.96); background: #1a1a1a; }
        .mode-value { font-size: 20px; font-weight: 950; letter-spacing: 1px; }
        .easy .face { fill: #1dd1a1; } .medium .face { fill: #fbbf24; } .hard .face { fill: #ff6b6b; }

        #count-display {
            position: fixed; inset: 0; background: #080808; 
            display: flex; align-items: center; justify-content: center;
            z-index: 9999; color: #fff; font-size: 130px; font-weight: 900;
        }
        
        .game-container { display: flex; flex-grow: 1; flex-direction: column; align-items: center; justify-content: center; width: 100%; transition: filter 0.3s; }
        
        .overlay-screen {
            display: flex; position: fixed; inset: 0;
            background: rgba(0, 0, 0, 0.85); flex-direction: column; align-items: center; justify-content: center; z-index: 2000; backdrop-filter: blur(8px);
        }
        
        .giant-text { font-size: 45px; font-weight: 950; color: #fff; text-align: center; margin-bottom: 30px; letter-spacing: 2px; }
        .white-btn {
            background: #fff; color: #000; padding: 18px 0; border-radius: 20px;
            font-size: 16px; font-weight: 900; border: none; margin-bottom: 15px; width: 240px; text-align: center; cursor: pointer;
        }
        .white-btn:active { transform: scale(0.97); }
        
        .win-glow { box-shadow: inset 0 0 150px var(--win-glow); }
        .loss-glow { box-shadow: inset 0 0 150px var(--loss-glow); }
        .fade-out { opacity: 0 !important; }
      `}</style>

      {/* 1. SELECTION MODE MENU */}
      {gameState === 'menu' && (
        <div id="selection-menu" className="flex flex-col justify-between items-center min-h-[100dvh] h-[100dvh] w-full pt-[calc(env(safe-area-inset-top)+16px)] pb-[calc(env(safe-area-inset-bottom)+16px)] px-5 relative overflow-hidden select-none">
          <div className="w-full max-w-[345px] flex-1 flex flex-col items-center py-1 relative">
            {/* Top Navigation Bar with Back (Left) & Practice Badge (Right) */}
            <div className="w-full mt-0.5">
              <div className="flex items-center justify-between w-full mt-[14px] mb-2">
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  onClick={() => {
                    triggerHaptic('light');
                    navigate('/games');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider cursor-pointer shadow-sm back-btn-pill transition-all"
                  title="Back to Games"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>BACK</span>
                </motion.button>

                <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-white/15 to-white/5 border border-white/20 text-white text-[9px] font-black uppercase tracking-wider shadow-[0_4px_12px_rgba(255,255,255,0.08)] practice-badge-pill">
                  <Target className="w-3.5 h-3.5 text-white animate-pulse" /> PRACTICE ARENA
                </div>
              </div>
            </div>

            {/* Main Center Section: Heading + Cards grouped together */}
            <div className="w-full flex-1 flex flex-col items-center justify-center my-auto">
              {/* Heading attached directly to boxes */}
              <div className="text-center w-full mb-3.5">
                <h2 className="text-2xl font-black tracking-tight uppercase italic leading-none bg-clip-text text-transparent bg-gradient-to-b from-white to-white/70 choose-stake-heading">
                  CHOOSE DIFFICULTY
                </h2>
                <div className="w-10 h-0.5 bg-gradient-to-r from-white to-transparent mx-auto my-1.5 header-divider-line" />
              </div>

              {/* Difficulty Cards Container */}
              <div className="w-full flex flex-col gap-3.5">
                {[
                  {
                    id: 'easy',
                    name: 'EASY',
                    desc: 'Slow paced. Ideal for calculations build-up.',
                    icon: Sparkles,
                    color: '#1dd1a1',
                    bgGlow: 'from-[#1dd1a1]/10 to-transparent'
                  },
                  {
                    id: 'medium',
                    name: 'PRO',
                    desc: 'Standard competitive speed. Test average pace.',
                    icon: Flame,
                    color: '#fbbf24',
                    bgGlow: 'from-[#fbbf24]/10 to-transparent'
                  },
                  {
                    id: 'hard',
                    name: 'GOD MODE',
                    desc: 'Extreme pacing. Human boundaries will break.',
                    icon: Crown,
                    color: '#ff6db5',
                    bgGlow: 'from-[#ff6db5]/10 to-transparent'
                  }
                ].map((bot, idx) => {
                  const IconComp = bot.icon;
                  return (
                    <motion.button
                      key={bot.id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.1, duration: 0.4 }}
                      whileHover={{ scale: 1.015 }}
                      whileTap={{ scale: 0.985 }}
                      onClick={() => startFlow(bot.id as 'easy' | 'medium' | 'hard')}
                      className="relative overflow-hidden rounded-[24px] p-[1.5px] bg-gradient-to-b from-white/10 to-transparent hover:from-white/20 transition-all duration-300 cursor-pointer w-full text-left practice-difficulty-card"
                    >
                      <div className="bg-[#0e0e11] rounded-[23px] p-4.5 flex flex-col gap-2 relative overflow-hidden border border-white/[0.02]">
                        {/* Subtle Glowing Background */}
                        <div className={`absolute -right-8 -top-8 w-24 h-24 bg-gradient-to-br ${bot.bgGlow} blur-xl rounded-full`} />
                        
                        {/* Card Header row */}
                        <div className="flex items-center justify-between relative z-10">
                          <div className="flex items-center gap-2">
                            <IconComp className="w-4 h-4" style={{ color: bot.color }} />
                            <h3 
                              className="text-[12.5px] font-black uppercase tracking-wider"
                              style={{ color: 'color-mix(in oklab, var(--color-white) 80%, transparent)' }}
                            >
                              {bot.name}
                            </h3>
                          </div>
                        </div>

                        {/* Divider */}
                        <div className="h-[1px] bg-white/[0.03] w-full my-1" />

                        {/* Stats & Description */}
                        <div className="relative z-10 flex flex-col gap-1.5">
                          <p className="text-[10px] text-white/50 leading-normal font-medium">
                            {bot.desc}
                          </p>
                        </div>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. INITIAL COUNTDOWN DISPLAY */}
      {gameState === 'countdown' && (
        <div id="count-display">
          {countdownNum}
        </div>
      )}

      {/* 3. SYMMETRIC GAME BOARD PLAYING FIELD */}
      {(gameState === 'playing' || gameState === 'result') && (
        <div id="game-container" style={{ filter: isPaused ? 'blur(24px)' : (gameState === 'result' ? 'blur(24px)' : 'none'), transition: 'filter 0.5s ease' }}>
          <div className="game-area">
            
            {/* UPPER PANEL: ROTATED AI ARENA (180deg) */}
            <div className="top-section">
              <div className="score-board">
                <div className="score-box">YOU: <span id="p1-scr-top">{scoreP}</span></div>
                <div className="score-box" style={{ background: 'var(--secondary)', color: '#fff' }}>
                  AI: <span id="p2-scr-top">{scoreAI}</span>
                </div>
              </div>
              <div className="q-text" id="q2">
                <SecureSVGQuestion text={question} />
              </div>
              <div className="board">
                <div className="options" id="opts2">
                  {choices.map((choice, idx) => {
                    const isSelected = aiClickedIndex === idx;
                    const isCorrect = hashValue(choice, saltRef.current) === hashedAnsRef.current;
                    const showFeedback = aiClickedIndex !== null;
                    let statusClass = '';
                    if (showFeedback) {
                      if (isCorrect) {
                        statusClass = 'win-anim';
                      } else if (isSelected) {
                        statusClass = 'lose-anim';
                      }
                    }
                    return (
                      <div className={`opt ${statusClass}`} key={`ai-opt-${idx}`}>
                        <SecureChoiceSVG value={choice} />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* SYMMETRIC SEPARATOR WITH INTERACTIVE PAUSE BUTTON */}
            <div className="divider">
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.92 }}
                onClick={() => togglePause(true)}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-[#0e0e12] border border-white/20 hover:border-white/40 px-3.5 py-1 rounded-full text-[9px] font-black uppercase tracking-widest text-white/90 hover:text-white flex items-center justify-center shadow-[0_0_12px_rgba(0,0,0,0.8)] cursor-pointer transition-all z-20 arena-menu-btn"
                title="Menu"
              >
                <span>MENU</span>
              </motion.button>
            </div>

            {/* LOWER PANEL: PLAYER ARENA */}
            <div className="bottom-section">
              <div className="score-board">
                <div className="score-box">YOU: <span id="p1-scr-bot">{scoreP}</span></div>
                <div className="score-box" style={{ background: 'var(--secondary)', color: '#fff' }}>
                  AI: <span id="p2-scr-bot">{scoreAI}</span>
                </div>
              </div>
              <div className="q-text" id="q1">
                <SecureSVGQuestion text={question} />
              </div>
              <div className="board">
                <div className="options" id="opts1">
                  {choices.map((choice, idx) => {
                    const isSelected = playerClickedIndex === idx;
                    const isCorrect = hashValue(choice, saltRef.current) === hashedAnsRef.current;
                    const showFeedback = playerClickedIndex !== null;
                    let statusClass = '';
                    if (showFeedback) {
                      if (isCorrect) {
                        statusClass = 'win-anim';
                      } else if (isSelected) {
                        statusClass = 'lose-anim';
                      }
                    }
                    return (
                      <button
                        className={`opt ${statusClass}`}
                        key={`player-opt-${idx}`}
                        onClick={(e) => handleMove(1, choice, idx, scoreP, scoreAI, e)}
                        disabled={lockRef.current}
                      >
                        <SecureChoiceSVG value={choice} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* 4. OVERLAY MENU: GAME PAUSED */}
      <AnimatePresence>
        {isPaused && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            id="pause-menu" 
            className="overlay-screen flex items-center justify-center p-6 z-[2000]"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 10 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="bg-[#0e0e12]/95 border border-white/10 rounded-3xl p-6 text-center max-w-xs w-full shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-2xl relative overflow-hidden flex flex-col items-center pause-modal-card"
            >
              <h3 className="text-xl font-black tracking-widest uppercase mb-6 text-white pause-modal-title">
                GAME PAUSED
              </h3>

              <div className="flex flex-col gap-3 w-full">
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  className="w-full font-black text-xs uppercase tracking-wider py-3.5 rounded-2xl cursor-pointer bg-white text-black shadow-lg flex items-center justify-center gap-2 pause-btn-resume"
                  onClick={() => togglePause(false)}
                >
                  <span>RESUME MATCH</span>
                </motion.button>

                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  className="w-full font-bold text-xs uppercase tracking-wider py-3.5 rounded-2xl cursor-pointer bg-white/5 hover:bg-white/10 text-white border border-white/10 flex items-center justify-center gap-2 pause-btn-menu"
                  onClick={() => {
                    togglePause(false);
                    setGameState('menu');
                  }}
                >
                  <span>EXIT TO MENU</span>
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 5. OVERLAY MENU: MATCH OVER RESULT */}
      {gameState === 'result' && (
        <div id="result-menu" className={`overlay-screen ${scoreP >= WIN_SCORE ? 'win-glow' : 'loss-glow'} flex items-center justify-center`}>
          <motion.div 
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-center justify-center p-6 text-center max-w-sm w-full mx-auto"
          >
            {/* Reward/Loss amount card (Extremely Luxury Fintech feeling) */}
            <div className="w-full bg-white/[0.02] border border-white/5 rounded-2xl p-5 mb-5 backdrop-blur-md relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-tr from-white/[0.01] to-transparent pointer-events-none" />
              
              {scoreP >= WIN_SCORE ? (
                <div className="flex flex-col items-center">
                  <span className="text-[10px] text-white font-bold uppercase tracking-[0.2em] mb-3">
                    MATCH RESULTS
                  </span>
                  <span className="text-2xl font-black font-sans tracking-tight" style={{ color: 'color-mix(in oklab, var(--color-white) 80%, transparent)' }}>
                    You Won
                  </span>
                  <span className="text-[10px] text-white/40 mt-3 font-medium leading-relaxed max-w-[240px]">
                    Excellent computations! Your mental math efficiency is scaling rapidly.
                  </span>
                </div>
              ) : (
                <div className="flex flex-col items-center">
                  <span className="text-[10px] text-white font-bold uppercase tracking-[0.2em] mb-3">
                    MATCH RESULTS
                  </span>
                  <span className="text-2xl font-black font-sans tracking-tight" style={{ color: 'color-mix(in oklab, var(--color-white) 80%, transparent)' }}>
                    Opponent Won
                  </span>
                  <span className="text-[10px] text-white/40 mt-3 font-medium leading-relaxed max-w-[240px]">
                    A respectable computational session. Consistency unlocks absolute mastery.
                  </span>
                </div>
              )}
            </div>

            {/* Match statistics side-by-side with gorgeous styling */}
            <div className="grid grid-cols-2 gap-3 w-full my-3">
              <div className="bg-white/[0.02] border border-white/5 px-4 py-3 rounded-2xl text-center backdrop-blur-md relative">
                <span className="text-[8px] text-white/30 uppercase font-black tracking-wider block mb-1">SCORE</span>
                <span className="text-sm font-black font-mono" style={{ color: 'color-mix(in oklab, var(--color-white) 80%, transparent)' }}>
                  {scoreP} — {scoreAI}
                </span>
              </div>
              <div className="bg-white/[0.02] border border-white/5 px-4 py-3 rounded-2xl text-center backdrop-blur-md relative">
                <span className="text-[8px] text-white/30 uppercase font-black tracking-wider block mb-1">REWARD</span>
                <span className="text-[11px] font-black font-mono" style={{ color: 'color-mix(in oklab, var(--color-white) 80%, transparent)' }}>
                  PRACTICE
                </span>
              </div>
            </div>

            {/* Action Buttons with high-fidelity polish */}
            <div className="flex flex-col gap-3 w-full mt-6">
              <motion.button 
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="w-full font-black text-xs uppercase tracking-wider py-4 rounded-[16px] cursor-pointer transition-all duration-300" 
                style={{ 
                  margin: 0, 
                  background: 'var(--white)', 
                  color: '#000',
                  boxShadow: '0 8px 20px -6px rgba(255, 255, 255, 0.2)'
                }} 
                onClick={resetGame}
              >
                REMATCH
              </motion.button>
              
              <motion.button 
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="w-full font-bold text-xs uppercase tracking-wider py-4 rounded-[16px] cursor-pointer transition-all duration-300 border border-white/10"
                style={{ 
                  margin: 0, 
                  background: 'rgba(255,255,255,0.02)', 
                  color: '#fff', 
                  backdropFilter: 'blur(10px)'
                }} 
                onClick={() => setGameState('menu')}
              >
                BACK TO HOME
              </motion.button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
