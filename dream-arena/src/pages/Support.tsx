import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { triggerHaptic } from '../lib/haptic';
import { useSupabase, getTelegramAuthHeaders } from '../contexts/SupabaseContext';
import { Star, Heart, Send, Check, ArrowLeft, HelpCircle } from 'lucide-react';

declare global {
  interface Window {
    Telegram?: any;
  }
}

export default function Support() {
  const navigate = useNavigate();
  const { address, profile, refreshProfile } = useSupabase();
  const [activeFaq, setActiveFaq] = useState<number | null>(null);

  // Survey states
  const [satisfaction, setSatisfaction] = useState<number>(5);
  const [recommend, setRecommend] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitted, setSubmitted] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Load existing feedback from metadata if any
  useEffect(() => {
    if (profile?.photo_url && profile.photo_url.startsWith('{')) {
      try {
        const meta = JSON.parse(profile.photo_url);
        if (meta.feedback) {
          setSatisfaction(meta.feedback.satisfaction ?? 5);
          setRecommend(meta.feedback.recommend ?? true);
          setSubmitted(true);
        }
      } catch (e) {}
    }
  }, [profile]);

  // Integrate Telegram WebApp BackButton
  useEffect(() => {
    if (window.Telegram && window.Telegram.WebApp) {
      const tg = window.Telegram.WebApp;
      tg.ready();
      
      const backButton = tg.BackButton;
      backButton.show();
      
      const handleBackClick = () => {
        triggerHaptic('light');
        navigate('/profile');
      };
      
      backButton.onClick(handleBackClick);
      
      return () => {
        backButton.offClick(handleBackClick);
        backButton.hide();
      };
    }
  }, [navigate]);

  const toggleFaq = (index: number) => {
    triggerHaptic('light');
    setActiveFaq(activeFaq === index ? null : index);
  };

  const handleFeedbackSubmit = async () => {
    if (!address) {
      alert("Please connect your wallet first.");
      return;
    }

    setSubmitting(true);
    triggerHaptic('medium');

    try {
      const response = await fetch('/api/user/feedback', {
        method: 'POST',
        headers: getTelegramAuthHeaders(),
        body: JSON.stringify({
          address,
          satisfaction,
          recommend
        })
      });

      const data = await response.json();
      if (data.ok) {
        triggerHaptic('heavy');
        setSubmitted(true);
        setToastMessage('THANK YOU! VOTE SUBMITTED!');
        setTimeout(() => setToastMessage(null), 2500);
        if (refreshProfile) {
          await refreshProfile();
        }
      } else {
        throw new Error(data.error || "Failed to submit feedback");
      }
    } catch (e: any) {
      console.error(e);
      alert("Submission failed: " + e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.08,
        delayChildren: 0.05
      }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 25, scale: 0.97 },
    show: { 
      opacity: 1, 
      y: 0, 
      scale: 1,
      transition: { 
        type: "spring", 
        stiffness: 180, 
        damping: 20,
        mass: 0.8
      } 
    }
  };

  return (
    <div className="support-raw-container">
      <style dangerouslySetInnerHTML={{ __html: `
        :root { 
          --main-lime: #ccff66; 
          --bg-dark: #080808; 
        }
        .support-raw-container {
          background-color: var(--bg-dark);
          min-height: 100vh;
          color: #fff;
          font-family: -apple-system, system-ui, sans-serif;
          -webkit-font-smoothing: antialiased;
        }

        .container { 
          padding: calc(env(safe-area-inset-top) + 24px) 20px 40px 20px; 
          display: flex; 
          flex-direction: column; 
          gap: 20px; 
          max-width: 600px; 
          margin: 0 auto; 
        }

        .hero-section { 
          text-align: center; 
          padding: 10px 0; 
        }
        .hero-title { 
          font-size: 26px; 
          font-weight: 900; 
          letter-spacing: -0.3px; 
          margin-bottom: 8px; 
          line-height: 1.2; 
        }
        .hero-sub { 
          font-size: 13px; 
          color: #888; 
          font-weight: 500; 
          letter-spacing: 0px; 
          line-height: 1.4;
        }

        /* کارت چت VIP - فوق لوکس */
        .admin-card {
            background: #111111; 
            border-radius: 25px; 
            padding: 22px;
            display: flex; 
            justify-content: space-between; 
            align-items: center;
            border: 1px solid rgba(255,255,255,0.06);
            text-decoration: none;
            transition: transform 0.2s ease, border-color 0.2s ease;
        }
        .admin-card:active { 
          transform: scale(0.98); 
        }
        .admin-card:hover {
          border-color: #ffffff1a !important;
        }

        .admin-info { 
          display: flex; 
          flex-direction: column;
          align-items: flex-start; 
          gap: 4px; 
        }

        .chat-action { 
            background: #ffffff; 
            color: #000; 
            padding: 10px 18px; 
            border-radius: 14px; 
            font-size: 11px; 
            font-weight: 900; 
            letter-spacing: 0.5px;
            text-transform: uppercase;
        }

        /* بخش FAQ */
        .section-label { 
          font-size: 12px; 
          font-weight: 900; 
          color: #ffffff; 
          letter-spacing: 1.5px; 
          margin-top: 10px; 
          text-transform: uppercase; 
          text-align: left; 
        }
        .faq-container { 
          display: flex; 
          flex-direction: column; 
          gap: 12px; 
        }
        .faq-item { 
          background: #111111; 
          border-radius: 20px; 
          overflow: hidden; 
          border: 1px solid rgba(255,255,255,0.06); 
          transition: border-color 0.2s ease;
        }
        .faq-item:hover {
          border-color: rgba(255, 255, 255, 0.12);
        }
        .faq-question { 
          padding: 18px 20px; 
          display: flex; 
          justify-content: space-between; 
          align-items: center; 
          cursor: pointer; 
          color: #fff; 
          text-align: left; 
          gap: 12px;
        }
        .faq-question span { 
          font-size: 14px; 
          font-weight: 800; 
          letter-spacing: -0.1px; 
          line-height: 1.4;
        }
        .faq-answer { 
          max-height: 0; 
          overflow: hidden; 
          transition: max-height 0.3s cubic-bezier(0.4, 0, 0.2, 1); 
          background: #090909; 
          color: #b3b3b3; 
          font-size: 13px; 
          font-weight: 500; 
          text-align: left; 
        }
        .faq-answer-inner { 
          padding: 0 20px 18px 20px; 
          border-top: 1px solid rgba(255,255,255,0.03); 
          padding-top: 14px; 
        }

        .arrow-circle { 
          width: 28px; 
          height: 28px; 
          border-radius: 50%; 
          background: rgba(255,255,255,0.05); 
          color: #fff; 
          display: flex; 
          align-items: center; 
          justify-content: center; 
          transition: transform 0.2s ease, background 0.2s ease, color 0.2s ease; 
          flex-shrink: 0; 
        }
        .faq-item.active .arrow-circle { 
          transform: rotate(180deg); 
          background: #ffffff; 
          color: #000; 
        }
        .faq-item.active .faq-answer { 
          max-height: 350px; 
        }

        .footer-badge { 
          display: flex; 
          align-items: center; 
          justify-content: center; 
          gap: 8px; 
          margin-top: 20px; 
          opacity: 0.5; 
        }
        .footer-text { 
          font-size: 10px; 
          font-weight: 800; 
          color: #fff; 
          letter-spacing: 1px; 
        }
      `}} />

      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="top-toast-alert fixed top-6 left-1/2 -translate-x-1/2 z-50 bg-white text-black text-[10px] font-black uppercase tracking-wider px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 border-0 whitespace-nowrap max-w-[calc(100vw-32px)]"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="shrink-0"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div 
        className="container"
        variants={containerVariants}
        initial="hidden"
        animate="show"
      >
        {/* Top Header Navigation Bar with Back Button */}
        <motion.div variants={itemVariants} className="w-full flex items-center justify-between mb-1">
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => {
              triggerHaptic('light');
              navigate('/profile');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider cursor-pointer shadow-sm back-btn-pill transition-all"
            title="Back to Profile"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>BACK</span>
          </motion.button>

          <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-white/15 to-white/5 border border-white/20 text-white text-[9px] font-black uppercase tracking-wider shadow-[0_4px_12px_rgba(255,255,255,0.08)] support-badge-pill">
            <HelpCircle className="w-3.5 h-3.5 text-white animate-pulse" />
            <span>FAQ &amp; SUPPORT</span>
          </div>
        </motion.div>

        <motion.div className="hero-section" variants={itemVariants}>
            <div className="hero-title" style={{ fontFamily: 'Inter, sans-serif', fontSize: '26px', fontWeight: '900', letterSpacing: '-0.3px', color: '#fff' }}>Priority Concierge</div>
            <div className="hero-sub" style={{ fontFamily: 'Inter, sans-serif', color: '#888', fontSize: '13px', marginTop: '6px' }}>Direct live assistance for platform members</div>
        </motion.div>

        <motion.a 
          href="https://t.me/dreamsupport" 
          className="admin-card" 
          target="_blank" 
          rel="noopener noreferrer"
          variants={itemVariants}
          onClick={() => triggerHaptic('medium')}
        >
            <div className="admin-info" style={{ display: 'flex', alignItems: 'flex-start' }}>
                <div className="admin-text" style={{ textAlign: 'left' }}>
                    <h3 style={{ fontFamily: 'Inter, sans-serif', fontSize: '16px', fontWeight: '800' }}>Direct support</h3>
                </div>
            </div>
            <div className="chat-action" style={{ fontFamily: 'Inter, sans-serif' }}>OPEN CHAT</div>
        </motion.a>

        <motion.div 
          className="section-label" 
          style={{ textAlign: 'left', fontFamily: 'Inter, sans-serif' }}
          variants={itemVariants}
        >
          Operational Protocols
        </motion.div>

        <div className="faq-container">
            
            <motion.div className={`faq-item ${activeFaq === 0 ? 'active' : ''}`} onClick={() => toggleFaq(0)} variants={itemVariants}>
                <div className="faq-question">
                    <span style={{ fontFamily: 'Inter, sans-serif' }}>How to deposit funds</span>
                    <div className="arrow-circle">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4"><path d="M6 9l6 6 6-6"/></svg>
                    </div>
                </div>
                <div className="faq-answer">
                    <div className="faq-answer-inner" style={{ lineHeight: '1.6', fontFamily: 'Inter, sans-serif' }}>
                        Connect your Web3 wallet securely, navigate to your wallet page, and tap <b>Deposit</b>. The minimum deposit limit is <b>1 Gram</b>. All transactions are securely and instantly processed directly on the blockchain network.
                    </div>
                </div>
            </motion.div>

            <motion.div className={`faq-item ${activeFaq === 1 ? 'active' : ''}`} onClick={() => toggleFaq(1)} variants={itemVariants}>
                <div className="faq-question">
                    <span style={{ fontFamily: 'Inter, sans-serif' }}>How to withdraw funds</span>
                    <div className="arrow-circle">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4"><path d="M6 9l6 6 6-6"/></svg>
                    </div>
                </div>
                <div className="faq-answer">
                    <div className="faq-answer-inner" style={{ lineHeight: '1.6', fontFamily: 'Inter, sans-serif' }}>
                        Withdrawals are processed automatically and completed in 1 to 5 minutes. The minimum withdrawal is <b>1 Gram</b>, with a flat network processing fee of <b>0.1 Gram</b>.
                    </div>
                </div>
            </motion.div>

            <motion.div className={`faq-item ${activeFaq === 2 ? 'active' : ''}`} onClick={() => toggleFaq(2)} variants={itemVariants}>
                <div className="faq-question">
                    <span style={{ fontFamily: 'Inter, sans-serif' }}>How referral commissions work</span>
                    <div className="arrow-circle">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4"><path d="M6 9l6 6 6-6"/></svg>
                    </div>
                </div>
                <div className="faq-answer">
                    <div className="faq-answer-inner" style={{ lineHeight: '1.6', fontFamily: 'Inter, sans-serif' }}>
                        You earn rewards in two ways:<br />
                        1. <b>Milestone Bonus:</b> Receive a <b>one-time 0.4 Gram</b> bonus when a referred friend completes their first 10 matches.<br />
                        2. <b>Lifetime Commission:</b> Get a lifetime <b>1% commission</b> on all match volumes played by your referred network.
                    </div>
                </div>
            </motion.div>

            <motion.div className={`faq-item ${activeFaq === 3 ? 'active' : ''}`} onClick={() => toggleFaq(3)} variants={itemVariants}>
                <div className="faq-question">
                    <span style={{ fontFamily: 'Inter, sans-serif' }}>Match disconnection and refund policy</span>
                    <div className="arrow-circle">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4"><path d="M6 9l6 6 6-6"/></svg>
                    </div>
                </div>
                <div className="faq-answer">
                    <div className="faq-answer-inner" style={{ lineHeight: '1.6', fontFamily: 'Inter, sans-serif' }}>
                        Our match integrity and refund policy protects your funds through two scenarios:<br />
                        1. <b>Pre-Match Cancellation:</b> If a player cancels the match request or disconnects before the official countdown begins, 100% of the wagered amounts are immediately refunded to both players.<br />
                        2. <b>In-Match Disconnection:</b> If a player disconnects during an active match and fails to reconnect within 60 seconds, the disconnected player forfeits and the remaining opponent is declared the winner.
                    </div>
                </div>
            </motion.div>

            <motion.div className={`faq-item ${activeFaq === 4 ? 'active' : ''}`} onClick={() => toggleFaq(4)} variants={itemVariants}>
                <div className="faq-question">
                    <span style={{ fontFamily: 'Inter, sans-serif' }}>Matchmaking and fair play rules</span>
                    <div className="arrow-circle">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4"><path d="M6 9l6 6 6-6"/></svg>
                    </div>
                </div>
                <div className="faq-answer">
                    <div className="faq-answer-inner" style={{ lineHeight: '1.6', fontFamily: 'Inter, sans-serif' }}>
                        Our matchmaker uses your historical game data to pair you strictly with opponents of similar skill levels, guaranteeing a fully transparent, highly competitive, and 100% fair play environment.
                    </div>
                </div>
            </motion.div>

        </div>

        {/* SATISFACTION SURVEY SECTION */}
        {address && (
          <motion.div 
            className="mb-4 bg-[#121211] border border-[#ccff66]/10 rounded-[28px] p-5 text-left"
            variants={itemVariants}
          >
            <div className="flex items-center gap-2 mb-3">
              <Heart className="w-5 h-5 text-[#ff637e] fill-[#ff637e]" />
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-white">Satisfaction Survey</h3>
                <p className="text-[9px] text-white/40 font-bold uppercase tracking-widest">Help us make the game better</p>
              </div>
            </div>

            <div className="space-y-4 mt-4">
              {/* Question 1 */}
              <div>
                <label className="text-[10px] font-black text-white/60 uppercase tracking-wider block mb-2">
                  How satisfied are you with the platform?
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      onClick={() => {
                        triggerHaptic('light');
                        setSatisfaction(star);
                      }}
                      className={`p-2.5 rounded-xl border flex-1 transition-all flex justify-center items-center ${
                        satisfaction >= star 
                          ? 'bg-[#ccff66]/10 border-[#ccff66] text-[#ccff66]' 
                          : 'bg-black/40 border-white/5 text-white/20'
                      }`}
                    >
                      <Star className={`w-4 h-4 ${satisfaction >= star ? 'fill-[#ccff66]' : ''}`} />
                    </button>
                  ))}
                </div>
              </div>

              {/* Question 2 */}
              <div>
                <label className="text-[10px] font-black text-white/60 uppercase tracking-wider block mb-2">
                  Would you recommend this game to others?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      triggerHaptic('light');
                      setRecommend(true);
                    }}
                    className={`py-2 px-3 text-xs font-bold rounded-xl border transition-all ${
                      recommend === true
                        ? 'bg-[#ccff66]/10 border-[#ccff66] text-[#ccff66]'
                        : 'bg-black/40 border-white/5 text-white/40'
                    }`}
                  >
                    YES
                  </button>
                  <button
                    onClick={() => {
                      triggerHaptic('light');
                      setRecommend(false);
                    }}
                    className={`py-2 px-3 text-xs font-bold rounded-xl border transition-all ${
                      recommend === false
                        ? 'bg-rose-500/10 border-rose-500 text-rose-400'
                        : 'bg-black/40 border-white/5 text-white/40'
                    }`}
                  >
                    NO
                  </button>
                </div>
              </div>

              {/* Submit trigger */}
              <button
                onClick={handleFeedbackSubmit}
                disabled={submitting}
                className={`w-full mt-2 font-bold py-3 rounded-xl text-xs tracking-wider uppercase transition-all flex items-center justify-center gap-1.5 ${
                  submitted 
                    ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
                    : 'bg-[#ccff66] text-black hover:opacity-90 active:scale-95'
                }`}
              >
                {submitting ? (
                  <span>sending...</span>
                ) : submitted ? (
                  <>
                    <span>THANKS!</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Submit Feedback</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        )}

        <motion.div className="footer-badge" style={{ marginTop: '30px' }} variants={itemVariants}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" style={{ stroke: '#ffffff' }}></path></svg>
            <span className="footer-text" style={{ fontFamily: 'Inter, sans-serif' }}>SECURE CONNECTION</span>
        </motion.div>
      </motion.div>
    </div>
  );
}
