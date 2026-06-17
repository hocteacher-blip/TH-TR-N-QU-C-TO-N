import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Trophy, Star, Medal, Award, Flame, Sparkles, X, Heart, ShieldAlert, Sparkle } from 'lucide-react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';

interface BadgeCelebrationModalProps {
  badgeName: string | null;
  onClose: () => void;
}

interface ConfettiPiece {
  id: number;
  x: number;
  y: number;
  color: string;
  angle: number;
  scale: number;
  delay: number;
}

export function BadgeCelebrationModal({ badgeName, onClose }: BadgeCelebrationModalProps) {
  const [badgeDetails, setBadgeDetails] = useState<{
    name: string;
    description: string;
    color: string;
    iconName: string;
    pointsRequired?: number;
  } | null>(null);

  const [confetti, setConfetti] = useState<ConfettiPiece[]>([]);

  // Query badge information to display customized detail, with gold fallback
  useEffect(() => {
    if (!badgeName) {
      setBadgeDetails(null);
      return;
    }

    const fetchBadge = async () => {
      try {
        const q = query(collection(db, 'badges'), where('name', '==', badgeName));
        const snap = await getDocs(q);
        if (!snap.empty) {
          const data = snap.docs[0].data();
          setBadgeDetails({
            name: badgeName,
            description: data.description || 'Thành tích học thuật xuất sắc tại Thư viện trường học!',
            color: data.color || '#f59e0b',
            iconName: data.iconName || 'Trophy',
            pointsRequired: data.pointsRequired
          });
        } else {
          // Default fallbacks for common standard badges
          setBadgeDetails({
            name: badgeName,
            description: 'Chúc mừng bạn đọc đã nỗ lực không ngừng để vươn tới cột mốc tri thức mới!',
            color: '#3b82f6', // indigo/blue fallback
            iconName: 'Trophy'
          });
        }
      } catch (err) {
        console.error('Error fetching badge details:', err);
        setBadgeDetails({
          name: badgeName,
          description: 'Huy hiệu tri thức danh giá được trao bởi Ban quản lý Thư viện số.',
          color: '#eab308',
          iconName: 'Award'
        });
      }
    };

    fetchBadge();

    // Trigger lovely custom confetti sprays
    const colors = ['#f59e0b', '#3b82f6', '#10b981', '#ec4899', '#8b5cf6', '#ef4444', '#f59e0b'];
    const generatedConfetti: ConfettiPiece[] = Array.from({ length: 80 }).map((_, i) => {
      const angle = Math.random() * Math.PI * 2;
      const distance = 80 + Math.random() * 220;
      return {
        id: i,
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance - 20, // slightly offset y towards center
        color: colors[Math.floor(Math.random() * colors.length)],
        angle: Math.random() * 360,
        scale: 0.4 + Math.random() * 0.7,
        delay: Math.random() * 0.25
      };
    });
    setConfetti(generatedConfetti);

  }, [badgeName]);

  if (!badgeName) return null;

  // Dynamically select correct badge icon based on criteria name
  const renderBadgeIcon = (iconName: string, color: string) => {
    const props = { className: "w-14 h-14 text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.15)]" };
    switch (iconName) {
      case 'Star':
        return <Star {...props} fill="currentColor" />;
      case 'Medal':
        return <Medal {...props} />;
      case 'Flame':
        return <Flame {...props} fill="currentColor" />;
      case 'Award':
        return <Award {...props} />;
      default:
        return <Trophy {...props} fill="currentColor" />;
    }
  };

  const themeColor = badgeDetails?.color || '#ebaf1d';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[999] flex items-center justify-center p-4 overflow-hidden">
        {/* Backdrop overlay with heavy blur and slight darkening */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-slate-950/70 backdrop-blur-md cursor-pointer"
        />

        {/* Dynamic Confetti explosion particles spraying from center radiating outward */}
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          {confetti.map((piece) => (
            <motion.div
              key={piece.id}
              initial={{ x: 0, y: i => i % 2 === 0 ? 100 : 0, scale: 0, opacity: 1, rotate: 0 }}
              animate={{ 
                x: piece.x, 
                y: piece.y, 
                scale: piece.scale, 
                opacity: [1, 1, 0.8, 0], 
                rotate: piece.angle + 360 
              }}
              transition={{ 
                duration: 1.8, 
                ease: "easeOut",
                delay: piece.delay 
              }}
              style={{
                backgroundColor: piece.color,
                borderRadius: piece.id % 3 === 0 ? '50%' : piece.id % 3 === 1 ? '0%' : '50% 20% 50% 20%',
                width: piece.id % 2 === 0 ? '12px' : '8px',
                height: piece.id % 2 === 0 ? '12px' : '16px',
              }}
            />
          ))}
        </div>

        {/* Floating shining sparkles background rays */}
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 25, ease: "linear" }}
            className="w-[600px] h-[600px] opacity-[0.22] blur-sm mix-blend-screen pointer-events-none"
            style={{
              backgroundImage: `repeating-conic-gradient(from 0deg, ${themeColor} 0deg 15deg, transparent 15deg 30deg)`
            }}
          />
        </div>

        {/* Main Achievement Celebration Box */}
        <motion.div
          initial={{ scale: 0.3, rotate: -45, y: 150, opacity: 0 }}
          animate={{ 
            scale: [0.3, 1.08, 1], 
            rotate: [45, -12, 5, -2, 0], 
            y: 0, 
            opacity: 1 
          }}
          exit={{ scale: 0.8, y: 50, opacity: 0 }}
          transition={{ 
            type: "spring", 
            damping: 15, 
            stiffness: 110,
            duration: 0.85
          }}
          className="relative max-w-md w-full bg-white rounded-[44px] shadow-[0_30px_70px_rgba(0,0,0,0.5)] border border-slate-100 overflow-hidden p-8 text-center flex flex-col items-center select-none"
        >
          {/* Top closing button */}
          <button
            onClick={onClose}
            className="absolute top-6 right-6 p-2 rounded-2xl bg-slate-50 hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors focus:ring-2 focus:ring-slate-100"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Sparkles decorations in corner */}
          <div className="absolute top-10 left-10 pointer-events-none opacity-40">
            <Sparkles className="w-6 h-6 text-yellow-500 animate-pulse" />
          </div>

          <div className="absolute bottom-12 right-8 pointer-events-none opacity-40">
            <Sparkle className="w-7 h-7 text-indigo-500 animate-bounce" />
          </div>

          {/* Subheading: ACHIEVEMENT UNLOCKED */}
          <motion.p 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="text-[11px] font-black tracking-[0.25em] text-amber-500 uppercase mb-4 flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4 fill-amber-400 text-amber-400" />
            THÀNH TÍCH ĐÃ MỞ KHÓA
          </motion.p>

          {/* Large Badge Shield Wrapper */}
          <div className="relative mb-6">
            {/* Pulsing ring circles trailing */}
            <motion.div 
              animate={{ scale: [1, 1.25, 1], opacity: [0.6, 0.15, 0.6] }}
              transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
              className="absolute -inset-4 rounded-full blur-xl opacity-30 pointer-events-none"
              style={{ backgroundColor: themeColor }}
            />

            {/* Main Outer Badge Crest with pop rotate */}
            <motion.div
              animate={{ rotate: [0, -8, 8, -5, 5, 0] }}
              transition={{ delay: 0.5, duration: 1.5, repeat: Infinity, repeatDelay: 4 }}
              className="w-28 h-28 rounded-[38px] flex items-center justify-center shadow-lg relative z-20 overflow-hidden transform"
              style={{ backgroundColor: themeColor }}
            >
              {/* Inner shiny glow */}
              <div className="absolute -top-12 -left-12 w-24 h-24 bg-white/20 rounded-full blur-xl pointer-events-none" />
              <div className="absolute inset-2 border-2 border-white/30 rounded-[30px]" />
              
              {badgeDetails && renderBadgeIcon(badgeDetails.iconName, themeColor)}
            </motion.div>
          </div>

          {/* Badge Name & Celebrations */}
          {badgeDetails ? (
            <div className="space-y-4">
              <motion.h2 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.4 }}
                className="text-2xl font-black text-slate-900 tracking-tight leading-tight px-4"
              >
                {badgeDetails.name}
              </motion.h2>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.55 }}
                className="px-6 py-4 bg-slate-50 rounded-[28px] border border-slate-100"
              >
                <p className="text-xs font-bold text-slate-600 leading-relaxed">
                  {badgeDetails.description}
                </p>
                
                {badgeDetails.pointsRequired ? (
                  <span className="inline-flex items-center gap-1 mt-3 px-3 py-1 bg-yellow-50 border border-yellow-200 text-yellow-700 rounded-full text-[10px] font-black tracking-wider uppercase">
                    ⭐ Đạt từ {badgeDetails.pointsRequired} Reading Points
                  </span>
                ) : null}
              </motion.div>
            </div>
          ) : (
            <div className="w-48 h-20 bg-slate-100 animate-pulse rounded-2xl" />
          )}

          {/* Congratulations note */}
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.7 }}
            className="mt-8 w-full flex flex-col gap-3 relative z-10"
          >
            <p className="text-[11px] font-medium text-slate-400">
              Hãy tiếp tục nuôi dưỡng đam mê và nâng cao tầm vóc tri thức cùng Thư viện trường học!
            </p>

            <button
              onClick={onClose}
              className="w-full py-4 bg-gradient-to-tr from-slate-900 to-slate-800 hover:from-slate-800 hover:to-slate-700 text-white rounded-3xl font-black text-xs tracking-wider uppercase shadow-xl hover:shadow-2xl hover:scale-[1.02] active:scale-[0.98] transition-all duration-300"
            >
              Tuyệt vời, Cảm ơn!
            </button>
          </motion.div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
