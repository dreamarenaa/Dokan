import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { triggerHaptic, triggerHapticSelection } from '../lib/haptic';
import { useSupabase, getTelegramAuthHeaders } from '../contexts/SupabaseContext';
import { Sparkles, Coins, Zap, ArrowLeft, Wallet, ChevronRight, Info, Trophy, Crown, Cpu, Search, Loader2, Shield, User } from 'lucide-react';

declare global {
  interface Window {
    Telegram?: any;
  }
}

const GAME_DUEL_VALUES: Record<string, { xpChange: number }> = {
  easy: { xpChange: 10 },
  medium: { xpChange: 30 },
  hard: { xpChange: 50 },
  '1.00': { xpChange: 10 },
  '2.50': { xpChange: 15 },
  '5.00': { xpChange: 30 },
  '10.00': { xpChange: 50 },
  '25.00': { xpChange: 80 },
  '50.00': { xpChange: 120 },
  '100.00': { xpChange: 200 },
  '250.00': { xpChange: 400 }
};

// SECURE 64-BIT DOUBLE-MIX HASHING UTILITY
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
// Renders math symbols by shuffling the characters' DOM order, and inserting invisible decoy characters
// to defeat any bot/scripts that attempt to sort elements by x coordinates to solve.
function SecureSVGQuestion({ text }: { text: string }) {
  const chars = text.split('');
  const charWidth = 32;
  const totalWidth = chars.length * charWidth;
  const startX = 200 - totalWidth / 2;

  const realItems = chars.map((char, idx) => ({
    char,
    x: startX + idx * charWidth + charWidth / 2,
    dy: idx % 2 === 0 ? "0.012em" : "-0.012em",
    isDecoy: false
  }));

  // Create random decoy characters to disrupt sorted-DOM scrapers
  const shuffledItems = React.useMemo(() => {
    const symbols = ['+', '-', '*', '/', '=', '?', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
    const decoyCount = 3 + Math.floor(Math.random() * 4); // 3-6 decoy elements
    const decoys = Array.from({ length: decoyCount }, () => {
      const char = symbols[Math.floor(Math.random() * symbols.length)];
      const x = Math.floor(Math.random() * 320) + 40; // Random x coord
      return {
        char,
        x,
        dy: "0.0em",
        isDecoy: true
      };
    });

    return [...realItems, ...decoys].sort(() => Math.random() - 0.5);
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
            style={item.isDecoy ? { fill: 'transparent', opacity: 0, fontSize: '0.1px', pointerEvents: 'none' } : undefined}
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
function SecureChoiceSVG({ value }: { value: number }) {
  const text = value.toString();
  const chars = text.split('');
  const charWidth = 18;
  const totalWidth = chars.length * charWidth;
  const startX = 50 - totalWidth / 2;

  const realItems = chars.map((char, idx) => ({
    char,
    x: startX + idx * charWidth + charWidth / 2,
    isDecoy: false
  }));

  const shuffled = React.useMemo(() => {
    const decoyCount = 2 + Math.floor(Math.random() * 3); // 2-4 decoys
    const decoys = Array.from({ length: decoyCount }, () => {
      const char = Math.floor(Math.random() * 10).toString();
      const x = Math.floor(Math.random() * 80) + 10;
      return {
        char,
        x,
        isDecoy: true
      };
    });

    return [...realItems, ...decoys].sort(() => Math.random() - 0.5);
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
            style={item.isDecoy ? { fill: 'transparent', opacity: 0, fontSize: '0.1px', pointerEvents: 'none' } : undefined}
          >
            {item.char}
          </text>
        ))}
      </g>
    </svg>
  );
}

interface LogLine {
  time: string;
  type: 'info' | 'fail' | 'success';
  text: string;
}

export default function MathPremium() {
  const navigate = useNavigate();
  const { address, profile, refreshProfile } = useSupabase();

  const [gameState, setGameState] = useState<'menu' | 'matchmaking' | 'countdown' | 'playing' | 'result'>('menu');
  const [systemConfig, setSystemConfig] = useState<{ matchCommissionPercent: number; actualNetworkFee: number }>({
    matchCommissionPercent: 10.0,
    actualNetworkFee: 0.005
  });
  const [selectedMode, setSelectedMode] = useState<string>('2.50');
  const [lobbyActiveCounts, setLobbyActiveCounts] = useState<Record<string, number>>({});

  // Fetch online active presence per entry level
  useEffect(() => {
    let active = true;
    const fetchLobbies = async () => {
      try {
        const res = await fetch('/api/online-count');
        if (res.ok) {
          const data = await res.json();
          if (data.ok && data.lobbies && active) {
            setLobbyActiveCounts(data.lobbies);
          }
        }
      } catch (e) {}
    };
    fetchLobbies();
    const interval = setInterval(fetchLobbies, 8000);
    return () => { active = false; clearInterval(interval); };
  }, []);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPvP, setIsPvP] = useState<boolean>(false);
  const pvpSocketRef = useRef<WebSocket | null>(null);
  const isUserCancelledRef = useRef<boolean>(false);

  // Matchmaking states
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [matchedOpponent, setMatchedOpponent] = useState<{ name: string; avatar: string; level: number; address?: string; tier?: string } | null>(null);
  const [mmStatusTitle, setMmStatusTitle] = useState<string>('Searching Player...');
  const [isOpponentFound, setIsOpponentFound] = useState<boolean>(false);

  const [isPaused, setIsPaused] = useState<boolean>(false);
  const togglePause = (show: boolean) => {
    setIsPaused(show);
  };

  // Game states
  const [countdownNum, setCountdownNum] = useState<number>(3);
  const [sessionId, setSessionId] = useState<string>('');
  const [question, setQuestion] = useState<string>('');
  const [choices, setChoices] = useState<number[]>([]);
  const [scoreP, setScoreP] = useState<number>(0);
  const [scoreAI, setScoreAI] = useState<number>(0);
  const [winner, setWinner] = useState<'player' | 'ai' | null>(null);

  // Correct answer feedback
  const [correctAnswer, setCorrectAnswer] = useState<number | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isAnswering, setIsAnswering] = useState<boolean>(false);

  // Timing states
  const [aiThinkTime, setAiThinkTime] = useState<number>(2000);
  const [timeLeft, setTimeLeft] = useState<number>(100);
  const [isOpponentDisconnected, setIsOpponentDisconnected] = useState<boolean>(false);
  const [disconnectCountdown, setDisconnectCountdown] = useState<number>(60);
  const [disconnectStatusText, setDisconnectStatusText] = useState<string | null>(null);
  const [isReconnectingSelf, setIsReconnectingSelf] = useState<boolean>(false);
  const roundStartTimeRef = useRef<number>(0);
  const timerIntervalRef = useRef<any>(null);
  const logBoxRef = useRef<HTMLDivElement>(null);
  const initialTimeDeltaRef = useRef<number>(Date.now() - performance.now());

  // User Profile calculations
  const points = profile?.points || 0;
  const userLevel = Math.floor(points / 100) + 1;

  const getProfileName = (addr: string, dispName?: string) => {
    if (!addr) return 'Anonymous';
    if (dispName && !dispName.includes('...') && dispName.length < 25) {
      return dispName;
    }
    // Take first 6 characters of wallet address as requested
    return addr.substring(0, 6);
  };

  const formattedAddr = getProfileName(address || '', profile?.displayName);

  // References to keep state values up to date without stale closures in native Telegram handlers
  const gameStateRef = useRef(gameState);
  useEffect(() => { gameStateRef.current = gameState; }, [gameState]);

  const isPvPRef = useRef(isPvP);
  useEffect(() => { isPvPRef.current = isPvP; }, [isPvP]);

  const sessionIdRef = useRef(sessionId);
  useEffect(() => { sessionIdRef.current = sessionId; }, [sessionId]);

  const aiThinkTimeRef = useRef(aiThinkTime);
  useEffect(() => { aiThinkTimeRef.current = aiThinkTime; }, [aiThinkTime]);

  const questionRef = useRef(question);
  useEffect(() => { questionRef.current = question; }, [question]);

  const isAnsweringRef = useRef(isAnswering);
  useEffect(() => { isAnsweringRef.current = isAnswering; }, [isAnswering]);

  // Sync Telegram WebApp Back Button
  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (tg?.BackButton) {
      tg.BackButton.show();
      const handleBack = () => {
        triggerHaptic('light');
        navigate('/games');
      };
      tg.BackButton.onClick(handleBack);
      return () => {
        tg.BackButton.offClick(handleBack);
        tg.BackButton.hide();
      };
    }
  }, [navigate]);

  // Reset disconnection states when leaving active game play
  useEffect(() => {
    if (gameState === 'menu' || gameState === 'matchmaking' || gameState === 'result') {
      setIsOpponentDisconnected(false);
      setDisconnectCountdown(60);
      setDisconnectStatusText(null);
      setIsReconnectingSelf(false);
    }
  }, [gameState]);

  // Countdown timer for opponent disconnection
  useEffect(() => {
    if (!isOpponentDisconnected) return;

    const interval = setInterval(() => {
      setDisconnectCountdown(prev => {
        if (prev <= 1) {
          clearInterval(interval);
          // If 60 seconds elapse without opponent reconnecting, declare victory for player
          setTimeout(() => {
            setIsOpponentDisconnected(false);
            setWinner('player');
            setGameState('result');
            refreshProfile();
          }, 300);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isOpponentDisconnected]);

  // Clean up PvP WebSocket on unmount
  useEffect(() => {
    return () => {
      if (pvpSocketRef.current) {
        if (pvpSocketRef.current.readyState === WebSocket.OPEN && (gameStateRef.current === 'playing' || gameStateRef.current === 'countdown')) {
          try {
            pvpSocketRef.current.send(JSON.stringify({
              type: 'leave_match',
              matchId: sessionIdRef.current
            }));
          } catch (e) {}
        }
        pvpSocketRef.current.close();
      }
    };
  }, []);

  // Fetch dynamic system config
  useEffect(() => {
    let active = true;
    const fetchConfig = async () => {
      try {
        const response = await fetch('/api/config', {
          headers: getTelegramAuthHeaders()
        });
        if (response.ok) {
          const data = await response.json();
          if (data.ok && data.systemConfig && active) {
            setSystemConfig(data.systemConfig);
            if (Array.isArray(data.systemConfig.stakeOptions) && data.systemConfig.stakeOptions.length > 0) {
              const stakes = data.systemConfig.stakeOptions;
              setSelectedMode(prev => stakes.includes(prev) ? prev : stakes[0]);
            }
          }
        }
      } catch (e) {
        // Handle network errors gracefully
        if (active) {
          console.warn("Could not fetch system config, using default settings.");
        }
      }
    };
    fetchConfig();
    return () => { active = false; };
  }, [address]);

  // Telegram BackButton
  useEffect(() => {
    if (window.Telegram && window.Telegram.WebApp) {
      const tg = window.Telegram.WebApp;
      tg.ready();
      tg.BackButton.show();
      const handleBackClick = () => {
        triggerHaptic('light');
        if (gameStateRef.current !== 'menu') {
          // Reset game state back to menu and close socket
          isUserCancelledRef.current = true;
          if (pvpSocketRef.current) {
            if (pvpSocketRef.current.readyState === WebSocket.OPEN && (gameStateRef.current === 'playing' || gameStateRef.current === 'countdown')) {
              try {
                pvpSocketRef.current.send(JSON.stringify({
                  type: 'leave_match',
                  matchId: sessionIdRef.current
                }));
              } catch (e) {}
            }
            pvpSocketRef.current.close();
            pvpSocketRef.current = null;
          }
          setGameState('menu');
          // Clear any active interval
          if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
        } else {
          navigate('/math-lobby');
        }
      };
      tg.BackButton.onClick(handleBackClick);
      return () => {
        tg.BackButton.offClick(handleBackClick);
        tg.BackButton.hide();
      };
    }
  }, [navigate]);

  // Desktop keyboard escape listener to go back or menu
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        triggerHaptic('light');
        if (gameStateRef.current !== 'menu') {
          isUserCancelledRef.current = true;
          if (pvpSocketRef.current) {
            if (pvpSocketRef.current.readyState === WebSocket.OPEN && (gameStateRef.current === 'playing' || gameStateRef.current === 'countdown')) {
              try {
                pvpSocketRef.current.send(JSON.stringify({
                  type: 'leave_match',
                  matchId: sessionIdRef.current
                }));
              } catch (e) {}
            }
            pvpSocketRef.current.close();
            pvpSocketRef.current = null;
          }
          setGameState('menu');
          if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
        } else {
          navigate('/math-lobby');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  // Scroll terminal logs to bottom
  useEffect(() => {
    if (logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [logs]);

  // Clean timers
  useEffect(() => {
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, []);

  const addLog = (text: string, type: 'info' | 'fail' | 'success' = 'info') => {
    const timeStr = new Date().toTimeString().split(' ')[0];
    setLogs(prev => [...prev, { time: timeStr, type, text }]);
  };

  const handleStartDuel = async (mode: string, isAiOnly: boolean = false) => {
    triggerHaptic('heavy');
    setSelectedMode(mode);
    isUserCancelledRef.current = false;

    const userBalance = profile?.balance || 0;
    const entryFee = parseFloat(modeData[mode]?.entry || mode);

    if (userBalance < entryFee) {
      triggerHaptic('heavy');
      setErrorMessage(
        `Insufficient balance!\nThis match requires ${entryFee.toFixed(2)} GRAM.\nYour balance: ${userBalance.toFixed(2)} GRAM.`
      );
      return;
    }

    setErrorMessage(null);
    setLogs([]);
    setMatchedOpponent(null);
    setIsOpponentFound(false);
    setIsAnswering(false);
    setMmStatusTitle(isAiOnly ? 'Connecting to AI Sandbox...' : 'Connecting to Server...');

    if (isAiOnly) {
      try {
        const userAddr = address || 'Anonymous';
        const res = await fetch('/api/game/start', {
          method: 'POST',
          headers: getTelegramAuthHeaders(),
          body: JSON.stringify({ address: userAddr, mode, isDuel: true })
        });

        const data = await res.json();
        if (data.ok) {
          setSessionId(data.sessionId);
          setQuestion(data.question);
          setChoices(data.choices);
          setAiThinkTime(data.aiThinkTime);
          setScoreP(0);
          setScoreAI(0);
          setWinner(null);
          setCorrectAnswer(null);
          setSelectedOption(null);
          setIsPvP(false);
          setGameState('matchmaking');
          
          addLog("Initializing AI secure sandbox...", "info");
          setTimeout(() => {
            addLog("AI challenge accepted! Connecting to neural network...", "success");
            triggerHaptic('rigid');
            setMatchedOpponent({
              name: "@AI_Challenger",
              avatar: "🤖",
              level: Math.max(1, userLevel + 1),
              address: "UQAIBT"
            });
            setMmStatusTitle('match confirmed!');
            setIsOpponentFound(true);
            setTimeout(() => {
              setGameState('countdown');
              setCountdownNum(3);
            }, 1200);
          }, 800);
        } else {
          triggerHaptic('heavy');
          setErrorMessage(data.error || "Failed to start premium match.");
        }
      } catch (err) {
        console.error(err);
        setErrorMessage("Network error. Please make sure you have an active connection.");
      }
    } else {
      setIsPvP(true);
      setGameState('matchmaking');
      setMmStatusTitle('Connecting...');
      addLog("Initializing secure tunnel...", "info");

      const connectPvPSocket = (reconnectCount: number = 0, isReconnect: boolean = false) => {
        if (isUserCancelledRef.current) return;

        if (reconnectCount > 0) {
          setIsReconnectingSelf(true);
          addLog(`Reconnecting to game server (Attempt ${reconnectCount}/5)...`, "info");
        } else {
          setIsReconnectingSelf(false);
        }

        if (pvpSocketRef.current) {
          try { pvpSocketRef.current.close(); } catch (e) {}
        }

        const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${wsProtocol}//${window.location.host}`;
        const ws = new WebSocket(wsUrl);
        pvpSocketRef.current = ws;

        ws.onopen = () => {
          setIsReconnectingSelf(false);
          addLog("Secure tunnel established.", "info");
          if (reconnectCount > 0) {
            addLog("Tunnel re-established! Resuming session...", "success");
          } else {
            addLog(`Joining ${mode} GRAM matchmaking pool...`, "info");
          }

          ws.send(JSON.stringify({
            type: 'join_matchmaking',
            address: address || 'Anonymous',
            mode: mode,
            name: profile?.displayName || (address ? `${address.slice(0, 4)}...${address.slice(-4)}` : 'Anonymous'),
            level: userLevel,
            avatar: '😎',
            isReconnect: isReconnect
          }));
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);

            if (data.type === 'ping') {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'pong' }));
              }
              return;
            }

            if (data.type === 'status') {
              if (data.status === 'searching') {
                setMmStatusTitle('Searching Opponent...');
                addLog(`Awaiting active opponent in ${mode} GRAM queue...`, "info");
              }
            } 
            
            else if (data.type === 'match_found') {
              addLog(`MATCH FOUND! Paired with ${data.opponent.name}.`, "success");
              triggerHaptic('rigid');

              setMatchedOpponent({
                name: data.opponent.name,
                avatar: data.opponent.avatar || '😎',
                level: data.opponent.level || 1,
                address: data.opponent.address,
                tier: data.opponent.tier || 'BRONZE I'
              });
              setSessionId(data.matchId);
              setQuestion(data.question);
              setChoices(data.choices);
              setScoreP(0);
              setScoreAI(0);
              setWinner(null);
              setCorrectAnswer(null);
              setSelectedOption(null);
              setIsAnswering(false);

              setMmStatusTitle('match confirmed!');
              setIsOpponentFound(true);

              setTimeout(() => {
                setGameState('countdown');
                setCountdownNum(3);
              }, 1500);
            } 
            
            else if (data.type === 'match_reconnected') {
              addLog("RECONNECTED SUCCESSFULLY! Session restored.", "success");
              triggerHaptic('rigid');
              setIsOpponentDisconnected(false);
              setIsReconnectingSelf(false);

              setMatchedOpponent({
                name: data.opponent.name,
                avatar: data.opponent.avatar || '😎',
                level: data.opponent.level || 1,
                address: data.opponent.address,
                tier: data.opponent.tier || 'BRONZE I'
              });
              setSessionId(data.matchId);
              setQuestion(data.question);
              setChoices(data.choices);
              setScoreP(data.scoreSelf);
              setScoreAI(data.scoreOpponent);
              setWinner(null);
              setCorrectAnswer(null);
              setSelectedOption(null);

              setGameState('playing');
              setIsOpponentFound(true);
              startRoundTimer();
            }

            else if (data.type === 'match_start') {
              setGameState('playing');
              startRoundTimer();
            }

            else if (data.type === 'opponent_disconnected') {
              addLog(data.message, "fail");
              triggerHaptic('heavy');
            }

            else if (data.type === 'score_update') {
              setScoreP(data.scoreSelf);
              setScoreAI(data.scoreOpponent);
            }

            else if (data.type === 'next_question') {
              setCorrectAnswer(data.correctAnswer);

              setTimeout(() => {
                setIsAnswering(false);
                setSelectedOption(null);
                setCorrectAnswer(null);

                setQuestion(data.question);
                setChoices(data.choices);
                startRoundTimer();
              }, 250);
            }

            else if (data.type === 'game_over') {
              triggerHaptic('heavy');
              setIsOpponentDisconnected(false);
              setWinner(data.winner === 'self' ? 'player' : 'ai');
              setIsPaused(false);
              setGameState('result');
              setIsAnswering(false);
              setSelectedOption(null);
              setCorrectAnswer(null);
              refreshProfile();

              isUserCancelledRef.current = true;
              if (pvpSocketRef.current) {
                pvpSocketRef.current.close();
                pvpSocketRef.current = null;
              }
            }

            else if (data.type === 'error') {
              triggerHaptic('heavy');
              setErrorMessage(data.error);
              setIsPaused(false);
              setGameState('menu');
              isUserCancelledRef.current = true;
              if (pvpSocketRef.current) {
                pvpSocketRef.current.close();
                pvpSocketRef.current = null;
              }
            }
          } catch (err) {
            console.error("Error parsing WS message:", err);
          }
        };

        ws.onclose = () => {
          if (isUserCancelledRef.current) {
            console.log("WebSocket connection closed intentionally by user.");
            return;
          }

          // If we are actively in countdown or playing, try to reconnect!
          if (gameStateRef.current === 'playing' || gameStateRef.current === 'countdown') {
            setIsReconnectingSelf(true);
            if (reconnectCount < 5) {
              addLog("Connection lost. Retrying in 1.5 seconds...", "fail");
              setTimeout(() => {
                connectPvPSocket(reconnectCount + 1, true);
              }, 1500);
            } else {
              setIsReconnectingSelf(false);
              addLog("Reconnection failed. Match forfeited.", "fail");
              setErrorMessage("Connection lost! Unable to reconnect to the game server. Please make sure you have a stable network connection.");
              setGameState('menu');
            }
          } else {
            addLog("Disconnected from server.", "fail");
          }
        };

        ws.onerror = (err) => {
          console.error("WS error event triggered:", err);
        };
      };

      connectPvPSocket();
    }
  };

  // Run Countdown
  useEffect(() => {
    if (gameState !== 'countdown') return;

    const timer = setInterval(() => {
      setCountdownNum(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          setGameState('playing');
          startRoundTimer();
          return 0;
        }
        triggerHaptic('light');
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [gameState]);

  const startRoundTimer = () => {
    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    
    roundStartTimeRef.current = Date.now();
    setTimeLeft(100);
    
    if (isPvPRef.current) {
      return; // Do not start AI simulation timer for PvP matches!
    }
    
    const tickRate = 50;
    let elapsed = 0;

    timerIntervalRef.current = setInterval(() => {
      elapsed += tickRate;
      const percentage = Math.max(0, 100 - (elapsed / aiThinkTimeRef.current) * 100);
      setTimeLeft(percentage);

      if (elapsed >= aiThinkTimeRef.current) {
        clearInterval(timerIntervalRef.current);
        // AI submission
        handleSelectOption(null);
      }
    }, tickRate);
  };

  const solveQuestion = (qText: string): number => {
    try {
      const cleanQ = qText.replace(" = ?", "").trim();
      const parts = cleanQ.split(/\s+/);
      if (parts.length === 3) {
        const a = parseInt(parts[0], 10);
        const op = parts[1];
        const b = parseInt(parts[2], 10);
        if (op === '+') return a + b;
        if (op === '-') return a - b;
        if (op === '×' || op === '*') return a * b;
        if (op === '÷' || op === '/') return Math.round(a / b);
      }
    } catch (err) {
      console.error("Error evaluating question client-side:", err);
    }
    return NaN;
  };

  const handleSelectOption = async (option: number | null, e?: React.MouseEvent) => {
    if (isAnsweringRef.current) return;

    // PHYSICAL HUMANOID VERIFICATION (ANTI-BOT CHEATS)
    if (option !== null && e) {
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

    setIsAnswering(true);
    
    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    
    setSelectedOption(option);
    triggerHaptic(option ? 'medium' : 'heavy');

    // INSTANT OPTIMISTIC UI LATENCY COMPENSATION
    const localCorrectAnswer = solveQuestion(questionRef.current);
    if (!isNaN(localCorrectAnswer) && option !== null) {
      setCorrectAnswer(localCorrectAnswer);
      const isCorrect = option === localCorrectAnswer;
      // Optimistically update score to make UI feel incredibly responsive
      if (isCorrect) {
        setScoreP(prev => prev + 1);
      } else {
        setScoreP(prev => Math.max(0, prev - 1));
      }
    }

    if (isPvPRef.current) {
      if (pvpSocketRef.current && pvpSocketRef.current.readyState === WebSocket.OPEN) {
        pvpSocketRef.current.send(JSON.stringify({
          type: 'submit_answer',
          matchId: sessionIdRef.current,
          answer: option
        }));
      }
      return;
    }

    const elapsedMs = Date.now() - roundStartTimeRef.current;

    try {
      const res = await fetch('/api/game/submit', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({
          sessionId: sessionIdRef.current,
          answer: option,
          elapsedMs
        })
      });

      const data = await res.json();
      if (data.ok) {
        setCorrectAnswer(data.correctAnswer);
        setScoreP(data.scoreP);
        setScoreAI(data.scoreAI);

        setTimeout(() => {
          setIsAnswering(false);
          setSelectedOption(null);
          setCorrectAnswer(null);

          if (data.gameOver) {
            triggerHaptic('heavy');
            setWinner(data.winner);
            setGameState('result');
            refreshProfile(); // Securely updates balance in client state
          } else {
            setQuestion(data.nextRound.question);
            setChoices(data.nextRound.choices);
            setAiThinkTime(data.nextRound.aiThinkTime);
            startRoundTimer();
          }
        }, 180);
      } else {
        setErrorMessage(data.error || "Failed to submit move");
        setGameState('menu');
        setIsAnswering(false);
      }
    } catch (e) {
      console.error(e);
      setErrorMessage("Validation error.");
      setGameState('menu');
      setIsAnswering(false);
    }
  };

  const commRatio = 2 * (1 - systemConfig.matchCommissionPercent / 100);
  const getDynamicPrize = (entryVal: number) => (entryVal * commRatio).toFixed(2);

  const stakeOptions = (systemConfig as any).stakeOptions || ['1.00', '2.50', '5.00', '10.00', '25.00', '50.00'];

  const modeData: Record<string, { entry: string; prize: string }> = {
    easy: { entry: '1.00', prize: getDynamicPrize(1.0) },
    medium: { entry: '5.00', prize: getDynamicPrize(5.0) },
    hard: { entry: '10.00', prize: getDynamicPrize(10.0) }
  };

  stakeOptions.forEach((stake: string) => {
    const val = parseFloat(stake);
    if (!isNaN(val)) {
      modeData[stake] = {
        entry: val.toFixed(2),
        prize: getDynamicPrize(val)
      };
    }
  });

  return (
    <div className={`w-full h-[100dvh] flex flex-col justify-center items-center relative text-white font-sans select-none bg-[#080808] overflow-hidden ${
      gameState === 'playing' || gameState === 'countdown' ? 'p-0' : 'px-6 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-[calc(env(safe-area-inset-top)+16px)]'
    }`}>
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

        #game-container { display: flex; flex-grow: 1; flex-direction: column; align-items: center; justify-content: center; width: 100%; transition: filter 0.3s; }

        @keyframes rotateGrad {
            0% { transform: translate(-50%, -50%) rotate(0deg); }
            100% { transform: translate(-50%, -50%) rotate(360deg); }
        }
        .rotating-border-beam {
            position: absolute;
            top: 50%;
            left: 50%;
            width: 170%;
            height: 170%;
            transform: translate(-50%, -50%) rotate(0deg);
            background: conic-gradient(from 0deg, transparent 40%, #ffffff 50%, transparent 60%);
            animation: rotateGrad 4s linear infinite;
            pointer-events: none;
            mix-blend-mode: screen;
        }

        #count-display {
            position: fixed;
            inset: 0;
            background: #080808;
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 9999;
            color: #ffffff;
            font-size: 130px;
            font-weight: 900;
        }

        .overlay-screen {
            display: flex;
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.85);
            flex-direction: column;
            align-items: center;
            justify-content: center;
            z-index: 2000;
            backdrop-filter: blur(8px);
        }

        .win-glow {
            box-shadow: inset 0 0 150px var(--win-glow);
        }

        .loss-glow {
            box-shadow: inset 0 0 150px var(--loss-glow);
        }

        .giant-text { font-size: 45px; font-weight: 950; color: #fff; text-align: center; margin-bottom: 30px; letter-spacing: 2px; }
        .white-btn {
            background: #fff; color: #000; padding: 18px 0; border-radius: 20px;
            font-size: 16px; font-weight: 900; border: none; margin-bottom: 15px; width: 240px; text-align: center; cursor: pointer;
        }
        .white-btn:active { transform: scale(0.97); }
      `}</style>
      
      <AnimatePresence mode="wait">
        
        {/* MENU STATE */}
        {(gameState === 'menu' || gameState === 'matchmaking') && (
          <motion.div 
            key="menu"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="w-full max-w-sm flex flex-col items-center justify-center gap-3 relative z-10"
          >
            {/* Title Block with Back Button */}
            <div className="w-full mt-0.5">
              <div className="flex items-center justify-between w-full mb-2">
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

                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#ccff66]/15 to-[#ccff66]/5 border border-[#ccff66]/30 text-[#ccff66] text-[9px] font-black uppercase tracking-wider shadow-[0_4px_12px_rgba(204,255,102,0.1)]">
                  <Crown className="w-3.5 h-3.5 text-[#ccff66] animate-pulse" /> PREMIUM ARENA
                </div>
              </div>

              <div className="text-center w-full">
                <h2 className="text-2xl font-black tracking-tight uppercase italic leading-none bg-clip-text text-transparent bg-gradient-to-b from-white to-white/70 choose-stake-heading">
                  CHOOSE YOUR STAKE
                </h2>
                <div className="w-10 h-0.5 bg-gradient-to-r from-white to-transparent mx-auto my-1.5 header-divider-line" />
              </div>
            </div>

            {/* Advanced Glassmorphic Calculator Display Box */}
            <div className="w-full bg-gradient-to-br from-[#121215]/95 to-[#08080a]/95 rounded-[24px] p-4.5 text-left border-2 border-[#ccff66]/20 flex flex-col relative overflow-hidden">
              
              {/* Wallet and Status Indicator Row */}
              <div className="flex items-center justify-center gap-2 border-b border-white/5 pb-2.5 mb-2.5">
                {/* Wallet Balance Info */}
                <div className="flex items-center gap-1.5 bg-white/[0.04] px-2.5 py-1 rounded-xl border border-white/5 wallet-balance-text">
                  <Wallet className="w-3.5 h-3.5 text-white" />
                  <span className="text-[10px] font-black text-white/90 font-mono">
                    {profile?.balance === undefined ? "—" : profile.balance.toFixed(2)} <span className="text-white">GRAM</span>
                  </span>
                </div>
              </div>

              {/* Stake & Profit details */}
              <div className="flex items-center justify-between mb-2.5">
                <div>
                  <span className="text-[9px] text-white/45 uppercase font-bold tracking-wider font-mono block">STAKE AMOUNT</span>
                  <span className="text-base font-black text-white font-mono mt-0.5 block">{parseFloat(selectedMode).toFixed(2)} GRAM</span>
                </div>
                <div className="text-right">
                  <span className="text-[9px] text-white/45 uppercase font-bold tracking-wider font-mono block">MULTIPLIER</span>
                  <span className="text-base font-black text-[#00ca71] font-mono mt-0.5 block multiplier-value-text">
                    {commRatio.toFixed(2)}X
                  </span>
                </div>
              </div>

              {/* Dynamic Math Breakdown */}
              <div className="flex flex-col gap-1.5 font-mono text-[11px]">
                <div className="flex justify-between items-center text-white/50">
                  <span>Match Entry Stake:</span>
                  <span>{parseFloat(selectedMode).toFixed(2)} GRAM</span>
                </div>
                <div className="flex justify-between items-center text-white/35">
                  <span>Standard service fee ({systemConfig.matchCommissionPercent}%):</span>
                  <span>-{(parseFloat(selectedMode) * 2 * (systemConfig.matchCommissionPercent / 100)).toFixed(2)} GRAM</span>
                </div>
                <div className="flex justify-between items-center text-white/35">
                  <span>Active player:</span>
                  <span className="font-bold text-white">{lobbyActiveCounts[(parseFloat(selectedMode) || 1).toFixed(2)] ?? 0} Active</span>
                </div>
                
                <div className="h-px bg-white/5 my-1" />
                
                <div className="flex justify-between items-end">
                  <span className="text-[10px] text-white/70 font-sans font-bold uppercase tracking-wider">ESTIMATED NET WIN:</span>
                  <span className="text-xl font-black text-[#00ca71] tracking-tight net-win-value-text">
                    {(parseFloat(selectedMode) * commRatio).toFixed(2)} <span className="text-[9px] font-medium font-sans text-white/60">GRAM</span>
                  </span>
                </div>
              </div>

              {/* Absolute glassmorphic error overlay to completely prevent height shaking */}
              <AnimatePresence>
                {errorMessage && (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="error-overlay-box absolute inset-0 bg-[#0c0c0e]/95 flex flex-col items-center justify-center p-4 text-center z-30 rounded-[22px] border border-white/10 backdrop-blur-sm"
                  >
                    <div className="error-overlay-text text-[11px] font-bold leading-relaxed px-2 mb-3.5 flex flex-col gap-1 text-center text-white">
                      {errorMessage.split(/(?:\r?\n|(?<=[!.])\s+)/).map((line, idx) => {
                        const trimmed = line.trim();
                        if (!trimmed) return null;
                        return <span key={idx} className="block">{trimmed}</span>;
                      })}
                    </div>
                    <motion.button
                      whileTap={{ scale: 0.95 }}
                      onClick={() => {
                        triggerHaptic('light');
                        setErrorMessage(null);
                      }}
                      className="error-overlay-button px-4 py-1.5 bg-white/10 hover:bg-white/15 border border-white/20 text-white rounded-xl text-[9.5px] font-black uppercase tracking-wider transition-all cursor-pointer"
                    >
                      Dismiss
                    </motion.button>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Integrated Primary Action Button inside the box */}
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={() => handleStartDuel(selectedMode, false)}
                className="w-full h-[50px] bg-[#ccff66] text-black rounded-2xl text-xs font-black uppercase flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(204,255,102,0.25)] tracking-widest mt-3.5 cursor-pointer hover:brightness-105 active:scale-95 transition-all"
              >
                <Zap className="w-4 h-4 fill-black text-black" />
                <span>FIND ONLINE MATCH</span>
              </motion.button>
            </div>

            {/* Stake Grid Selector */}
            <div className="grid grid-cols-3 gap-2.5 w-full">
              {stakeOptions.map((stake) => {
                const isActive = selectedMode === stake;
                return (
                  <motion.div 
                    key={stake}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedMode(stake);
                    }}
                    style={{ transform: isActive ? 'scale(1.04)' : 'scale(1)' }}
                    className={`rounded-xl py-2.5 text-center shadow-md cursor-pointer transition-all duration-200 border flex flex-col items-center justify-center ${
                      isActive 
                        ? 'bg-[#ccff66] text-black border-transparent font-black z-10 shadow-[0_4px_12px_rgba(204,255,102,0.2)]' 
                        : 'bg-gradient-to-b from-[#131317] to-[#0e0e11] text-white/80 border-white/5 hover:border-[#ccff66]/15'
                    }`}
                  >
                    <b className="text-base font-black tracking-tight font-mono">{parseFloat(stake)}</b>
                    <span className={`text-[7.5px] font-bold tracking-widest uppercase mt-0.5 ${isActive ? 'text-black/60' : 'text-white/40'}`}>GRAM</span>
                  </motion.div>
                );
              })}
            </div>

            {/* Exclusive High Roller Row */}
            <div className="w-full flex flex-col gap-2 mt-1 high-roller-container">
              <div className="relative flex items-center justify-center w-full my-1.5">
                <div className="grow h-0.5 rounded-full high-roller-line-left" />
                <div className="flex items-center justify-center gap-1.5 px-3 shrink-0">
                  <Crown className="w-3.5 h-3.5 high-roller-header-icon" />
                  <span className="text-[9px] font-black uppercase tracking-widest font-mono high-roller-title">HIGH ROLLER STAKES</span>
                </div>
                <div className="grow h-0.5 rounded-full high-roller-line-right" />
              </div>

              <div className="grid grid-cols-2 gap-2.5 w-full">
                {/* 100 GRAM Option */}
                <motion.div 
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    triggerHaptic('medium');
                    setSelectedMode('100.00');
                  }}
                  style={{ transform: selectedMode === '100.00' ? 'scale(1.03)' : 'scale(1)' }}
                  className={`rounded-xl py-2.5 px-3 flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-200 border high-roller-btn-100 ${
                    selectedMode === '100.00' ? 'active' : 'inactive'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5 high-roller-icon-100" />
                  <b className="text-xs font-black tracking-tighter font-mono high-roller-text-100">100 GRAM</b>
                </motion.div>
                
                {/* 250 GRAM Option */}
                <motion.div 
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    triggerHaptic('medium');
                    setSelectedMode('250.00');
                  }}
                  style={{ transform: selectedMode === '250.00' ? 'scale(1.03)' : 'scale(1)' }}
                  className={`rounded-xl py-2.5 px-3 flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-200 border high-roller-btn-250 ${
                    selectedMode === '250.00' ? 'active' : 'inactive'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 high-roller-icon-250" />
                  <b className="text-xs font-black tracking-tighter font-mono high-roller-text-250">250 GRAM</b>
                </motion.div>
              </div>
            </div>
          </motion.div>
        )}

        {/* MATCHMAKING MODAL OVERLAY */}
        {gameState === 'matchmaking' && (
          <div className="matchmaking-overlay absolute inset-0 bg-black/75 backdrop-blur-md z-50 flex items-center justify-center px-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.93, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 280, damping: 22 }}
              className="matchmaking-box w-full max-w-[345px] bg-[#0c0c0e] rounded-[36px] p-6 flex flex-col gap-6 shadow-[0_25px_60px_rgba(0,0,0,0.9),0_0_40px_rgba(204,255,102,0.02)] relative overflow-hidden text-center"
            >
              {/* Premium Background Tech Grid Accent */}
              <div 
                className="matchmaking-grid-bg absolute inset-0 opacity-[0.03] pointer-events-none" 
                style={{ 
                  backgroundImage: `radial-gradient(circle at 1px 1px, white 1px, transparent 0)`,
                  backgroundSize: '16px 16px'
                }} 
              />
              
              {/* Luxury ambient light effects in the corner */}
              <div className="matchmaking-glow-green absolute -top-16 -left-16 w-32 h-32 bg-[#ccff66]/8 blur-3xl rounded-full pointer-events-none" />
              <div className="matchmaking-glow-red absolute -bottom-16 -right-16 w-32 h-32 bg-red-500/6 blur-3xl rounded-full pointer-events-none" />

              {/* Wrapping actual interactive elements in relative z-10 wrapper so they are always visible and clickable */}
              <div className="relative z-10 w-full flex flex-col gap-6">
                {/* Title Section */}
                <div className="flex flex-col items-center gap-1.5 relative">
                  <h2 className={`matchmaking-title text-base font-black tracking-wide uppercase transition-colors duration-300 text-white ${
                    isOpponentFound ? 'is-confirmed' : ''
                  }`}>
                    {mmStatusTitle}
                  </h2>
                  <div className="matchmaking-title-divider w-16 h-[2px] bg-gradient-to-r from-transparent via-white/25 to-transparent mt-1" />
                </div>

                {/* Elegant VS Side-by-Side Cards with Staggered animations */}
                <div className="flex items-center justify-between gap-3 w-full relative">
                  {/* Left Card: You */}
                  <motion.div 
                    initial={{ x: -10, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    transition={{ delay: 0.1 }}
                    className="matchmaking-card flex-1 bg-[#121216] rounded-[24px] p-3.5 flex flex-col items-center justify-center gap-1.5 transition-all relative overflow-hidden"
                  >
                    <div className="matchmaking-avatar-bg w-10 h-10 rounded-2xl bg-[#121216] flex items-center justify-center">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="matchmaking-icon text-white">
                        <path d="M20 21v-2a4 4 0 0 0-3-3.87" />
                        <circle cx="9" cy="7" r="4" />
                      </svg>
                    </div>
                    <span className="matchmaking-user-name text-[10.5px] font-bold text-white font-mono truncate w-full px-0.5">
                      {formattedAddr}
                    </span>
                    <span className="matchmaking-level-badge text-[7.5px] font-black text-white bg-[#18181c] px-2.5 py-0.5 rounded-full font-mono uppercase">
                      LVL {userLevel}
                    </span>
                    <span className="matchmaking-sublabel text-[7px] text-white/30 uppercase font-black tracking-widest mt-0.5 font-mono">YOU</span>
                  </motion.div>

                  {/* VS Badge */}
                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10">
                    <div className={`matchmaking-vs-badge w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-black italic transition-all duration-500 bg-[#121216] text-white ${
                      isOpponentFound ? 'scale-110 is-confirmed' : 'opacity-80'
                    }`}>
                      VS
                    </div>
                  </div>

                  {/* Right Card: Opponent */}
                  <motion.div 
                    initial={{ x: 10, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    transition={{ delay: 0.15 }}
                    className="matchmaking-card flex-1 bg-[#121216] rounded-[24px] p-3.5 flex flex-col items-center justify-center gap-1.5 transition-all duration-500 relative overflow-hidden"
                  >
                    <div className="matchmaking-avatar-bg w-10 h-10 rounded-2xl bg-[#121216] flex items-center justify-center transition-all duration-300">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="matchmaking-icon text-white">
                        <path d="M20 21v-2a4 4 0 0 0-3-3.87" />
                        <circle cx="9" cy="7" r="4" />
                      </svg>
                    </div>
                    <span className={`matchmaking-opp-name text-[10.5px] font-bold font-mono truncate w-full px-0.5 transition-colors duration-300 ${
                      isOpponentFound ? 'text-white' : 'text-white/20'
                    }`}>
                      {isOpponentFound && matchedOpponent 
                        ? (matchedOpponent.name === "@AI_Challenger" 
                            ? "UQAIBT" 
                            : (matchedOpponent.address ? matchedOpponent.address.substring(0, 6) : matchedOpponent.name.substring(0, 6))
                          ) 
                        : 'UQ....'}
                    </span>
                    
                    {isOpponentFound && matchedOpponent ? (
                      <span className="matchmaking-level-badge text-[7.5px] font-black text-white bg-[#18181c] px-2.5 py-0.5 rounded-full font-mono uppercase">
                        {matchedOpponent.tier}
                      </span>
                    ) : (
                      <div className="matchmaking-searching-pill flex items-center gap-1 mt-1 bg-white/[0.02] px-2 py-0.5 rounded-full">
                        <span className="matchmaking-ping-dot w-1 h-1 rounded-full bg-white animate-ping" />
                        <span className="matchmaking-searching-text text-[6.5px] font-black text-white tracking-wider uppercase font-mono">searching</span>
                      </div>
                    )}
                    <span className="matchmaking-sublabel text-[7px] text-white/30 uppercase font-black tracking-widest mt-0.5 font-mono">OPPONENT</span>
                  </motion.div>
                </div>

                {/* Cancel Button */}
                {!isOpponentFound && (
                  <button
                    onClick={() => {
                      triggerHaptic('light');
                      isUserCancelledRef.current = true;
                      if (pvpSocketRef.current) {
                        pvpSocketRef.current.close();
                        pvpSocketRef.current = null;
                      }
                      setGameState('menu');
                      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
                    }}
                    className="matchmaking-cancel-btn w-full h-11 bg-[#121216] text-white/50 rounded-xl text-[9px] font-black uppercase tracking-[0.15em] flex items-center justify-center gap-2 cursor-pointer mt-1 select-none border-none outline-none"
                  >
                    <span>CANCEL SEARCH</span>
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}

        {/* COUNTDOWN */}
        {gameState === 'countdown' && (
          <div id="count-display">
            {countdownNum}
          </div>
        )}

        {/* PLAYING STATE */}
        {(gameState === 'playing' || gameState === 'result') && (
          <motion.div
            key="playing"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            id="game-container"
            className="w-full flex flex-col items-center justify-center transition-all duration-500"
            style={{ filter: isPaused ? 'blur(24px)' : (gameState === 'result' ? 'blur(24px)' : 'none') }}
          >
            <div className="game-area">
              
              {/* UPPER PANEL: ROTATED OPPONENT ARENA (180deg) */}
              <div className="top-section">
                <div className="score-board">
                  <div className="score-box">
                    YOU: <span>{scoreAI}</span>
                  </div>
                  <div className="score-box" style={{ background: 'var(--secondary)', color: '#fff' }}>
                    {address ? address.substring(0, 6) : 'OPP'}: <span>{scoreP}</span>
                  </div>
                </div>
                <div className="q-text" id="q2">
                  <SecureSVGQuestion text={question} />
                </div>
                <div className="board">
                  <div className="options" id="opts2">
                    {choices.map((choice, idx) => {
                      const isCorrect = choice === correctAnswer;
                      const showFeedback = correctAnswer !== null;
                      let statusClass = '';
                      if (showFeedback && isCorrect) {
                        statusClass = 'win-anim';
                      }
                      return (
                        <div className={`opt ${statusClass}`} key={`opp-opt-${idx}`}>
                          <SecureChoiceSVG value={choice} />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* SYMMETRIC SEPARATOR WITH INTERACTIVE MENU BUTTON */}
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
                  <div className="score-box">YOU: <span>{scoreP}</span></div>
                  <div className="score-box" style={{ background: 'var(--secondary)', color: '#fff' }}>
                    {matchedOpponent?.address ? matchedOpponent.address.substring(0, 6) : (matchedOpponent?.name?.substring(0, 6) || 'OPP')}: <span>{scoreAI}</span>
                  </div>
                </div>
                <div className="q-text" id="q1">
                  <SecureSVGQuestion text={question} />
                </div>
                <div className="board">
                  <div className="options" id="opts1">
                    {choices.map((choice, idx) => {
                      const isSelected = selectedOption === choice;
                      const isCorrect = choice === correctAnswer;
                      const showFeedback = correctAnswer !== null;
                      
                      let statusClass = '';
                      if (showFeedback) {
                        if (isCorrect) {
                          statusClass = 'win-anim';
                        } else if (isSelected) {
                          statusClass = 'lose-anim';
                        }
                      } else if (isSelected) {
                        statusClass = 'bg-[var(--lime)] text-white';
                      }

                      return (
                        <button
                          className={`opt ${statusClass}`}
                          key={`player-opt-${idx}`}
                          onClick={(e) => !isAnswering && handleSelectOption(choice, e)}
                          disabled={isAnswering}
                        >
                          <SecureChoiceSVG value={choice} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

            </div>
          </motion.div>
        )}

        {/* OVERLAY MENU: GAME PAUSED */}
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
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9, y: 10 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                className="bg-[#0e0e12]/95 border border-white/10 rounded-3xl p-6 text-center max-w-xs w-full shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-2xl relative overflow-hidden flex flex-col items-center pause-modal-card"
              >
                <h3 className="text-xl font-black tracking-widest uppercase mb-2 text-white pause-modal-title">
                  GAME MENU
                </h3>

                <p className="text-[11px] text-amber-400/90 font-medium bg-amber-500/10 border border-amber-500/20 rounded-xl px-3.5 py-2.5 mb-5 w-full leading-snug pause-modal-live-note">
                  ⚡ Match is live in real-time! Opponent continues playing while menu is open.
                </p>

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
                      isUserCancelledRef.current = true;
                      if (pvpSocketRef.current) {
                        pvpSocketRef.current.close();
                        pvpSocketRef.current = null;
                      }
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

        {/* RESULTS SCREEN */}
        {gameState === 'result' && (
          <div id="result-menu" className={`overlay-screen ${winner === 'player' ? 'win-glow' : 'loss-glow'} flex items-center justify-center`}>
            <motion.div 
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col items-center justify-center p-6 text-center max-w-sm w-full mx-auto"
            >
              {/* Reward/Loss amount card (Extremely Luxury Fintech feeling) */}
              <div className="w-full bg-white/[0.02] border border-white/5 rounded-2xl p-5 mb-5 backdrop-blur-md relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-tr from-white/[0.01] to-transparent pointer-events-none" />
                
                {winner === 'player' ? (
                  <div className="flex flex-col items-center">
                    <span className="text-[10px] text-white font-bold uppercase tracking-[0.2em] mb-3">
                      MATCH RESULTS
                    </span>
                    <span className="text-2xl font-black font-sans tracking-tight" style={{ color: 'color-mix(in oklab, var(--color-white) 80%, transparent)' }}>
                      You Won
                    </span>
                    <div className="text-[11px] text-white/40 mt-3 font-medium flex flex-col items-center gap-1 leading-relaxed">
                      <span className="text-white font-semibold">Reward of {parseFloat(modeData[selectedMode]?.prize || '0').toFixed(2)} GRAM calculated</span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <span className="text-[10px] text-white font-bold uppercase tracking-[0.2em] mb-3">
                      MATCH RESULTS
                    </span>
                    <span className="text-2xl font-black font-sans tracking-tight" style={{ color: 'color-mix(in oklab, var(--color-white) 80%, transparent)' }}>
                      Opponent Won
                    </span>
                    <div className="text-[11px] text-white/40 mt-3 font-medium leading-relaxed max-w-[280px] flex flex-col items-center gap-1">
                      <span className="text-white font-semibold">Entry of {parseFloat(modeData[selectedMode]?.entry || '0').toFixed(2)} GRAM calculated</span>
                    </div>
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
                  <span className="text-[8px] text-white/30 uppercase font-black tracking-wider block mb-1">CURRENT TIER</span>
                  <span className="text-sm font-black font-mono" style={{ color: 'color-mix(in oklab, var(--color-white) 80%, transparent)' }}>
                    {(() => {
                      const getTierIndex = (mmr: number): number => {
                        if (mmr < 1200) return 0;
                        if (mmr < 1400) return 1;
                        if (mmr < 1600) return 2;
                        if (mmr < 1800) return 3;
                        if (mmr < 2000) return 4;
                        if (mmr < 2200) return 5;
                        if (mmr < 2400) return 6;
                        if (mmr < 2600) return 7;
                        if (mmr < 2800) return 8;
                        if (mmr < 3000) return 9;
                        if (mmr < 3200) return 10;
                        if (mmr < 3400) return 11;
                        if (mmr < 3600) return 12;
                        if (mmr < 3800) return 13;
                        return 14;
                      };
                      const tiers = [
                        "Bronze I", "Bronze II", "Bronze III",
                        "Silver I", "Silver II", "Silver III",
                        "Gold I", "Gold II", "Gold III",
                        "Platinum I", "Platinum II", "Platinum III",
                        "Diamond I", "Diamond II", "Diamond III"
                      ];
                      return (tiers[getTierIndex(profile?.points || 1500)] || "Bronze I").toUpperCase();
                    })()}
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
                  onClick={() => handleStartDuel(selectedMode)}
                >
                  FIND ANOTHER MATCH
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

        {/* SELF RECONNECTING OVERLAY */}
        {isReconnectingSelf && (gameState === 'playing' || gameState === 'countdown') && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-white/[0.03] border border-white/10 rounded-2xl p-8 max-w-sm w-full backdrop-blur-xl relative overflow-hidden flex flex-col items-center gap-6"
            >
              {/* Spinner */}
              <div className="w-12 h-12 rounded-full border-2 border-white/10 border-t-[var(--lime)] animate-spin" />

              <div className="flex flex-col gap-2">
                <h3 className="text-lg font-bold text-white tracking-wide">
                  Reconnecting...
                </h3>
                <p className="text-xs text-white/60 leading-relaxed">
                  Your network connection was lost. Reconnecting to the duel session, please wait.
                </p>
              </div>

              <div className="text-[10px] text-white/40 uppercase tracking-[0.1em] font-mono animate-pulse">
                Restoring game state...
              </div>
            </motion.div>
          </div>
        )}

      </AnimatePresence>
    </div>
  );
}
