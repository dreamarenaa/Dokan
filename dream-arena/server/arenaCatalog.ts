export const ARENA_CATALOG = {
  standard: { gameName: 'PEEKABOO', entryFeeNano: 1_200_000_000, prizePoolNano: 100_000_000_000, prizes: [30,20,15,5,5,5,5,5,5,5] },
  premium: { gameName: 'PEEKABOO', entryFeeNano: 6_000_000_000, prizePoolNano: 500_000_000_000, prizes: [150,100,75,25,25,25,25,25,25,25] }
} as const;
