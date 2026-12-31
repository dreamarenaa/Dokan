import { isFinancialOperationAvailable } from '../lib/releasePolicy';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { useTonAddress, useTonConnectUI } from '@tonconnect/ui-react';
import { toast } from 'sonner';
import { calculateNewGroup } from '../lib/gameLogic';
import { beginCell, Address } from '@ton/core';
import { CHRISTMAS_STOCKING_ICON_FILE } from '../lib/christmasIcons';

// Replace this with your actual wallet address to receive funds
export const TREASURY_ADDRESS = ''; 

// Cryptographic Proof of WebApp user authenticity headers
export const getTelegramAuthHeaders = () => {
  return { 'Content-Type': 'application/json' };
};

// Helper to normalize TON addresses for comparison by extracting the account ID
export const normalizeAddress = (addr: string) => {
  try { return Address.parse(addr).toRawString(); } catch { return ''; }
};

// Shared promise prevents StrictMode from replaying Telegram initData exchange.
let authFlight: Promise<boolean> | null = null;
export async function exchangeTelegramSession(initData: string): Promise<boolean> {
  if (!initData) return false;
  if (authFlight) return authFlight;
  const task = async () => {
    const session = await fetch('/api/auth/session', {credentials:'same-origin'});
    if (session.ok) {
      const current = await session.json();
      try {
        const telegramId=String(JSON.parse(new URLSearchParams(initData).get('user')||'null').id);
        if (current.telegramId===telegramId) return true;
      } catch { return false; }
    } else if (session.status!==401 || !(session.headers.get('content-type')||'').includes('application/json')) {
      // Proxy Basic Auth or dependency failure is not an expired app session.
      return false;
    }
    const response=await fetch('/api/auth/telegram',{method:'POST',credentials:'same-origin',headers:getTelegramAuthHeaders(),body:JSON.stringify({initData})});
    return response.ok;
  };
  authFlight=task().finally(()=>{authFlight=null;});
  return authFlight;
}

interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  avatarIcon?: string;
  points: number;
  balance: number;
  claimablePrize?: number; // Prize from leaderboard
  hasPass: boolean;
  referralCode: string;
  referredBy?: string;
  referrals?: number;
  battlesWon?: number;
  battlesLost?: number;
  streak?: number;
  currentStreak?: number;
  groupId: number;
  createdAt: any;
  rank?: number;
  isBanned?: boolean;
  banReason?: string;
}

interface GlobalStats {
  totalPrizePool: number;
  totalPurchases: number;
  seasonId: number;
  endsAt: any;
  currentGroupId: number;
  currentGroupCount: number;
  activePlayers: number;
  totalBattles: number;
}

interface FirebaseContextType {
  address: string | null;
  profile: UserProfile | null;
  stats: GlobalStats | null;
  loading: boolean;
  updatePoints: (pointsToAdd: number) => Promise<void>;
  purchasePass: (amountNano: string, silent?: boolean) => Promise<void>;
  verifyPurchase: (amountNano: string, silent?: boolean) => Promise<boolean>;
  withdrawBalance: (amount: number) => Promise<boolean>;
  claimPrize: () => Promise<void>;
  handleReferral: (code: string) => Promise<void>;
  addTransaction: (type: string, amountStr: string, status: string, isPositive: boolean) => Promise<void>;
  isAuthReady: boolean;
  tonConnectUI: any;
  lastPurchaseTime: number;
  setLastPurchaseTime: (time: number) => void;
  isConnected: boolean;
  refreshProfile: () => void;
  treasuryAddress: string;
}

const SupabaseContext = createContext<FirebaseContextType | undefined>(undefined);

