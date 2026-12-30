import { MiniPineIcon } from '../../components/ChristmasDecor';
import SnowOnBorder from '../../components/SnowOnBorder';
import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Play } from 'lucide-react';
import { CHRISTMAS_POSTER_SRC, CURRENCY_CONFIG, TOURNAMENT_TIERS, formatCurrency, type TournamentTierId } from '../../config/tournamentConfig';
import { useArenaLive } from '../../components/ArenaLiveContext';
import EntryRulesModal from '../../components/EntryRulesModal';
import type { TournamentRoom } from '../../contexts/ChristmasDemoContext';

const tierMap:Record<string,TournamentTierId> = {standard:'tier_1',premium:'tier_5'};
export function previewRoom(tierId:TournamentTierId):TournamentRoom {
  return {id:tierId,roomCode:'Automatic allocation',tierId,title:TOURNAMENT_TIERS[tierId].title,
    status:'active',filledCount:0,capacity:100,deadlineAt:new Date().toISOString(),
    leaderboardRevealed:false,incompleteRecordsCount:0,userJoined:false,userAttemptId:null,
    userSubmissionStatus:'not_started',userScore:null,userReactionMs:null,userFinalRank:null,
    userPrizeNano:0,userPayoutStatus:'none',acceptedTermsVersion:null,rankings:[]};
}
export default function TournamentsPage() {
  const live=useArenaLive(); const navigate=useNavigate();
  return <div className="space-y-6">
      {/* Christmas Opening Hero Banner preserving Dream Arena poster */}
      <section className="arena-hero clay-card overflow-hidden relative">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="relative lg:col-span-6 min-h-[190px] sm:min-h-[220px] lg:min-h-[260px] bg-[#DCD1FF]/40 overflow-hidden">
            <img
              src={CHRISTMAS_POSTER_SRC}
              alt="Dream Arena Christmas Tournament"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#2B2438]/55 via-transparent to-transparent lg:hidden" />
            <div className="absolute bottom-3 left-4 right-4 text-white lg:hidden">
              <p className="text-[11px] font-bold tracking-wide opacity-95">
                Christmas Launch · {CURRENCY_CONFIG.symbol} on {CURRENCY_CONFIG.network}
              </p>
            </div>
          </div>

          <div className="lg:col-span-6 p-5 sm:p-6 lg:p-8 flex flex-col justify-center gap-3 bg-gradient-to-br from-[#FFFFFF] via-[#FFFCF8] to-[#F7F3FF]">
            <div className="arena-style-badge"><span className="test-badge">Christmas Test</span><span className="sport-badge">Super Sport · Christmas Techno</span></div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#6B52C9]">
              <MiniPineIcon className="w-5 h-5" />
              <span>Christmas Opening</span>
              <span aria-hidden="true">·</span>
              <span>72-Hour Window</span>
            </div>
            <h1 className="font-display font-bold text-2xl sm:text-3xl leading-tight text-[#2B2438] text-balance">
              PEEKABOO Skill Tournaments
            </h1>
            <p className="text-sm text-[#5E5470] leading-relaxed max-w-prose">
              Enter a 100-player room, play your single official offline-first round, and wait for server-side verification to reveal final rankings and distribute the {CURRENCY_CONFIG.symbol} prize pool.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs font-semibold text-[#5E5470]">
              <span>100 players per room</span>
              <span aria-hidden="true">·</span>
              <span>1 official attempt</span>
              <span aria-hidden="true">·</span>
              <span>100-player rooms</span>
            </div>
          </div>
        </div>
      </section>


    {live.error && <p role="status">{live.error}</p>}
    <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {live.cards.map(card=>{
        const tierId=tierMap[card.tier]; if (!tierId) return null;
        const tier=TOURNAMENT_TIERS[tierId];
        return <article key={card.tier} className="arena-room-card clay-card relative">
          <SnowOnBorder />
          <div className="aspect-[16/9] overflow-hidden rounded-t-[24px]"><img src={tier.artworkSrc} alt={tier.artworkAlt} className="w-full h-full object-cover"/></div>
          <div className="p-5 space-y-4">
            <h2 className="font-display font-bold text-xl">{card.gameName}</h2>
            <div className="grid grid-cols-2 gap-3">
              <div><small>Prize Pool</small><p className="font-bold">{formatCurrency(card.prizePoolNano,0)}</p></div>
              <div><small>Entry Fee</small><p className="font-bold">{formatCurrency(card.entryFeeNano)}</p></div>
            </div>
            <button className="clay-btn-primary w-full min-h-[46px] rounded-2xl flex items-center justify-center gap-2 font-bold"
              onClick={()=>navigate('/rules/'+card.tier)}><Play size={16}/> Play Now</button>
          </div>
        </article>;
      })}
    </section>
  </div>;
}
export function RulesPage() {
  const {tier=''}=useParams(); const live=useArenaLive(); const navigate=useNavigate();
  const tierId=tierMap[tier];
  if (!tierId) return <button onClick={()=>navigate('/')}><ArrowLeft/> Back</button>;
  return <EntryRulesModal fullPage busy={live.busy} tournament={previewRoom(tierId)}
    walletBalanceNano={live.state?.balanceNano ?? 0} walletConnected={Boolean(live.session)}
    isOfflineSimulated={false} onClose={()=>navigate('/')} onConnectWallet={()=>void live.connect()}
    onConfirmEnter={async()=>{const id=await live.enter(tier);if(id) navigate('/tournaments/'+id+'/play');}} />;
}
