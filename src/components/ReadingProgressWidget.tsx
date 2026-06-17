import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, CartesianGrid
} from 'recharts';
import { 
  BookOpen, Clock, Calendar, Plus, ChevronRight, NotebookText, 
  Sparkles, Flame, Check, Loader2, ArrowRight, BookMarked, History
} from 'lucide-react';
import { useAuth } from '../App';
import { db } from '../lib/firebase';
import { 
  collection, query, where, onSnapshot, addDoc, doc, updateDoc, increment
} from 'firebase/firestore';
import { ReadingLog } from '../types';

interface DailyHabitData {
  dayName: string; // e.g., "Thứ 2", "15/06"
  dateKey: string; // "YYYY-MM-DD"
  pages: number;
  minutes: number;
}

export function ReadingProgressWidget() {
  const { profile } = useAuth();
  const [metric, setMetric] = useState<'pages' | 'minutes'>('pages');
  const [daysCount, setDaysCount] = useState<7 | 14>(7);
  const [logs, setLogs] = useState<ReadingLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [showLogForm, setShowLogForm] = useState(false);

  // Form State
  const [formBookTitle, setFormBookTitle] = useState('');
  const [formAuthor, setFormAuthor] = useState('');
  const [formPages, setFormPages] = useState('');
  const [formMinutes, setFormMinutes] = useState('');
  const [formReview, setFormReview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState(false);

  // Fetch real-time reading logs for the user
  useEffect(() => {
    if (!profile?.uid) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'readingLogs'),
      where('userId', '==', profile.uid)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const parsedLogs: ReadingLog[] = [];
      snapshot.forEach((doc) => {
        const data = doc.data();
        parsedLogs.push({
          id: doc.id,
          ...data
        } as ReadingLog);
      });
      setLogs(parsedLogs);
      setLoading(false);
    }, (err) => {
      console.error("Error fetching reading logs:", err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [profile?.uid]);

  // Aggregate reading data for the selected period (7 or 14 days)
  const getAggregatedData = (): DailyHabitData[] => {
    const data: DailyHabitData[] = [];
    const today = new Date();

    for (let i = daysCount - 1; i >= 0; i--) {
      const targetDate = new Date();
      targetDate.setDate(today.getDate() - i);
      const dateStringStr = targetDate.toISOString().split('T')[0]; // "YYYY-MM-DD"
      
      const dayOfWeekNum = targetDate.getDay();
      const weekdays = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
      const readableDay = weekdays[dayOfWeekNum];
      const dayLabel = `${readableDay} (${targetDate.getDate()}/${targetDate.getMonth() + 1})`;

      // Sum all approved reading logs for this specific date
      const daysSessions = logs.filter(log => {
        if (!log.timestamp) return false;
        const logDateStr = log.timestamp.split('T')[0];
        return logDateStr === dateStringStr;
      });

      const totalPages = daysSessions.reduce((sum, log) => sum + (Number(log.pagesRead) || 0), 0);
      const totalMinutes = daysSessions.reduce((sum, log) => sum + (Number(log.timeSpent) || 0), 0);

      data.push({
        dayName: dayLabel,
        dateKey: dateStringStr,
        pages: totalPages,
        minutes: totalMinutes
      });
    }
    return data;
  };

  const chartData = getAggregatedData();

  // Helper variables for visual progress metrics
  const totalPagesInPeriod = chartData.reduce((sum, d) => sum + d.pages, 0);
  const totalMinutesInPeriod = chartData.reduce((sum, d) => sum + d.minutes, 0);
  const activeDaysCount = chartData.filter(d => d.pages > 0 || d.minutes > 0).length;
  
  // Custom streak calculator
  const calculateCurrentStreak = () => {
    let streak = 0;
    const datesWithNoNulls: string[] = logs
      .map(log => log.timestamp?.split('T')[0])
      .filter((d): d is string => typeof d === 'string');
    const uniqueDates = Array.from(new Set(datesWithNoNulls));
    const sortedDatesStr: string[] = uniqueDates.sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

    const todayStr = new Date().toISOString().split('T')[0];
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0];

    // Check if user read today or yesterday to proceed
    if (!sortedDatesStr.includes(todayStr) && !sortedDatesStr.includes(yesterdayStr)) {
      return 0;
    }

    let checkDate = sortedDatesStr.includes(todayStr) ? new Date() : new Date(Date.now() - 86400000);
    
    while (true) {
      const checkDateStr = checkDate.toISOString().split('T')[0];
      if (sortedDatesStr.includes(checkDateStr)) {
        streak++;
        checkDate.setDate(checkDate.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  };

  const streak = calculateCurrentStreak();

  const handleCreateReadingLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || submitting) return;

    const pages = parseInt(formPages);
    const minutes = parseInt(formMinutes);

    if (isNaN(pages) || pages <= 0) return;

    setSubmitting(true);

    try {
      const timestamp = new Date().toISOString();
      const logPayload = {
        userId: profile.uid,
        userName: profile.displayName || profile.name || 'Học sinh',
        bookTitle: formBookTitle.trim(),
        author: formAuthor.trim() || 'Chưa rõ',
        pagesRead: pages,
        timeSpent: isNaN(minutes) ? 0 : minutes,
        review: formReview.trim(),
        timestamp,
        status: 'approved'
      };

      // 1. Save reading log
      await addDoc(collection(db, 'readingLogs'), logPayload);

      // 2. Increment reading point directly (+10 pt per log instance)
      const userRef = doc(db, 'users', profile.uid);
      await updateDoc(userRef, {
        readingPoints: increment(10),
        lifetimeBorrowings: increment(1)
      });

      // 3. Log activity
      await addDoc(collection(db, 'logs'), {
        userId: profile.uid,
        userName: profile.displayName || profile.name,
        action: 'Ghi nhật ký đọc sách',
        details: `Đã đọc ${pages} trang của cuốn "${formBookTitle}" (${minutes || 0} phút)`,
        type: 'book',
        timestamp
      });

      // Reset form on success
      setFormBookTitle('');
      setFormAuthor('');
      setFormPages('');
      setFormMinutes('');
      setFormReview('');
      setSuccessMsg(true);
      setTimeout(() => setSuccessMsg(false), 3000);
      setShowLogForm(false);
    } catch (err) {
      console.error("Error creating reading log:", err);
    } finally {
      setSubmitting(false);
    }
  };

  if (profile?.role !== 'student') return null;

  return (
    <div className="bg-white rounded-[40px] border border-slate-100 p-8 shadow-sm relative overflow-hidden flex flex-col h-full font-sans">
      
      {/* Dynamic light accent glow */}
      <div className="absolute top-0 right-0 w-36 h-36 bg-blue-500/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-36 h-36 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* Widget Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 z-10">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 bg-blue-50 border border-blue-100 rounded-2xl flex items-center justify-center shadow-inner shrink-0">
            <BookOpen className="w-6 h-6 text-blue-600" />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900 leading-tight tracking-tight">Nhật Ký Học Tập</h3>
            <p className="text-xs font-bold text-slate-400">Theo dõi thói quen & tần suất đọc sách mỗi ngày</p>
          </div>
        </div>

        {/* Filters and Controls */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {/* Day span toggle */}
          <div className="flex bg-slate-50 border border-slate-100 rounded-2xl p-1 gap-1">
            <button
              onClick={() => setDaysCount(7)}
              className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase transition-all ${
                daysCount === 7 
                  ? 'bg-white shadow-sm text-blue-600' 
                  : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              7 ngày
            </button>
            <button
              onClick={() => setDaysCount(14)}
              className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase transition-all ${
                daysCount === 14 
                  ? 'bg-white shadow-sm text-blue-600' 
                  : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              14 ngày
            </button>
          </div>

          {/* Quick Add log trigger */}
          <button
            onClick={() => setShowLogForm(!showLogForm)}
            className="flex items-center gap-1.5 px-3 py-2 bg-gradient-to-tr from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-2xl text-[11px] font-black uppercase tracking-wider shadow-lg shadow-blue-100 transition-all cursor-pointer hover:scale-105 active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            Ghi nhận
          </button>
        </div>
      </div>

      {/* Grid containing Quick Statistics Panels */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6 z-10">
        <div className="bg-slate-50/50 rounded-2xl p-3 border border-slate-100">
          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Tổng trang</p>
          <div className="flex items-baseline gap-1">
            <span className="text-base font-black text-slate-800">{totalPagesInPeriod}</span>
            <span className="text-[10px] text-slate-400 font-bold">trang</span>
          </div>
        </div>
        <div className="bg-slate-50/50 rounded-2xl p-3 border border-slate-100">
          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Thời gian đọc</p>
          <div className="flex items-baseline gap-1">
            <span className="text-base font-black text-slate-800">{totalMinutesInPeriod}</span>
            <span className="text-[10px] text-slate-400 font-bold">phút</span>
          </div>
        </div>
        <div className="bg-slate-50/50 rounded-2xl p-3 border border-slate-100">
          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Tần suất</p>
          <div className="flex items-baseline gap-1">
            <span className="text-base font-black text-slate-800">{activeDaysCount}</span>
            <span className="text-[10px] text-slate-400 font-bold">/{daysCount} ngày</span>
          </div>
        </div>
        <div className="bg-amber-50/60 rounded-2xl p-3 border border-amber-100 flex items-center justify-between">
          <div>
            <p className="text-[9px] font-black text-amber-600/80 uppercase tracking-widest leading-none mb-1">Chuỗi ngày đọc</p>
            <div className="flex items-baseline gap-1">
              <span className="text-base font-black text-amber-700">{streak}</span>
              <span className="text-[10px] text-amber-500 font-bold">ngày liên hệ</span>
            </div>
          </div>
          <Flame className={`w-5 h-5 shrink-0 ${streak > 0 ? 'text-orange-500 fill-orange-500 animate-pulse' : 'text-slate-300'}`} />
        </div>
      </div>

      {/* Main visual interface area (Form vs Chart switcher) */}
      <div className="flex-1 min-h-[220px] relative">
        <AnimatePresence mode="wait">
          {showLogForm ? (
            /* Pop-up slider inside the widget for immediate log recording */
            <motion.form
              key="log-form"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              onSubmit={handleCreateReadingLog}
              className="bg-slate-50 rounded-3xl p-5 border border-slate-100 space-y-4 relative z-10"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-black uppercase text-blue-900 tracking-wider flex items-center gap-1.5">
                  <NotebookText className="w-4 h-4 text-blue-600" />
                  Ghi chú buổi đọc sách mới
                </span>
                <button
                  type="button"
                  onClick={() => setShowLogForm(false)}
                  className="text-xs font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  Đóng
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Tên tựa sách *</label>
                  <input
                    required
                    type="text"
                    value={formBookTitle}
                    onChange={e => setFormBookTitle(e.target.value)}
                    placeholder="Ví dụ: Đất rừng phương Nam..."
                    className="w-full px-3 py-2 bg-white border border-slate-100 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-100 transition-all text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Tác giả</label>
                  <input
                    type="text"
                    value={formAuthor}
                    onChange={e => setFormAuthor(e.target.value)}
                    placeholder="Đoàn Giỏi..."
                    className="w-full px-3 py-2 bg-white border border-slate-100 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-100 transition-all text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Số trang đã đọc *</label>
                  <input
                    required
                    type="number"
                    min="1"
                    value={formPages}
                    onChange={e => setFormPages(e.target.value)}
                    placeholder="Số trang (ví dụ: 25)"
                    className="w-full px-3 py-2 bg-white border border-slate-100 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-100 transition-all text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Số phút đọc</label>
                  <input
                    type="number"
                    min="1"
                    value={formMinutes}
                    onChange={e => setFormMinutes(e.target.value)}
                    placeholder="Thời gian (ví dụ: 30)"
                    className="w-full px-3 py-2 bg-white border border-slate-100 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-100 transition-all text-slate-800"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Cảm nhận nhanh của bạn</label>
                <input
                  type="text"
                  value={formReview}
                  onChange={e => setFormReview(e.target.value)}
                  placeholder="Sách rất hay, đầy ắp những câu chuyện ý nghĩa..."
                  className="w-full px-3 py-2 bg-white border border-slate-100 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-100 transition-all text-slate-800"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-blue-100 disabled:opacity-50 shrink-0 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Lưu buổi đọc (+10 Điểm)
                  </>
                )}
              </button>
            </motion.form>
          ) : (
            /* Recharts Visual Bar Chart representation of data */
            <motion.div
              key="chart-view"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-full h-full flex flex-col justify-between"
            >
              {/* Unit view toggle buttons */}
              <div className="flex justify-end gap-1 mb-4 z-10">
                <button
                  onClick={() => setMetric('pages')}
                  className={`px-2.5 py-1 rounded-lg text-[9px] font-bold tracking-wider uppercase transition-all ${
                    metric === 'pages' 
                      ? 'bg-blue-50 text-blue-600 border border-blue-100' 
                      : 'bg-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Số trang
                </button>
                <button
                  onClick={() => setMetric('minutes')}
                  className={`px-2.5 py-1 rounded-lg text-[9px] font-bold tracking-wider uppercase transition-all ${
                    metric === 'minutes' 
                      ? 'bg-indigo-50 text-indigo-600 border border-indigo-100' 
                      : 'bg-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Số phút
                </button>
              </div>

              {/* Loader placeholder */}
              {loading ? (
                <div className="flex-1 flex items-center justify-center">
                  <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
                </div>
              ) : chartData.every(d => d.pages === 0 && d.minutes === 0) ? (
                /* Empty habit logs fallback prompt */
                <div className="flex-1 flex flex-col items-center justify-center text-center p-6 bg-slate-50/50 rounded-3xl border border-slate-100">
                  <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mb-3 text-slate-400">
                    <BookMarked className="w-5 h-5 bg-transparent" />
                  </div>
                  <p className="text-xs font-black text-slate-700">Chưa ghi nhận thói quen đọc</p>
                  <p className="text-[10px] text-slate-400 leading-normal max-w-[200px] mt-1">Đọc sách hàng ngày và ghi nhận mốc phát triển học thuật để cập nhật biểu đồ nhé!</p>
                </div>
              ) : (
                /* Native Recharts robust bar chart area */
                <div className="w-full h-[180px] shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis 
                        dataKey="dayName" 
                        stroke="#94a3b8" 
                        fontSize={9} 
                        fontWeight="bold"
                        tickLine={false} 
                        axisLine={false}
                      />
                      <YAxis 
                        stroke="#94a3b8" 
                        fontSize={9} 
                        fontWeight="bold"
                        tickLine={false} 
                        axisLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip
                        cursor={{ fill: '#f8fafc', radius: 8 }}
                        content={({ active, payload }) => {
                          if (active && payload && payload.length) {
                            const dataObj = payload[0].payload as DailyHabitData;
                            return (
                              <div className="bg-slate-900 border border-slate-800 text-white p-3 rounded-2xl shadow-xl text-left font-sans text-xs flex flex-col gap-1 z-50">
                                <span className="font-extrabold text-[10px] text-slate-400 uppercase tracking-wider">{dataObj.dayName}</span>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <div className="w-1.5 h-1.5 bg-blue-500 rounded-full" />
                                  <span className="font-bold">Đã đọc: **{dataObj.pages}** trang</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full" />
                                  <span className="font-bold">Thời gian: **{dataObj.minutes}** phút</span>
                                </div>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                      <Bar 
                        dataKey={metric === 'pages' ? 'pages' : 'minutes'} 
                        radius={[8, 8, 0, 0]} 
                        maxBarSize={28}
                      >
                        {chartData.map((entry, index) => (
                          <Cell 
                            key={`cell-${index}`} 
                            fill={
                              metric === 'pages' 
                                ? (entry.pages > 0 ? '#2563eb' : '#cbd5e1') 
                                : (entry.minutes > 0 ? '#4f46e5' : '#cbd5e1')
                            } 
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Success notification banner */}
      <AnimatePresence>
        {successMsg && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 10 }}
            className="absolute bottom-6 left-6 right-6 z-50 bg-emerald-600 text-white rounded-2xl px-4 py-3 text-xs font-bold shadow-xl flex items-center gap-2"
          >
            <div className="w-5 h-5 bg-white/20 rounded-lg flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5 text-white" />
            </div>
            <span>Đã ghi nhận thói quen thành công! Hệ thống cộng cho bạn +10 Điểm. 🎉</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
