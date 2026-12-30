export const CHRISTMAS_ICON_FILES = [
  '01-lollipop.svg',
  '02-candy-cane.svg',
  '03-wrapped-candy.svg',
  '04-chocolate-bar.svg',
  '05-chocolate-chip-cookie.svg',
  '06-gingerbread-man.svg',
  '07-cupcake.svg',
  '08-donut.svg',
  '09-macaron.svg',
  '10-strawberry-cake.svg',
  '11-hot-chocolate.svg',
  '12-milkshake.svg',
  '13-star-cookie.svg',
  '14-heart-cookie.svg',
  '15-christmas-tree-cookie.svg',
  '16-snowflake-cookie.svg',
  '17-jam-cookie.svg',
  '18-christmas-yule-log.svg',
  '19-gift-box.svg',
  '20-christmas-stocking.svg',
  '21-santa-hat.svg',
  '22-christmas-holly.svg',
  '23-christmas-bell.svg',
  '24-snow-globe.svg',
] as const;

export type ChristmasIconFile = (typeof CHRISTMAS_ICON_FILES)[number];

export const CHRISTMAS_STOCKING_ICON_FILE: ChristmasIconFile = '20-christmas-stocking.svg';
export const CHRISTMAS_STOCKING_ICON_PATH = '/icons/christmas/20-christmas-stocking.svg';
export const DREAM_TREE_ICON_PATH = '/icons/christmas/dream-tree.svg';
export const CUP_BOO_CHRISTMAS_ICON_PATH = '/icons/christmas/cup-boo-christmas.svg';

export const TOURNAMENT_TIER_ICONS: Record<string, ChristmasIconFile> = {
  tier_1_20: '01-lollipop.svg',
  '1.20': '01-lollipop.svg',
  tier_6_00: '07-cupcake.svg',
  '6.00': '07-cupcake.svg',
  tier_12_00: '02-candy-cane.svg',
  '12.00': '02-candy-cane.svg',
};

const ICON_SET = new Set<string>(CHRISTMAS_ICON_FILES);

export function isValidChristmasIcon(file: unknown): file is ChristmasIconFile {
  return typeof file === 'string' && ICON_SET.has(file);
}

export function getChristmasIconPath(file: unknown): string {
  if (isValidChristmasIcon(file)) {
    return `/icons/christmas/${file}`;
  }
  return `/icons/christmas/${CHRISTMAS_ICON_FILES[0]}`;
}

export function getTournamentTierIconFile(tierIdOrSlug: unknown): ChristmasIconFile {
  if (typeof tierIdOrSlug === 'string') {
    const clean = tierIdOrSlug.trim().toLowerCase();
    if (TOURNAMENT_TIER_ICONS[clean]) {
      return TOURNAMENT_TIER_ICONS[clean];
    }
    if (clean === '1' || clean === '1.2' || clean.includes('frosty')) {
      return '01-lollipop.svg';
    }
    if (clean === '5' || clean === '6' || clean.includes('blizzard')) {
      return '07-cupcake.svg';
    }
    if (clean === '10' || clean === '12' || clean.includes('north') || clean.includes('mega')) {
      return '02-candy-cane.svg';
    }
  }
  return '01-lollipop.svg';
}

export function getTournamentTierIconPath(tierIdOrSlug: unknown): string {
  return `/icons/christmas/${getTournamentTierIconFile(tierIdOrSlug)}`;
}

export function pickRandomChristmasIcon(): ChristmasIconFile {
  const index = Math.floor(Math.random() * CHRISTMAS_ICON_FILES.length);
  return CHRISTMAS_ICON_FILES[index];
}

export function pickDeterministicChristmasIcon(seed: string): ChristmasIconFile {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return CHRISTMAS_ICON_FILES[hash % CHRISTMAS_ICON_FILES.length];
}