export function SupabaseProvider({ children }: { children: React.ReactNode }) {
  const address = useTonAddress();
  const [tonConnectUI] = useTonConnectUI();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<GlobalStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [lastPurchaseTime, setLastPurchaseTime] = useState<number>(0);
  const [isConnected, setIsConnected] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [treasuryAddress, setTreasuryAddress] = useState<string>(TREASURY_ADDRESS);

  const attemptedRefCode = React.useRef<string | null>(null);

  const refreshProfile = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  // Guests may use the homepage and free practice without financial identity.
  useEffect(() => {
    let active=true;
    const initData=(window as any).Telegram?.WebApp?.initData||'';
    void exchangeTelegramSession(initData).then(ok=>{if(active)setIsAuthReady(ok);}).catch(()=>{if(active)setIsAuthReady(false);}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[]);

  useEffect(() => {
    if(!isAuthReady)return;
    let active=true,challenge:string|null=null, inFlight=false;
    const request=async()=>{
      if(inFlight||!active||tonConnectUI.connected)return;
      inFlight=true;tonConnectUI.setConnectRequestParameters({state:'loading'});
      try{
        const r=await fetch('/api/auth/wallet/challenge',{method:'POST',headers:getTelegramAuthHeaders(),body:'{}'});
        if(!active)return;
        if(r.status===401){setIsAuthReady(false);return;}
        if(!r.ok){tonConnectUI.setConnectRequestParameters(null);return;}
        const data=await r.json();challenge=data.challenge;
        tonConnectUI.setConnectRequestParameters({state:'ready',value:{tonProof:data.challenge}});
      }catch{if(active)tonConnectUI.setConnectRequestParameters(null);}finally{inFlight=false;}
    };
    void request();
    const exit=tonConnectUI.onStatusChange(async wallet=>{
      if(!wallet){challenge=null;void request();return;}
      if(!('connectItems' in wallet))return;
      const item=wallet.connectItems?.tonProof;
      if(!item||!('proof' in item)||!challenge||item.proof.payload!==challenge)return;
      challenge=null;
      try{
        const r=await fetch('/api/auth/wallet/proof',{method:'POST',headers:getTelegramAuthHeaders(),body:JSON.stringify({address:wallet.account.address,network:wallet.account.chain,stateInit:wallet.account.walletStateInit,proof:item.proof})});
        if(active&&r.ok)refreshProfile();
        else if(active&&r.status===401)toast.error('Wallet verification expired. Reconnect in Telegram.');
        else if(active)toast.error('Wallet verification unavailable.');
      }catch{}
    });
    const timer=setInterval(()=>{if(challenge&&!tonConnectUI.connected)void request();},240000);
    return()=>{active=false;exit();clearInterval(timer);};
  },[isAuthReady,tonConnectUI]);

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const response = await fetch('/api/config', {
          headers: getTelegramAuthHeaders()
        });
        if (response.ok) {
          const data = await response.json();
          if (data.ok && data.systemConfig && data.systemConfig.treasuryAddress) {
            setTreasuryAddress(data.systemConfig.treasuryAddress);
          }
        }
      } catch (error) {
        console.warn("Could not load config in SupabaseContext, fallback active.");
      }
    };
    fetchConfig();
  }, [address, refreshTrigger]);

  useEffect(() => {
    if (!tonConnectUI) return;
    
    // Initial check
    setIsConnected(tonConnectUI.connected);

    // Subscribe to changes
    const unsubscribe = tonConnectUI.onStatusChange((wallet: any) => {
      setIsConnected(!!wallet);
    });

    return () => unsubscribe();
  }, [tonConnectUI]);

  const mapProfile = (data: any): UserProfile => {
    let isBanned = false;
    let banReason = '';
    let battlesLost = 0;
    let streak = 0;
    let currentStreak = 0;
    let avatarIcon: string | undefined;
    if (data.photo_url && data.photo_url.startsWith('{')) {
      try {
        const parsed = JSON.parse(data.photo_url);
        isBanned = !!parsed.is_banned;
        banReason = parsed.ban_reason || '';
        battlesLost = typeof parsed.battles_lost === 'number' ? parsed.battles_lost : 0;
        streak = typeof parsed.streak === 'number' ? parsed.streak : 0;
        currentStreak = typeof parsed.current_streak === 'number' ? parsed.current_streak : 0;
        avatarIcon = CHRISTMAS_STOCKING_ICON_FILE;
      } catch (e) {}
    }
    return {
      uid: data.uid,
      displayName: data.display_name,
      photoURL: data.photo_url,
      avatarIcon,
      points: data.points,
      balance: data.balance,
      claimablePrize: data.claimable_prize,
      hasPass: data.has_pass,
      referralCode: data.referral_code,
      referredBy: data.referred_by,
      referrals: data.referrals,
      battlesWon: data.battles_won,
      battlesLost,
      streak,
      currentStreak,
      groupId: data.group_id,
      createdAt: data.created_at,
      rank: data.rank,
      isBanned,
      banReason
    };
  };

  useEffect(() => {
    let active = true;
    setProfile(null);
    if (!address || !isAuthReady) {setLoading(false); return;}
    const fetchProfile = async () => {
      try {
        const r=await fetch('/api/me/profile');
        if(!r.ok) {if(active){setProfile(null);if(r.status===401)setIsAuthReady(false);}return;}
        const {profile:p}=await r.json();
        if (!p || normalizeAddress(p.uid)!==normalizeAddress(address) || p.available_nano===null || p.claimable_nano===null) {
          if(active)setProfile(null);return;
        }
        // Display compatibility only; financial arithmetic is never performed using these numbers.
        if(active)setProfile(mapProfile({...p,uid:address,balance:Number(p.available_nano)/1e9,claimable_prize:Number(p.claimable_nano)/1e9}));
      } catch {if(active)setProfile(null);} finally {if(active)setLoading(false);}
    };
    void fetchProfile();
    const timer=setInterval(fetchProfile,15000);
    return ()=>{active=false;clearInterval(timer);};
  },[address,isAuthReady,refreshTrigger]);

  // A heartbeat exists only for a valid server session, and stops on auth or dependency failure.
  useEffect(() => {
    if(!isAuthReady)return;
    let active=true,timer:ReturnType<typeof setTimeout>;
    const ping=async()=>{
      try{
        const r=await fetch('/api/user/ping',{method:'POST',headers:getTelegramAuthHeaders(),body:'{}'});
        if(!active)return;
        if(r.status===401){setIsAuthReady(false);return;}
        if(!r.ok)return;
        timer=setTimeout(ping,30000);
      }catch{}
    };
    void ping();return()=>{active=false;clearTimeout(timer);};
  },[isAuthReady]);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    let refCode = urlParams.get('ref') || urlParams.get('tgWebAppStartParam') || urlParams.get('startapp');
    
    // Support Telegram Mini App native deep linking
    const tg = (window as any).Telegram?.WebApp;
    if (!refCode && tg?.initDataUnsafe?.start_param) {
      refCode = tg.initDataUnsafe.start_param;
    }

    if (refCode && address && profile && !profile.referredBy) {
      if (attemptedRefCode.current === refCode) return;
      attemptedRefCode.current = refCode;
      console.log(`[Referral] Detected ref code: ${refCode}. Applying...`);
      handleReferral(refCode);
    }
  }, [address, profile]);

  // Client-side balance, transaction history and score writes are prohibited.
  const addTransaction = async (_type:string,_amountStr:string,_status:string,_isPositive:boolean) => {
    throw new Error('Transaction recording requires a verified server operation.');
  };
  const updatePoints = async (_pointsToAdd:number) => {
    throw new Error('Score updates require a verified server game session.');
  };

  const purchasePass = async (amountNano: string, silent = false) => {
    if (!address || !profile || profile.hasPass) return;
    if (!isFinancialOperationAvailable()) { if (!silent) toast.error("Financial operations are disabled."); return; }

    try {
      // Use first 8 characters of the address as payload
      const comment = address ? address.substring(0, 8) : "";
      
      const payloadCell = beginCell()
        .storeUint(0, 32)
        .storeStringTail(comment)
        .endCell();
      const payloadBoc = payloadCell.toBoc().toString('base64');
      
      console.log("DEBUG: Purchase payload:", { amount: amountNano, comment, payloadBoc });
      
      const transaction = {
        validUntil: Math.floor(Date.now() / 1000) + 600,
        messages: [
          {
            address: treasuryAddress,
            amount: amountNano,
            payload: payloadBoc
          }
        ]
      };

      await tonConnectUI.sendTransaction(transaction);
      
      setLastPurchaseTime(Math.floor(Date.now() / 1000));
      if (!silent) toast.success("Transaction sent");

    } catch (error) {
      console.error("Purchase failed:", error);
      if (!silent) toast.error("Transaction failed");
    }
  };

  const verifyPurchase = async (amountNano: string, silent = false): Promise<boolean> => {
    if (!address || !profile || profile.hasPass) return false;

    try {
      if (!silent) toast.loading("Verify transaction");
      
      const response = await fetch('/api/verify-purchase', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({ address, amount: amountNano, lastPurchaseTime })
      });

      const data = await response.json();
      
      if (data.ok) {
        if (!silent) {
          toast.dismiss();
          toast.success("Transaction verified");
        }
        return true;
      } else {
        if (!silent) {
          toast.dismiss();
          const errorMsg = data.details ? `Error: ${data.details}` : (data.error || "Transaction not found");
          toast.error(errorMsg);
        }
        return false;
      }
    } catch (error) {
      console.error("Verification error:", error);
      if (!silent) {
        toast.dismiss();
        toast.error("Verification failed");
      }
      return false;
    }
  };

  const withdrawBalance = async (amount: number): Promise<boolean> => {
    if (!isFinancialOperationAvailable()) { toast.error("Financial operations are disabled."); return false; }
    if (!address || !profile || amount <= 0 || amount > profile.balance) {
      toast.error("Invalid withdrawal amount.");
      return false;
    }

    try {
      const response = await fetch('/api/withdraw', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({ address, amount })
      });
      const data = await response.json();
      if (!data.ok) {
        toast.error(data.error || "Failed to request withdrawal");
        return false;
      }

      toast.success("Withdrawal requested successfully", {
        description: "Your request will be processed within 24-48 hours."
      });
      return true;
    } catch (error) {
      console.error("Withdrawal failed:", error);
      toast.error("Failed to submit withdrawal request");
      return false;
    }
  };

  const claimPrize = async () => {
    if (!address || !profile || !profile.claimablePrize || profile.claimablePrize <= 0) return;

    try {
      const response = await fetch('/api/claim-prize', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({ address })
      });
      const data = await response.json();
      if (!data.ok) {
        throw new Error(data.error || "Failed to claim prize");
      }
      
      toast.success(`Prize claimed securely!`);
      refreshProfile();
    } catch (error: any) {
      console.error("Claim error:", error);
      toast.error(error.message || "Failed to claim");
    }
  };

  const handleReferral = async (code: string) => {
    if (!address || !profile || profile.referredBy) {
      console.log(`[Referral] Skipping. Address: ${!!address}, Profile: ${!!profile}, ReferredBy: ${profile?.referredBy}`);
      return;
    }
    if (profile.referralCode === code) {
      console.log(`[Referral] Skipping. Cannot refer yourself.`);
      return;
    }

    try {
      console.log(`[Referral] Calling API for code: ${code}`);
      const response = await fetch('/api/referral', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({ address, code })
      });

      const data = await response.json();
      if (data.ok) {
        toast.success("Referral applied");
      } else {
        console.error(`[Referral] API Error: ${data.error}`);
      }
    } catch (error) {
      console.error("Referral failed:", error);
    }
  };

  return (
    <SupabaseContext.Provider value={{ 
      address, 
      profile, 
      stats, 
      loading, 
      updatePoints, 
      purchasePass, 
      verifyPurchase,
      withdrawBalance,
      claimPrize,
      handleReferral,
      addTransaction,
      isAuthReady,
      tonConnectUI,
      lastPurchaseTime,
      setLastPurchaseTime,
      isConnected,
      refreshProfile,
      treasuryAddress
    }}>
      {children}
    </SupabaseContext.Provider>
  );
}

export function useSupabase() {
  const context = useContext(SupabaseContext);
  if (context === undefined) {
    throw new Error('useSupabase must be used within a SupabaseProvider');
  }
  return context;
}
