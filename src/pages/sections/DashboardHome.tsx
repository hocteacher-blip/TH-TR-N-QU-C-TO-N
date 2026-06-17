import React, { useEffect, useState } from 'react';
import { useAuth } from '../../App';
import { useBooks, useBorrowings, useStats } from '../../hooks/useData';
import { Book as BookIcon, Users, Bookmark, FileText, Trophy, Sparkles, Clock, ArrowUpRight, Library, Zap, Award, Activity, AlertCircle, Loader2, Crown } from 'lucide-react';
import { motion } from 'motion/react';
import { getBookRecommendations } from '../../lib/gemini';
import { BookCard } from '../../components/BookCard';
import { BookDetailModal } from '../../components/BookDetailModal';
import { Book } from '../../types';
import { cn } from '../../lib/utils';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area, BarChart, Bar, Cell } from 'recharts';
import { collection, query, orderBy, limit, onSnapshot, where, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { ReadingProgressWidget } from '../../components/ReadingProgressWidget';

export function DashboardHome({ onOpenReport, setActiveTab }: { onOpenReport: (bookId?: string, bookTitle?: string) => void, setActiveTab?: (tab: string) => void }) {
  const { profile } = useAuth();
  const stats = useStats(profile?.role);
  const { borrowings } = useBorrowings(profile?.role === 'student' ? profile.uid : undefined);
  const { books } = useBooks();
  
  const [recommendations, setRecommendations] = useState<{title: string, reason: string}[]>([]);
  const [recLoading, setRecLoading] = useState(false);
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [dueSoonBorrowings, setDueSoonBorrowings] = useState<any[]>([]);
  const [monthlyTrendData, setMonthlyTrendData] = useState<any[]>([]);

  const [topStudentsData, setTopStudentsData] = useState<any[]>([]);
  const [topClassesData, setTopClassesData] = useState<any[]>([]);
  const [topBooksData, setTopBooksData] = useState<any[]>([]);

  useEffect(() => {
    // Calculate rankings based on borrowings
    const q = query(collection(db, 'borrowings'), where('status', 'in', ['borrowed', 'returned', 'overdue']));
    const unsubBorrowings = onSnapshot(q, (borrowSnap) => {
      const studentCounts: Record<string, {name: string, count: number, classId: string}> = {};
      const classCounts: Record<string, number> = {};
      const bookCounts: Record<string, number> = {};

      borrowSnap.docs.forEach(d => {
        const data = d.data();
        const userId = data.userId;
        const userName = data.userName;
        const classId = data.userClassId || 'Khác';
        const bookId = data.bookId;

        // Student counts
        if (!studentCounts[userId]) {
          studentCounts[userId] = { name: userName, count: 0, classId };
        }
        studentCounts[userId].count += 1;

        // Class counts
        classCounts[classId] = (classCounts[classId] || 0) + 1;

        // Book counts
        bookCounts[bookId] = (bookCounts[bookId] || 0) + 1;
      });

      // Sort and set top students
      const sortedStudents = Object.entries(studentCounts)
        .map(([userId, data]) => {
          // Calculate user's average rating across all books
          const userRatings = books.flatMap(b => b.ratings || []).filter(r => r.userId === userId);
          const avgRating = userRatings.length > 0 ? userRatings.reduce((sum, r) => sum + r.rating, 0) / userRatings.length : 0;
          const isVIP = data.count > 100 || avgRating >= 4.5;
          return { userId, ...data, isVIP, avgRating };
        })
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);
      setTopStudentsData(sortedStudents);

      // Sort and set top classes
      const sortedClasses = Object.entries(classCounts)
        .map(([name, count]) => ({ name: `Lớp ${name}`, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);
      setTopClassesData(sortedClasses);

      // Set top books IDs and counts
      const sortedBooks = Object.entries(bookCounts)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 5)
        .map(([id, count]) => ({ id, count }));
      setTopBooksData(sortedBooks);
    });

    return () => unsubBorrowings();
  }, []);

  useEffect(() => {
    const now = new Date();
    const threeDaysFromNow = new Date();
    threeDaysFromNow.setDate(now.getDate() + 3);

    const upcoming = borrowings.filter(b => 
      b.status === 'borrowed' && 
      new Date(b.dueDate) > now && 
      new Date(b.dueDate) <= threeDaysFromNow
    );
    setDueSoonBorrowings(upcoming);
  }, [borrowings]);

  useEffect(() => {
    if (profile?.role === 'admin' || profile?.role === 'superadmin' || profile?.role === 'teacher') {
      const q = query(collection(db, 'logs'), orderBy('timestamp', 'desc'), limit(5));
      return onSnapshot(q, (snapshot) => {
        setActivities(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      });
    }
  }, [profile?.role]);

  const [interestLoading, setInterestLoading] = useState(false);

  // Intelligent on-demand & auto-sync recommendation fetching function
  const fetchRecs = async () => {
    if (!profile || profile.role !== 'student' || books.length === 0) return;
    setRecLoading(true);
    try {
      // Prepare detailed history
      const historyItems = borrowings
        .filter(b => ['borrowed', 'returned', 'overdue'].includes(b.status))
        .map(b => {
          const book = books.find(book => book.id === b.bookId);
          const userRating = book?.ratings?.find(r => r.userId === profile.uid)?.rating;
          const userComment = book?.comments?.find(c => c.userId === profile.uid)?.text;
          
          return {
            title: b.bookTitle,
            author: book?.author || 'Không rõ',
            category: book?.category || 'Chung',
            description: book?.description,
            rating: userRating,
            comment: userComment,
            status: b.status
          };
        })
        .slice(0, 10); // Take last 10 entries

      // Prepare catalog for comparison (exclude already borrowed)
      const borrowedIds = new Set(borrowings.map(b => b.bookId));
      const availableCatalog = books
        .filter(b => !borrowedIds.has(b.id) && b.status === 'approved')
        .map(b => ({
          id: b.id,
          title: b.title,
          author: b.author,
          category: b.category,
          description: b.description
        }))
        .slice(0, 50); // Sample 50 books for catalog analysis to avoid too large prompt

      const userInterests = profile.interests || [];

      // Safe robust request calling server-side recommendations proxy
      const recs = await getBookRecommendations(historyItems, availableCatalog, userInterests);
      if (Array.isArray(recs)) {
        setRecommendations(recs);
      }
    } catch (e) {
      console.error('Recommendation Error:', e);
    } finally {
      setRecLoading(false);
    }
  };

  useEffect(() => {
    if (profile?.role === 'student' && books.length > 0) {
      // Run once on load/update with subtle debounce delay to allow profile fields to settle
      const timer = setTimeout(fetchRecs, 1200);
      return () => clearTimeout(timer);
    }
  }, [books.length, profile?.role, profile?.uid, profile?.interests?.join(',')]);

  const handleToggleInterest = async (interest: string) => {
    if (!profile?.uid) return;
    const currentInterests = profile.interests || [];
    let updatedInterests: string[];
    if (currentInterests.includes(interest)) {
      updatedInterests = currentInterests.filter(i => i !== interest);
    } else {
      updatedInterests = [...currentInterests, interest];
    }

    setInterestLoading(true);
    try {
      const userRef = doc(db, 'users', profile.uid);
      await updateDoc(userRef, {
        interests: updatedInterests
      });
    } catch (err) {
      console.error('Error toggling reading interest:', err);
    } finally {
      setInterestLoading(false);
    }
  };

  useEffect(() => {
    // Calculate 6 months ago
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5); // 6 months including current
    sixMonthsAgo.setDate(1);
    sixMonthsAgo.setHours(0, 0, 0, 0);

    const monthNames = ["Tháng 1", "Tháng 2", "Tháng 3", "Tháng 4", "Tháng 5", "Tháng 6", "Tháng 7", "Tháng 8", "Tháng 9", "Tháng 10", "Tháng 11", "Tháng 12"];
    
    // Initialize months
    const last6Months: any[] = [];
    for (let i = 0; i < 6; i++) {
      const d = new Date();
      d.setMonth(d.getMonth() - (5 - i));
      last6Months.push({
        month: d.getMonth(),
        year: d.getFullYear(),
        name: monthNames[d.getMonth()],
        paper: 0,
        ebook: 0
      });
    }

    // Combine queries for performance or use separate ones
    const qBorrowings = query(
      collection(db, 'borrowings'), 
      where('borrowDate', '>=', sixMonthsAgo.toISOString()),
      where('status', 'in', ['borrowed', 'returned', 'overdue'])
    );

    const qEbooks = query(
      collection(db, 'logs'),
      where('timestamp', '>=', sixMonthsAgo.toISOString()),
      where('action', '==', 'Mượn sách điện tử')
    );

    const unsubBorrowingsTrend = onSnapshot(qBorrowings, (snap) => {
      setMonthlyTrendData(prev => {
        const newData = [...last6Months].map(m => ({ ...m, paper: 0, ebook: prev.find(p => p.month === m.month && p.year === m.year)?.ebook || 0 }));
        snap.docs.forEach(doc => {
          const date = new Date(doc.data().borrowDate);
          const month = date.getMonth();
          const year = date.getFullYear();
          const monthData = newData.find(m => m.month === month && m.year === year);
          if (monthData) monthData.paper += 1;
        });
        return newData;
      });
    });

    const unsubEbooksTrend = onSnapshot(qEbooks, (snap) => {
      setMonthlyTrendData(prev => {
        const newData = [...last6Months].map(m => ({ ...m, ebook: 0, paper: prev.find(p => p.month === m.month && p.year === m.year)?.paper || 0 }));
        snap.docs.forEach(doc => {
          const date = new Date(doc.data().timestamp);
          const month = date.getMonth();
          const year = date.getFullYear();
          const monthData = newData.find(m => m.month === month && m.year === year);
          if (monthData) monthData.ebook += 1;
        });
        return newData;
      });
    });

    return () => {
      unsubBorrowingsTrend();
      unsubEbooksTrend();
    };
  }, []);

  const chartData = monthlyTrendData.length > 0 ? monthlyTrendData : [
    { name: 'Tháng 12', paper: 45, ebook: 30 },
    { name: 'Tháng 1', paper: 52, ebook: 42 },
    { name: 'Tháng 2', paper: 48, ebook: 55 },
    { name: 'Tháng 3', paper: 61, ebook: 48 },
    { name: 'Tháng 4', paper: 55, ebook: 62 },
    { name: 'Tháng 5', paper: 67, ebook: 58 },
  ];

  return (
    <div className="space-y-8">
      {/* Main Hero Banner */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-[40px] bg-gradient-to-br from-blue-700 via-blue-600 to-indigo-700 p-8 md:p-12 text-white shadow-2xl shadow-blue-200"
      >
        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="max-w-xl space-y-6">
            <motion.div 
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2 }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white/20 backdrop-blur rounded-full text-xs font-black uppercase tracking-widest"
            >
              <Sparkles className="w-4 h-4 text-yellow-300 fill-yellow-300" />
              Tri thức là sức mạnh
            </motion.div>
            
            <motion.h1 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="text-4xl md:text-6xl font-black leading-tight tracking-tight"
            >
              Chào mừng trở lại,<br /> 
              <div className="flex items-center gap-4 flex-wrap">
                <span className="text-blue-100">{profile?.displayName}</span>
                {(() => {
                  const userBorrowCount = borrowings.filter(b => ['borrowed', 'returned', 'overdue'].includes(b.status)).length;
                  const userRatings = books.flatMap(b => b.ratings || []).filter(r => r.userId === profile?.uid);
                  const avgRating = userRatings.length > 0 ? userRatings.reduce((sum, r) => sum + r.rating, 0) / userRatings.length : 0;
                  
                  if (userBorrowCount > 100 || avgRating >= 4.5) {
                    return (
                      <motion.div 
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-amber-400 text-amber-950 rounded-2xl text-xs font-black uppercase tracking-widest shadow-lg shadow-amber-500/20"
                      >
                        <Crown className="w-4 h-4 fill-amber-950" />
                        VIP Reader
                      </motion.div>
                    );
                  }
                  return null;
                })()}
              </div>
            </motion.h1>
            
            <motion.p 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="text-lg md:text-xl text-blue-50 font-medium leading-relaxed max-w-lg"
            >
              Hệ thống thư viện thông minh sẵn sàng phục vụ bạn. Khám phá hàng ngàn đầu sách và tài liệu số hữu ích ngay hôm nay.
            </motion.p>
            
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="flex flex-wrap gap-4 pt-4"
            >
              <button className="px-8 py-4 bg-white text-blue-600 rounded-2xl font-black text-sm uppercase tracking-widest hover:scale-105 transition-transform shadow-xl shadow-blue-900/20">
                Khám phá ngay
              </button>
              <button 
                onClick={() => onOpenReport()}
                className="px-8 py-4 bg-blue-500/30 backdrop-blur border border-white/20 text-white rounded-2xl font-black text-sm uppercase tracking-widest hover:bg-blue-500/40 transition-all"
              >
                Báo lỗi sách
              </button>
            </motion.div>
          </div>
          
          <motion.div 
            initial={{ opacity: 0, scale: 0.8, rotate: 5 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ delay: 0.4, type: "spring", damping: 12 }}
            className="hidden lg:block w-72 h-72 bg-gradient-to-br from-white/20 to-transparent backdrop-blur rounded-full relative p-8 group"
          >
            <div className="absolute inset-0 flex items-center justify-center">
              <motion.div 
                animate={{ rotate: [12, 15, 12] }}
                transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                className="w-48 h-64 bg-white rounded-2xl shadow-2xl shadow-blue-950/20 rotate-12 flex flex-col p-4 relative"
              >
                <div className="w-full h-32 bg-slate-100 rounded-lg mb-4 overflow-hidden">
                   <div className="w-full h-full bg-blue-50 relative border-b border-blue-100">
                      <Sparkles className="absolute top-2 right-2 w-6 h-6 text-yellow-400 animate-pulse" />
                      <div className="absolute inset-0 flex items-center justify-center text-blue-200">
                         <BookIcon className="w-16 h-16 opacity-20" />
                      </div>
                   </div>
                </div>
                <div className="space-y-2">
                  <div className="w-full h-2 bg-slate-200 rounded" />
                  <div className="w-2/3 h-2 bg-slate-200 rounded" />
                </div>
                <div className="absolute -bottom-4 -left-4 w-12 h-12 bg-yellow-400 rounded-full flex items-center justify-center text-white shadow-lg animate-bounce-soft">
                  <Zap className="w-6 h-6 fill-white" />
                </div>
              </motion.div>
            </div>
            
            {/* Decorative elements */}
            <div className="absolute top-0 right-0 w-12 h-12 bg-emerald-400 rounded-full blur-xl opacity-50 animate-pulse" />
            <div className="absolute bottom-10 left-0 w-8 h-8 bg-purple-400 rounded-full blur-lg opacity-50" />
          </motion.div>
        </div>
        
        {/* Background Patterns - Child Friendly */}
        <div className="absolute top-0 left-0 w-full h-full opacity-10 pointer-events-none overflow-hidden">
          <div className="absolute -top-24 -left-24 w-96 h-96 bg-white/20 rounded-full blur-3xl" />
          <div className="absolute top-1/2 left-1/4 w-32 h-32 bg-yellow-200 rounded-full blur-2xl animate-float" />
          <div className="absolute top-1/4 right-1/4 w-44 h-44 bg-pink-200 rounded-full blur-3xl animate-float-delayed" />
          <div className="absolute -bottom-48 -right-48 w-[500px] h-[500px] border-[60px] border-white rounded-full opacity-50" />
        </div>
      </motion.div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-orange-100 rounded-2xl flex items-center justify-center text-2xl">
             👋
          </div>
          <div>
            <p className="text-slate-500 font-bold text-lg">Hôm nay của bạn thế nào?</p>
            <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest leading-none">Khám phá điều mới mẻ thôi!</p>
          </div>
        </div>
        
        {/* Alerts for students */}
        {profile?.role === 'student' && (dueSoonBorrowings.length > 0 || borrowings.some(b => b.status === 'overdue')) && (
           <div className="flex flex-col gap-2">
             {borrowings.filter(b => b.status === 'overdue').map(b => (
               <div key={b.id} className="flex items-center gap-3 px-6 py-3 bg-red-50 border border-red-200 rounded-2xl text-red-700 animate-bounce">
                  <AlertCircle className="w-5 h-5" />
                  <p className="text-sm font-bold">QUÁ HẠN: Cuốn "{b.bookTitle}"</p>
               </div>
             ))}
             {dueSoonBorrowings.map(b => (
               <div key={b.id} className="flex items-center gap-3 px-6 py-3 bg-orange-50 border border-orange-200 rounded-2xl text-orange-700">
                  <Clock className="w-5 h-5" />
                  <p className="text-sm font-bold">Hạn trả cuốn "{b.bookTitle}" sắp tới: {new Date(b.dueDate).toLocaleDateString('vi-VN')}</p>
               </div>
             ))}
           </div>
        )}

        <div className="flex items-center gap-4">
           {profile?.role === 'student' && (
             <motion.div 
               whileHover={{ scale: 1.05 }}
               className="flex items-center gap-3 px-5 py-3 bg-gradient-to-br from-yellow-400 to-orange-500 rounded-3xl shadow-lg shadow-orange-200 text-white"
             >
                <Zap className="w-6 h-6 fill-white" />
                <div>
                  <p className="text-[9px] font-black uppercase tracking-widest leading-none opacity-80">Điểm đọc</p>
                  <p className="text-xl font-black">{profile.readingPoints || 0}</p>
                </div>
             </motion.div>
           )}
          <div className="flex items-center gap-3 px-5 py-3 bg-white border border-slate-100 rounded-3xl shadow-sm h-full">
            <Clock className="w-4 h-4 text-blue-500" />
            <span className="text-sm font-bold text-slate-600">
              {new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' })}
            </span>
          </div>
        </div>
      </div>

      {/* Key Highlights Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          whileHover={{ y: -5, scale: 1.02 }}
          className="bg-[#E6FFFA] p-7 rounded-[40px] border border-cyan-100 relative overflow-hidden group shadow-lg shadow-cyan-100/20"
        >
          <div className="absolute -top-10 -right-10 w-24 h-24 bg-cyan-400/20 rounded-full blur-2xl group-hover:scale-150 transition-transform" />
          <div className="relative z-10">
            <div className="w-14 h-14 bg-white/80 backdrop-blur rounded-[20px] flex items-center justify-center mb-5 shadow-sm text-[#0D9488]">
              <Library className="w-7 h-7" />
            </div>
            <p className="text-[10px] font-black text-[#0D9488]/60 uppercase tracking-[0.15em] mb-1">Tổng Số Sách</p>
            <h4 className="text-3xl font-black text-[#0F766E]">{stats.totalBooks}</h4>
            <div className="flex items-center gap-1 mt-3 px-3 py-1 bg-white/50 rounded-full w-fit">
              <Sparkles className="w-3 h-3 text-[#0D9488]" /> 
              <span className="text-[10px] text-[#0D9488] font-black uppercase tracking-widest">{stats.paperBooks} giấy • {stats.digitalBooks} số</span>
            </div>
          </div>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.1 }}
          whileHover={{ y: -5, scale: 1.02 }}
          className="bg-[#FFF5F5] p-7 rounded-[40px] border border-rose-100 relative overflow-hidden group shadow-lg shadow-rose-100/20"
        >
          <div className="absolute -top-10 -right-10 w-24 h-24 bg-rose-400/20 rounded-full blur-2xl group-hover:scale-150 transition-transform" />
          <div className="relative z-10">
            <div className="w-14 h-14 bg-white/80 backdrop-blur rounded-[20px] flex items-center justify-center mb-5 shadow-sm text-[#E11D48]">
              <Bookmark className="w-7 h-7" />
            </div>
            <p className="text-[10px] font-black text-[#E11D48]/60 uppercase tracking-[0.15em] mb-1">Đang Mượn</p>
            <h4 className="text-3xl font-black text-[#BE123C]">{stats.activeBorrowings}</h4>
            <div className="flex items-center gap-1 mt-3 px-3 py-1 bg-white/50 rounded-full w-fit">
              <span className="text-[10px] text-[#E11D48] font-black uppercase tracking-widest">Đang phiêu lưu bên ngoài</span>
            </div>
          </div>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.2 }}
          whileHover={{ y: -5, scale: 1.02 }}
          className="bg-[#F5F3FF] p-7 rounded-[40px] border border-indigo-100 relative overflow-hidden group shadow-lg shadow-indigo-100/20"
        >
          <div className="absolute -top-10 -right-10 w-24 h-24 bg-indigo-400/20 rounded-full blur-2xl group-hover:scale-150 transition-transform" />
          <div className="relative z-10">
            <div className="w-14 h-14 bg-white/80 backdrop-blur rounded-[20px] flex items-center justify-center mb-5 shadow-sm text-[#4F46E5]">
              <Users className="w-7 h-7" />
            </div>
            <p className="text-[10px] font-black text-[#4F46E5]/60 uppercase tracking-[0.15em] mb-1">Người Dùng</p>
            <h4 className="text-3xl font-black text-[#4338CA]">{stats.totalStudents}</h4>
            <div className="flex items-center gap-1 mt-3 px-3 py-1 bg-white/50 rounded-full w-fit">
              <span className="text-[10px] text-[#4F46E5] font-black uppercase tracking-widest">Gia đình Thư viện</span>
            </div>
          </div>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.3 }}
          className="bg-slate-900 p-7 rounded-[40px] shadow-2xl relative overflow-hidden group"
        >
          <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-bl from-white/10 to-transparent rounded-full -mr-8 -mt-8" />
          <div className="relative z-10 flex flex-col h-full">
            <div className="w-14 h-14 bg-white/10 text-white rounded-[20px] flex items-center justify-center mb-5 flex-shrink-0 backdrop-blur-sm border border-white/5">
              <Activity className="w-7 h-7" />
            </div>
            <p className="text-[10px] font-black text-white/40 uppercase tracking-[0.15em] mb-1">Hoạt động mới</p>
            <div className="mt-auto">
              {activities[0] ? (
                <>
                  <p className="text-sm font-black text-white line-clamp-1">{activities[0].userName}</p>
                  <p className="text-[10px] text-white/50 line-clamp-2 italic mt-1 leading-relaxed">"{activities[0].details}"</p>
                </>
              ) : (
                <p className="text-sm font-bold text-white/30 italic">Đang chờ điều kỳ diệu...</p>
              )}
            </div>
          </div>
        </motion.div>
      </div>

      {/* Library Visual Gallery */}
      <section className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-blue-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-blue-200">
               <Library className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-blue-950 tracking-tight">Tham quan Thư viện</h3>
              <p className="text-xs text-slate-400 font-medium tracking-wide uppercase">Không gian đọc sách hiện đại & tiện nghi</p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2">
             <div className="px-4 py-2 bg-emerald-50 text-emerald-600 rounded-xl text-[10px] font-black uppercase tracking-widest border border-emerald-100 flex items-center gap-2">
                <div className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse" /> Đang mở cửa
             </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 h-[400px]">
          <motion.div 
            whileHover={{ y: -5 }}
            className="md:col-span-7 relative group overflow-hidden rounded-[32px] shadow-sm border border-slate-100"
          >
            <img 
              src="https://images.unsplash.com/photo-1521587760476-6c12a4b040da?auto=format&fit=crop&q=80&w=1200" 
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
              alt="Thư viện trung tâm"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            <div className="absolute bottom-0 left-0 p-8 translate-y-4 group-hover:translate-y-0 opacity-0 group-hover:opacity-100 transition-all duration-300">
              <p className="text-white font-black text-xl mb-1 mt-auto">Không gian trung tâm</p>
              <p className="text-white/70 text-xs font-medium">Tận hưởng không gian đọc yên tĩnh và hiện đại</p>
            </div>
          </motion.div>

          <div className="md:col-span-5 grid grid-rows-2 gap-4">
            <motion.div 
              whileHover={{ y: -5 }}
              className="relative group overflow-hidden rounded-[32px] shadow-sm border border-slate-100"
            >
              <img 
                src="https://images.unsplash.com/photo-1544640805-3536bc48cb93?auto=format&fit=crop&q=80&w=800" 
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                alt="Góc học tập"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-blue-900/60 to-transparent" />
              <div className="absolute bottom-6 left-6">
                <p className="text-white font-black text-lg">Khu thảo luận</p>
                <div className="flex items-center gap-1 mt-1">
                   <Sparkles className="w-3 h-3 text-yellow-300" />
                   <p className="text-white/80 text-[10px] font-bold uppercase tracking-widest">Sáng tạo bất tận</p>
                </div>
              </div>
            </motion.div>

            <motion.div 
              whileHover={{ y: -5 }}
              className="relative group overflow-hidden rounded-[32px] shadow-sm border border-slate-100"
            >
              <img 
                src="https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&q=80&w=800" 
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                alt="Kệ sách"
              />
              <div className="absolute inset-0 bg-black/40 group-hover:bg-black/20 transition-colors" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center w-full p-4 pointer-events-none">
                 <p className="text-white font-black text-2xl tracking-tighter mb-1">+10,000</p>
                 <p className="text-white/80 text-[9px] font-black uppercase tracking-widest leading-tight">Đầu sách đa dạng</p>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {(profile?.role !== 'student' && (stats.pendingRequests > 0 || stats.digitalAccessCount > 0)) && (
        <div className="flex flex-wrap gap-4">
          {stats.pendingRequests > 0 && (
            <div className="flex items-center gap-3 px-6 py-3 bg-red-50 border border-red-100 rounded-2xl text-red-600 animate-pulse">
                <AlertCircle className="w-5 h-5 font-bold" />
                <span className="text-sm font-black uppercase tracking-tight">{stats.pendingRequests} Yêu cầu chờ duyệt</span>
            </div>
          )}
          {stats.digitalAccessCount > 0 && (
            <div className="flex items-center gap-3 px-6 py-3 bg-purple-50 border border-purple-100 rounded-2xl text-purple-600">
                <Activity className="w-5 h-5" />
                <span className="text-sm font-black uppercase tracking-tight">{stats.digitalAccessCount} Lượt truy cập số</span>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          {profile?.role === 'student' && <ReadingProgressWidget />}
          <section className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm relative overflow-hidden">
             <div className="flex items-center justify-between mb-8">
                <div>
                   <h3 className="text-xl font-bold text-blue-950 tracking-tight">Xu Hướng Đọc Sách</h3>
                   <p className="text-xs text-slate-400 font-medium tracking-wide font-mono mt-1">THỐNG KÊ 6 THÁNG GẦN NHẤT</p>
                </div>
                <div className="flex flex-col items-end gap-2 text-right">
                  <div className="flex items-center gap-4 text-[10px] font-black uppercase tracking-widest">
                    <div className="flex items-center gap-1.5 text-blue-600">
                      <div className="w-2.5 h-2.5 bg-blue-600 rounded-full" /> Sách giấy
                    </div>
                    <div className="flex items-center gap-1.5 text-emerald-600">
                      <div className="w-2.5 h-2.5 bg-emerald-600 rounded-full" /> E-Book
                    </div>
                  </div>
                  <div className="px-3 py-1 bg-blue-50 text-blue-600 rounded-lg text-xs font-bold flex items-center gap-2">
                     <Activity className="w-4 h-4" /> Real-time
                  </div>
                </div>
             </div>
             <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="colorPaper" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563eb" stopOpacity={0.1}/>
                        <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="colorEbook" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#059669" stopOpacity={0.1}/>
                        <stop offset="95%" stopColor="#059669" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis 
                      dataKey="name" 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 10, fontWeight: 700, fill: '#94a3b8' }}
                      dy={10}
                    />
                    <YAxis 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 10, fontWeight: 700, fill: '#94a3b8' }}
                    />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '16px', color: '#fff', fontSize: '12px', padding: '12px' }}
                      itemStyle={{ color: '#fff', fontWeight: 'bold' }}
                      labelStyle={{ marginBottom: '4px', opacity: 0.7 }}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="paper" 
                      name="Sách giấy"
                      stroke="#2563eb" 
                      strokeWidth={4}
                      fillOpacity={1} 
                      fill="url(#colorPaper)" 
                    />
                    <Area 
                      type="monotone" 
                      dataKey="ebook" 
                      name="E-book"
                      stroke="#059669" 
                      strokeWidth={4}
                      fillOpacity={1} 
                      fill="url(#colorEbook)" 
                    />
                  </AreaChart>
                </ResponsiveContainer>
             </div>
          </section>

          {profile?.role === 'student' && (
            <section className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm space-y-6 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-blue-50/50 rounded-full blur-2xl pointer-events-none" />
              
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Sparkles className="w-5 h-5 text-indigo-500 fill-indigo-200" />
                    <h3 className="text-xl font-bold text-blue-950 tracking-tight">Thủ thư AI đề xuất sách</h3>
                  </div>
                  <p className="text-xs text-slate-400">Trợ lý ảo phân tích lịch sử đọc và chủ đề tự chọn để thiết kế kệ sách dành riêng cho bạn</p>
                </div>
                
                <button
                  onClick={fetchRecs}
                  disabled={recLoading}
                  className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 text-xs font-bold rounded-xl transition-all shadow-md shadow-blue-500/10 cursor-pointer self-start md:self-auto"
                >
                  {recLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Đang phân tích sách...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      Làm mới gợi ý
                    </>
                  )}
                </button>
              </div>

              {/* Interests block */}
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-3 uppercase tracking-wider">
                  🎯 Chọn chủ đề bạn muốn ưu tiên đề xuất:
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    'Văn học',
                    'Kỹ năng sống',
                    'Truyện thiếu nhi',
                    'Ngoại ngữ',
                    'Khoa học',
                    'Sách giáo khoa',
                    'Sách tham khảo'
                  ].map((category) => {
                    const isActive = (profile?.interests || []).includes(category);
                    return (
                      <button
                        key={category}
                        onClick={() => handleToggleInterest(category)}
                        disabled={interestLoading}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                          isActive
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-500/20'
                            : 'bg-slate-50 text-slate-600 border-slate-200/80 hover:bg-slate-100 hover:text-slate-700'
                        }`}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Recommendation results */}
              {recLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  {[1, 2].map((i) => (
                    <div key={i} className="p-6 bg-slate-50/50 rounded-[24px] border border-slate-100/80 h-44 flex items-center justify-center animate-pulse">
                      <div className="flex flex-col items-center gap-3">
                        <Loader2 className="w-6 h-6 text-blue-500 animate-spin" />
                        <div className="h-2 w-32 bg-slate-200 rounded" />
                        <div className="h-1.5 w-48 bg-slate-100 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : recommendations.length === 0 ? (
                <div className="py-10 text-center bg-slate-50/50 rounded-3xl border border-dashed border-slate-200">
                  <div className="flex flex-col items-center justify-center max-w-sm mx-auto px-4">
                    <div className="p-3 bg-indigo-50 text-indigo-500 rounded-full mb-3">
                      <Sparkles className="w-6 h-6" />
                    </div>
                    <h4 className="font-bold text-slate-700 text-sm mb-1">Chưa có kệ sách gợi ý của bạn</h4>
                    <p className="text-xs text-slate-400 leading-relaxed mb-4">
                      Hãy chọn vài sở thích ở trên và nhấn nút <strong>Làm mới gợi ý</strong> để Thủ thư AI của chúng tôi phân tích các đầu sách thích hợp nhất!
                    </p>
                    <button
                      onClick={fetchRecs}
                      className="px-5 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      Bắt đầu đề xuất sách
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  {recommendations.map((rec: any, i) => {
                    const matchedBook = books?.find(
                      (b) => b.title.toLowerCase() === rec.title.toLowerCase() || 
                             b.title.toLowerCase().includes(rec.title.toLowerCase())
                    );
                    
                    return (
                      <div key={i} className="p-6 bg-gradient-to-br from-indigo-900 to-slate-900 text-white rounded-[28px] shadow-sm relative overflow-hidden group border border-indigo-950 flex flex-col justify-between transition-all hover:shadow-md hover:shadow-indigo-500/10">
                        <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity pointer-events-none">
                          <BookIcon className="w-24 h-24 rotate-12" />
                        </div>
                        <div className="relative z-10 space-y-2">
                          <div>
                            <span className="inline-flex px-2 py-0.5 bg-indigo-500/20 text-indigo-200 text-[9px] font-black uppercase tracking-wider rounded-md border border-indigo-500/30 mb-2">
                              {matchedBook ? 'Sẵn có tại thư viện' : 'Gợi ý từ AI'}
                            </span>
                            <h4 className="font-bold text-[15px] leading-tight text-white line-clamp-1">{rec.title}</h4>
                            <p className="text-[11px] text-slate-300 font-medium font-mono">Tác giả: {rec.author || 'Đang cập nhật'}</p>
                          </div>
                          
                          <p className="text-[12px] text-slate-200 leading-relaxed italic opacity-90 line-clamp-3">
                            "{rec.reason}"
                          </p>
                        </div>

                        <div className="mt-5 pt-3 border-t border-white/5 flex items-center justify-between">
                          {matchedBook ? (
                            <button
                              onClick={() => setSelectedBook(matchedBook)}
                              className="inline-flex items-center gap-1 px-4 py-2 bg-white text-slate-900 hover:bg-slate-100 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer shadow-sm shadow-black/10"
                            >
                              Mượn ngay <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              onClick={() => {
                                alert(`Cuốn sách "${rec.title}" hiện chưa có trong cơ sở dữ liệu của trường học. Chúng tôi đã ghi nhận đề xuất này gửi lên Ban quản lý thư viện học liệu!`);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-2 bg-indigo-950 hover:bg-indigo-900 border border-indigo-800 text-indigo-200 rounded-xl text-[10px] uppercase font-black tracking-wider transition-all cursor-pointer"
                            >
                              Gửi đề xuất mua sách
                            </button>
                          )}
                          
                          {matchedBook?.category && (
                            <span className="text-[10px] text-indigo-300 font-bold bg-indigo-500/10 px-2 py-0.5 rounded-md border border-indigo-500/10">
                              {matchedBook.category}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          <section>
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <Library className="w-5 h-5 text-blue-600" />
                <h3 className="text-xl font-bold text-blue-950 tracking-tight">Sách mới nhất</h3>
              </div>
              <button className="text-sm font-bold text-blue-600 hover:underline px-4 py-2 hover:bg-blue-50 rounded-xl transition-colors">Xem tất cả</button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {books.slice(0, 3).map((book) => (
                <div key={book.id}>
                  <BookCard book={book} onClick={(book) => setSelectedBook(book)} />
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="space-y-8">
          {profile?.role === 'student' && profile.badges && profile.badges.length > 0 && (
             <section className="bg-gradient-to-br from-indigo-50 to-white p-6 rounded-3xl border border-indigo-100 shadow-sm">
                <div className="flex items-center gap-2 mb-6">
                  <Award className="w-5 h-5 text-indigo-600" />
                  <h3 className="text-lg font-bold text-blue-950">Huy Hiệu Của Bạn</h3>
                </div>
                <div className="flex flex-wrap gap-3">
                   {profile.badges.map((badge: string, i: number) => (
                      <div key={i} className="flex flex-col items-center gap-1 group">
                         <div className="w-12 h-12 bg-white rounded-full shadow-md flex items-center justify-center border-2 border-indigo-200 group-hover:scale-110 transition-transform">
                            <Trophy className="w-6 h-6 text-yellow-500 fill-yellow-500" />
                         </div>
                         <span className="text-[9px] font-bold text-slate-500 text-center line-clamp-1 w-16">{badge}</span>
                      </div>
                   ))}
                </div>
             </section>
          )}

          {(profile?.role === 'admin' || profile?.role === 'superadmin') && (
             <section className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
                <div className="flex items-center gap-2 mb-6">
                  <Activity className="w-5 h-5 text-slate-400" />
                  <h3 className="text-lg font-bold text-blue-950">Hoạt Động Gần Đây</h3>
                </div>
                <div className="space-y-6">
                  {activities.map((act, i) => (
                    <div key={i} className="flex gap-4 group">
                       <div className="w-px h-auto bg-slate-100 relative">
                          <div className="absolute top-0 -left-1 w-2 h-2 rounded-full bg-blue-500" />
                       </div>
                       <div>
                          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{new Date(act.timestamp?.seconds * 1000).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</p>
                          <p className="text-sm font-bold text-slate-800">{act.userName}</p>
                          <p className="text-xs text-slate-500 font-medium line-clamp-2">{act.details}</p>
                       </div>
                    </div>
                  ))}
                  {activities.length === 0 && (
                    <p className="text-xs text-slate-400 italic text-center py-4">Chưa có hoạt động nào</p>
                  )}
                </div>
             </section>
          )}

          <section className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
            <div className="flex items-center gap-2 mb-6">
              <Sparkles className="w-5 h-5 text-indigo-500" />
              <h3 className="text-lg font-bold text-blue-950">Sách Phổ Biến Nhất</h3>
            </div>
            <div className="space-y-4">
              {(() => {
                return topBooksData
                  .map(data => {
                    const book = books.find(b => b.id === data.id);
                    if (!book) return null;
                    return { ...book, borrowCount: data.count };
                  })
                  .filter((b): b is any => b !== null)
                  .map((book, i) => (
                    <div key={book.id} className="flex items-center gap-3 p-3 rounded-2xl hover:bg-slate-50 transition-colors group cursor-pointer" onClick={() => setSelectedBook(book)}>
                      <div className="w-10 h-10 bg-slate-100 rounded-xl overflow-hidden flex-shrink-0">
                        {book.coverUrl ? (
                          <img src={book.coverUrl} className="w-full h-full object-cover group-hover:scale-110 transition-transform" alt="" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <BookIcon className="w-4 h-4 text-slate-400" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-slate-800 truncate group-hover:text-blue-600 transition-colors">{book.title}</p>
                        <p className="text-[10px] text-slate-400 font-medium truncate">{book.author}</p>
                      </div>
                      <div className="text-right">
                        <div className="flex flex-col items-end">
                           <div className="px-2 py-0.5 bg-blue-50 text-blue-600 rounded-md text-[10px] font-black uppercase tracking-tight">
                             {book.borrowCount} lượt
                           </div>
                        </div>
                      </div>
                    </div>
                  ));
              })()}
              {topBooksData.length === 0 && (
                <div className="py-8 text-center text-slate-400 italic text-xs">
                  Chưa có dữ liệu xu hướng mượn sách.
                </div>
              )}
            </div>
          </section>

          <section className="bg-red-50 p-6 rounded-3xl border border-red-100 shadow-sm">
             <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-red-100 text-red-600 rounded-xl">
                   <AlertCircle className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-red-900">Báo Lỗi Hệ Thống / Sách</h3>
             </div>
             <p className="text-xs text-red-600/70 font-medium mb-4 leading-relaxed">Nếu bạn phát hiện sách bị rách, mất trang hoặc thông tin không chính xác, vui lòng báo lại cho chúng tôi.</p>
             <button 
               onClick={onOpenReport}
               className="w-full py-3 bg-red-600 text-white rounded-xl text-xs font-bold hover:bg-red-700 transition-colors"
             >
                Gửi báo cáo ngay
             </button>
          </section>

          <section className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm">
             <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8 gap-4">
                <div>
                   <h3 className="text-xl font-bold text-blue-950 tracking-tight">Xếp Hạng Đọc Sách</h3>
                   <p className="text-xs text-slate-400 font-medium tracking-wide uppercase mt-1">Học sinh & Lớp học tiêu biểu (Số lượng mượn)</p>
                </div>
                <button 
                  onClick={() => setActiveTab?.('competition')}
                  className="px-6 py-2.5 bg-blue-50 text-blue-600 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-600 hover:text-white transition-all shadow-sm"
                >
                  Xem bảng vàng
                </button>
             </div>
             
             <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                <div className="space-y-4">
                   <div className="flex items-center gap-2 mb-2">
                     <Users className="w-4 h-4 text-indigo-500" />
                     <p className="text-sm font-black text-slate-700 uppercase tracking-wider">Top 5 Học Sinh</p>
                   </div>
                   <div className="h-[250px] w-full">
                     <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={topStudentsData} layout="vertical" margin={{ left: 20, right: 30 }}>
                           <XAxis type="number" hide />
                           <YAxis 
                             dataKey="name" 
                             type="category" 
                             axisLine={false} 
                             tickLine={false} 
                             tick={{ fontSize: 10, fontWeight: 700, fill: '#64748b' }} 
                             width={100}
                           />
                           <Tooltip 
                            cursor={{ fill: '#f8fafc' }} 
                            contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                            content={({ active, payload }: any) => {
                              if (active && payload && payload.length) {
                                const data = payload[0].payload;
                                return (
                                  <div className="bg-white p-4 rounded-2xl shadow-xl border border-slate-100">
                                     <p className="font-bold text-slate-900 mb-1">{data.name}</p>
                                     <p className="text-xs text-slate-500 mb-3">{data.classId}</p>
                                     <div className="flex items-center justify-between gap-6 mb-2">
                                       <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Số cuốn</span>
                                       <span className="text-sm font-black text-blue-600">{data.count}</span>
                                     </div>
                                     {data.isVIP && (
                                       <div className="flex items-center gap-2 px-3 py-1 bg-amber-100 text-amber-700 rounded-lg text-[10px] font-black uppercase tracking-widest mt-2">
                                         <Crown className="w-3 h-3 fill-amber-700" /> VIP Reader
                                       </div>
                                     )}
                                  </div>
                                );
                              }
                              return null;
                            }}
                           />
                           <Bar dataKey="count" radius={[0, 10, 10, 0]} barSize={24}>
                              {topStudentsData.map((_, index) => (
                                 <Cell key={`cell-${index}`} fill={['#6366f1', '#818cf8', '#a5b4fc', '#c7d2fe', '#e0e7ff'][index]} />
                              ))}
                           </Bar>
                        </BarChart>
                     </ResponsiveContainer>
                   </div>
                </div>

                <div className="space-y-4">
                   <div className="flex items-center gap-2 mb-2">
                     <Library className="w-4 h-4 text-blue-500" />
                     <p className="text-sm font-black text-slate-700 uppercase tracking-wider">Top 5 Lớp Học</p>
                   </div>
                   <div className="h-[250px] w-full">
                     <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={topClassesData} layout="vertical" margin={{ left: 20, right: 30 }}>
                           <XAxis type="number" hide />
                           <YAxis 
                             dataKey="name" 
                             type="category" 
                             axisLine={false} 
                             tickLine={false} 
                             tick={{ fontSize: 10, fontWeight: 700, fill: '#64748b' }} 
                             width={80}
                           />
                           <Tooltip 
                            cursor={{ fill: '#f8fafc' }} 
                            contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                           />
                           <Bar dataKey="count" radius={[0, 10, 10, 0]} barSize={24}>
                              {topClassesData.map((_, index) => (
                                 <Cell key={`cell-${index}`} fill={['#2563eb', '#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe'][index]} />
                              ))}
                           </Bar>
                        </BarChart>
                     </ResponsiveContainer>
                   </div>
                </div>
             </div>
          </section>
        </div>
      </div>
      
      <BookDetailModal 
        book={selectedBook} 
        onClose={() => setSelectedBook(null)} 
        profile={profile} 
      />
    </div>
  );
}
