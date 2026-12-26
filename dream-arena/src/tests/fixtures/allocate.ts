import { ArenaCompetition } from '../../../server/arenaCompetition.js';
const arena = new ArenaCompetition(process.argv[2]);
try {
  const offset = Number(process.argv[3]);
  for (let i=offset;i<offset+35;i++) {
    const owner = 'p'+i, key = 'request-unique-'+String(i).padStart(6,'0');
    const first = arena.enter(owner,'standard',Date.now(),key);
    const replay = arena.enter(owner,'standard',Date.now(),key);
    if (first.entry !== replay.entry) throw new Error('Replay mismatch');
  }
} finally { arena.close(); }
