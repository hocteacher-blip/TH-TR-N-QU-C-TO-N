import React, { useEffect, useState } from 'react';
import { collection, query, where, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Announcement } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { Bell, X, Info, AlertTriangle, CheckCircle, AlertCircle } from 'lucide-react';
import { cn } from '../lib/utils';

export function AnnouncementBanner() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  useEffect(() => {
    const q = query(
      collection(db, 'announcements'),
      where('active', '==', true),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Announcement));
      
      // Filter out dismissed announcements
      const dismissedIds = JSON.parse(localStorage.getItem('dismissed_announcement_ids') || '[]');
      const activeAnns = data.filter(ann => !dismissedIds.includes(ann.id));
      
      setAnnouncements(activeAnns);
    });

    return () => unsubscribe();
  }, []);

  const handleDismiss = (id: string) => {
    const dismissedIds = JSON.parse(localStorage.getItem('dismissed_announcement_ids') || '[]');
    localStorage.setItem('dismissed_announcement_ids', JSON.stringify([...dismissedIds, id]));
    setAnnouncements(prev => prev.filter(ann => ann.id !== id));
  };

  if (announcements.length === 0) return null;

  const config = {
    info: { icon: Info, color: 'bg-blue-600', textColor: 'text-white' },
    warning: { icon: AlertTriangle, color: 'bg-amber-500', textColor: 'text-white' },
    success: { icon: CheckCircle, color: 'bg-emerald-600', textColor: 'text-white' },
    error: { icon: AlertCircle, color: 'bg-red-600', textColor: 'text-white' },
  };

  return (
    <div className="space-y-4 mb-8">
      <AnimatePresence>
        {announcements.map((ann) => {
          const { icon: Icon, color, textColor } = config[ann.type || 'info'];
          return (
            <motion.div
              key={ann.id}
              initial={{ height: 0, opacity: 0, y: -20 }}
              animate={{ height: 'auto', opacity: 1, y: 0 }}
              exit={{ height: 0, opacity: 0, y: -20 }}
              className={cn("relative overflow-hidden rounded-3xl shadow-lg shadow-slate-200/50", color)}
            >
              <div className="flex items-center justify-between p-4 md:p-6">
                <div className="flex items-center gap-4 flex-1">
                  <div className="p-3 bg-white/20 backdrop-blur rounded-2xl shrink-0">
                    <Icon className={cn("w-6 h-6", textColor)} />
                  </div>
                  <div className={textColor}>
                    <h4 className="font-black text-sm uppercase tracking-widest opacity-80 mb-0.5">{ann.title}</h4>
                    <p className="font-bold text-lg md:text-xl leading-tight">{ann.message}</p>
                  </div>
                </div>
                
                <button 
                  onClick={() => handleDismiss(ann.id)}
                  className="p-2 hover:bg-white/10 rounded-xl transition-colors shrink-0 ml-4"
                >
                  <X className={cn("w-6 h-6", textColor)} />
                </button>
              </div>
              
              {/* Decorative background circle */}
              <div className="absolute -bottom-12 -right-12 w-48 h-48 bg-white/10 rounded-full blur-3xl pointer-events-none" />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
