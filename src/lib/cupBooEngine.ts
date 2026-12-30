export type CupBooTheme = readonly [
  bg: string,
  canvasBg: string,
  cupFill: string,
  cardBg: string,
  textColor: string,
  accent: string,
];

export const CUP_BOO_W = 420;
export const CUP_BOO_H = 270;
export const CUP_BOO_SLOTS = [80, 210, 340] as const;
export const CUP_BOO_ANSWER_WINDOW_MS = 5000;
export const CUP_BOO_REST_WINDOW_MS = 5000;
export const CUP_BOO_MAX_PRACTICE_ROUNDS = 3;

export const CUP_BOO_TIMINGS = {
  themeTransitionMs: 300,
  liftMs: 260,
  revealHoldStartMs: 850,
  lowerMs: 260,
  revealCameraInMs: 250,
  revealHoldEndMs: 500,
  revealCameraOutMs: 250,
  wrongDelayBeforeActualMs: 180,
  particleLifetimeMs: 850,
} as const;

export const CUP_BOO_THEMES: readonly CupBooTheme[] = [
  ['#f8f4fc', '#e9dff5', '#b5a0e3', '#dcd0ef', '#594675', '#9274bb'],
  ['#fff5f8', '#fce2eb', '#ee9fbc', '#f5cbdc', '#85435f', '#cb779b'],
  ['#f3faf6', '#e0f2e8', '#91cdb1', '#c8e8d6', '#365e4d', '#69ad91'],
  ['#f2f8fc', '#deeff9', '#91c9e8', '#c9e4f4', '#365e79', '#6fa9cb'],
  ['#fff6f0', '#fce5d8', '#f1ae93', '#f5cdbb', '#80513f', '#db9479'],
  ['#fffaf0', '#faf0d0', '#eac66f', '#f4e3b1', '#79602c', '#c8a34e'],
  ['#fff5f3', '#fbe3df', '#f0a39b', '#f5c9c3', '#824d48', '#d58580'],
  ['#f7faef', '#eaf2d8', '#b6d48f', '#dceac6', '#526b37', '#95b66f'],
  ['#f0faf9', '#daf1ee', '#8acfc7', '#c4e7e2', '#356c66', '#65ada6'],
  ['#fffdf1', '#faf3d6', '#eed681', '#f5e8b3', '#77632e', '#cdb45e'],
  ['#f4f5fd', '#e4e8fa', '#a6b1e6', '#d2d9f4', '#485886', '#8695ce'],
  ['#fcf3fa', '#f4e1f1', '#dfa5d7', '#edd0e8', '#79456e', '#c586bb'],
] as const;

export const CUP_BOO_SLOGANS = [
  'Pure magic!',
  'You’re shining!',
  'Dream bigger!',
  'Beyond the stars!',
  'Absolutely brilliant!',
  'Unstoppable!',
  'The stars are yours!',
] as const;

export interface CupBooMove {
  dest: readonly [number, number, number];
  arcs: readonly [number, number, number];
  speed: number;
}

export function getRoundDifficulty(level: number): {
  count: number;
  speed: number;
  rotationChance: number;
} {
  const safeLevel = Math.max(1, Math.floor(level));
  const count = Math.min(16, 5 + Math.floor(safeLevel / 2));
  const speed = Math.max(190, 590 - (safeLevel - 1) * 15);
  const rotationChance = safeLevel >= 4 ? Math.min(0.7, 0.25 + safeLevel * 0.015) : 0;
  return { count, speed, rotationChance };
}

export function easeSmooth(p: number): number {
  const clamped = Math.max(0, Math.min(1, p));
  return clamped * clamped * (3 - 2 * clamped);
}

export function mixHex(a: string, b: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const A = parseInt(a.slice(1), 16);
  const B = parseInt(b.slice(1), 16);
  const channels = [16, 8, 0].map((shift) => {
    const av = (A >> shift) & 255;
    const bv = (B >> shift) & 255;
    return Math.round(av * (1 - clamped) + bv * clamped)
      .toString(16)
      .padStart(2, '0');
  });
  return '#' + channels.join('');
}

export function resolveBallSlot(
  ballStartSlot: number,
  moves: readonly Pick<CupBooMove, 'dest'>[]
): number {
  let slot = ballStartSlot;
  for (const move of moves) {
    slot = move.dest[slot];
  }
  return slot;
}

export function computeRoundChoreographyMs(moves: readonly Pick<CupBooMove, 'speed'>[]): number {
  let total =
    CUP_BOO_TIMINGS.themeTransitionMs +
    CUP_BOO_TIMINGS.liftMs +
    CUP_BOO_TIMINGS.revealHoldStartMs +
    CUP_BOO_TIMINGS.lowerMs;
  for (const move of moves) {
    total += move.speed;
  }
  return total;
}

export function getCupBooThemeForRound(roundNumber: number): CupBooTheme {
  const idx = Math.abs(Math.max(1, Math.floor(roundNumber)) - 1) % CUP_BOO_THEMES.length;
  return CUP_BOO_THEMES[idx];
}

export function getSloganForScore(score: number): string {
  const idx = Math.max(0, Math.floor(score) - 1) % CUP_BOO_SLOGANS.length;
  return CUP_BOO_SLOGANS[idx];
}

export function generateLocalRoundMoves(level: number): {
  ballStartSlot: number;
  moves: CupBooMove[];
} {
  const { count, speed, rotationChance } = getRoundDifficulty(level);
  const ballStartSlot = Math.floor(Math.random() * 3);
  const moves: CupBooMove[] = [];

  for (let i = 0; i < count; i++) {
    if (level >= 4 && Math.random() < rotationChance) {
      const dir = Math.random() < 0.5 ? 1 : 2;
      const dest: [number, number, number] = [
        (0 + dir) % 3,
        (1 + dir) % 3,
        (2 + dir) % 3,
      ];
      const arcs: [number, number, number] = dir === 1 ? [-48, 8, 48] : [48, 8, -48];
      moves.push({ dest, arcs, speed });
    } else {
      const dest: [number, number, number] = [0, 1, 2];
      const arcs: [number, number, number] = [0, 0, 0];
      const a = Math.floor(Math.random() * 3);
      const b = (a + 1 + Math.floor(Math.random() * 2)) % 3;
      dest[a] = b;
      dest[b] = a;
      const sign = Math.random() < 0.5 ? -1 : 1;
      arcs[a] = sign * 46;
      arcs[b] = -sign * 46;
      moves.push({ dest, arcs, speed });
    }
  }

  return { ballStartSlot, moves };
}
