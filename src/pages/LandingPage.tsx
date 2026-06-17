import React, { useEffect, useState } from 'react';
import { useAuth } from '../App';
import { motion, AnimatePresence } from 'motion/react';
import { Book, Shield, Zap, TrendingUp, Search, Image as ImageIcon, QrCode, ArrowRight, Sparkles, Star, Library, LogIn, X, Loader2, MapPin, Tag, GraduationCap, Clock } from 'lucide-react';
import { db } from '../lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { Book as BookType } from '../types';

export function LandingPage() {
  const { signIn } = useAuth();
  const [previewBook, setPreviewBook] = useState<BookType | null>(null);
  const [loadingBook, setLoadingBook] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const bookId = params.get('bookId');
    if (bookId) {
      fetchBook(bookId);
    }
  }, []);

  const fetchBook = async (id: string) => {
    setLoadingBook(true);
    try {
      const docSnap = await getDoc(doc(db, 'books', id));
      if (docSnap.exists()) {
        setPreviewBook({ id: docSnap.id, ...docSnap.data() } as BookType);
      }
    } catch (err) {
      console.error("Error fetching preview book:", err);
    } finally {
      setLoadingBook(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fafbfc] selection:bg-indigo-100 selection:text-indigo-900 relative overflow-hidden flex flex-col font-sans">
      <AnimatePresence>
        {previewBook && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPreviewBook(null)}
              className="absolute inset-0 bg-blue-950/40 backdrop-blur-md" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-sm bg-white rounded-[40px] shadow-2xl overflow-hidden text-center"
            >
              <div className="relative aspect-[3/4] bg-slate-100">
                {previewBook.coverUrl ? (
                  <img src={previewBook.coverUrl} className="w-full h-full object-cover" alt={previewBook.title} />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-slate-300">
                    <Book className="w-16 h-16 opacity-20" />
                  </div>
                )}
                <button 
                  onClick={() => setPreviewBook(null)}
                  className="absolute top-4 right-4 p-3 bg-white/90 backdrop-blur shadow-xl rounded-2xl text-slate-400 hover:text-slate-600 transition-colors"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
              <div className="p-8">
                <div className="flex justify-center gap-2 mb-4">
                  <span className="px-3 py-1 bg-blue-50 text-blue-600 rounded-lg text-[10px] font-black uppercase tracking-widest">{previewBook.category}</span>
                  {previewBook.ageGroup && (
                    <span className="px-3 py-1 bg-emerald-50 text-emerald-600 rounded-lg text-[10px] font-black uppercase tracking-widest">{previewBook.ageGroup}</span>
                  )}
                </div>
                <h3 className="text-xl font-black text-blue-950 mb-1">{previewBook.title}</h3>
                <p className="text-sm font-bold text-slate-500 mb-6">{previewBook.author}</p>
                
                <div className="bg-slate-50 p-4 rounded-3xl mb-8 space-y-3">
                   <div className="flex items-center gap-2 text-slate-500">
                      <MapPin className="w-4 h-4" />
                      <span className="text-xs font-bold">Vị trí: {previewBook.location || 'N/A'}</span>
                   </div>
                   <div className="flex items-center gap-2 text-slate-500">
                      <Clock className="w-4 h-4" />
                      <span className="text-xs font-bold">Trạng thái: {previewBook.available > 0 ? 'Sẵn sàng' : 'Hết sách'}</span>
                   </div>
                </div>

                <button 
                  onClick={signIn}
                  className="w-full py-4 bg-blue-600 text-white rounded-2xl font-black uppercase tracking-widest shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all flex items-center justify-center gap-2 text-[11px]"
                >
                  <LogIn className="w-4 h-4" /> Đăng nhập để mượn sách
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {loadingBook && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-white/80 backdrop-blur-sm">
             <div className="flex flex-col items-center gap-4">
               <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
               <p className="text-sm font-bold text-slate-600">Đang tải thông tin sách...</p>
             </div>
          </div>
        )}
      </AnimatePresence>
      {/* Dynamic Background Elements */}
      <div className="absolute top-[-20%] left-[-10%] w-[60%] aspect-square bg-gradient-to-br from-blue-100/40 to-transparent rounded-full blur-[120px] opacity-60 -z-10 animate-pulse-slow" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[60%] aspect-square bg-gradient-to-tl from-indigo-100/40 to-transparent rounded-full blur-[120px] opacity-60 -z-10" />
      <div className="absolute top-[20%] right-[10%] w-[15%] aspect-square bg-blue-50/50 rounded-full blur-[60px] -z-10 animate-float" />
      
      {/* Decorative Grid */}
      <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-[0.03] pointer-events-none -z-10" />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:40px_40px] -z-20" />

      {/* Navigation Bar (Floating) */}
      <nav className="fixed top-6 left-0 right-0 z-50 px-6">
        <div className="max-w-7xl mx-auto flex items-center justify-between px-6 py-3 glass rounded-full shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-200">
              <Library className="w-5 h-5 text-white" />
            </div>
            <span className="font-display font-bold text-lg tracking-tight text-slate-900">
              Trần Quốc Toản <span className="text-slate-400 font-medium">Digital</span>
            </span>
          </div>
          
          <div className="hidden md:flex items-center gap-8 text-sm font-semibold text-slate-500">
            <a href="#" className="hover:text-indigo-600 transition-colors">Tài liệu</a>
            <a href="#" className="hover:text-indigo-600 transition-colors">Tin tức</a>
            <a href="#" className="hover:text-indigo-600 transition-colors">Thi đua</a>
          </div>

          <button 
            onClick={signIn}
            className="px-6 py-2 bg-indigo-600 text-white rounded-full text-sm font-bold shadow-md shadow-indigo-100 hover:bg-slate-900 transition-all active:scale-95"
          >
            Vào thư viện
          </button>
        </div>
      </nav>

      {/* Main Hero Section */}
      <main className="flex-1 flex flex-col items-center justify-center pt-32 pb-20 px-6 relative">
        <motion.div 
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-5xl mx-auto text-center"
        >
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-indigo-50/80 border border-indigo-100/50 text-indigo-700 rounded-full text-[10px] font-black uppercase tracking-[0.2em] mb-10">
            <Sparkles className="w-3 h-3 animate-pulse" /> Nền tảng học tập thế hệ mới
          </div>

          <h1 className="text-6xl md:text-8xl font-display font-black text-slate-950 mb-8 tracking-tighter leading-[0.9] drop-shadow-sm">
            Khai phá tri thức <br />
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-500">
              Thư viện thông minh
            </span>
          </h1>

          <p className="text-xl md:text-2xl text-slate-500 mb-12 max-w-2xl mx-auto leading-tight font-medium">
            Tận dụng sức mạnh AI và mã hóa QR để biến việc đọc sách trở nên <span className="text-slate-900">đơn giản, mượt mà và trực quan</span> hơn bao giờ hết.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-24">
            <motion.button
              whileHover={{ scale: 1.02, y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={signIn}
              className="group relative px-10 py-5 bg-slate-950 text-white rounded-[2rem] font-bold overflow-hidden shadow-2xl shadow-slate-200 transition-all"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-indigo-600 to-blue-600 opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="relative flex items-center gap-3">
                <LogIn className="w-5 h-5 mr-1" />
                Đăng nhập bằng Google
                <ArrowRight className="w-4 h-4 translate-x-0 group-hover:translate-x-1 transition-transform" />
              </div>
            </motion.button>
            
            <button className="px-10 py-5 bg-white text-slate-900 border border-slate-200 rounded-[2rem] font-bold flex items-center gap-3 hover:bg-slate-50 transition-all shadow-sm active:scale-95">
              Khám phá kho sách
              <Search className="w-5 h-5 text-slate-400" />
            </button>
          </div>

          {/* Social Proof / Stats */}
          <div className="flex items-center justify-center gap-12 mb-24 opacity-60 grayscale hover:grayscale-0 transition-all">
            <div className="flex flex-col items-center">
              <span className="text-2xl font-black text-slate-900">5000+</span>
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Đầu sách</span>
            </div>
            <div className="w-[1px] h-8 bg-slate-200 hidden sm:block" />
            <div className="flex flex-col items-center">
              <span className="text-2xl font-black text-slate-900">1200+</span>
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Bạn đọc</span>
            </div>
            <div className="w-[1px] h-8 bg-slate-200 hidden sm:block" />
            <div className="flex flex-col items-center">
              <span className="text-2xl font-black text-slate-900">15m+</span>
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Thời gian đọc</span>
            </div>
          </div>

          {/* Bento Grid Features */}
          <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-3 gap-6 text-left auto-rows-[160px] md:auto-rows-[180px]">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="md:col-span-2 lg:col-span-1 p-8 bg-white border border-slate-100 rounded-[2.5rem] shadow-sm hover:shadow-xl transition-all group flex flex-col justify-end"
            >
              <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mb-6 ring-4 ring-indigo-50 group-hover:bg-indigo-600 group-hover:text-white transition-all">
                <QrCode className="w-6 h-6" />
              </div>
              <h3 className="font-display font-bold text-xl text-slate-950 mb-2">Mượn trả QR</h3>
              <p className="text-sm text-slate-400 font-medium leading-relaxed">Mượn sách chỉ trong 3 giây. Không thẻ giấy, không chờ đợi.</p>
            </motion.div>

            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="md:col-span-2 row-span-2 p-8 bg-gradient-to-br from-indigo-500 to-blue-600 text-white rounded-[2.5rem] shadow-xl shadow-indigo-100 group flex flex-col relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-48 h-48 bg-white/10 rounded-full -mr-20 -mt-20 blur-3xl" />
              <div className="absolute bottom-0 left-0 w-48 h-48 bg-indigo-400/20 rounded-full -ml-20 -mb-20 blur-3xl" />
              
              <div className="w-12 h-12 bg-white/20 backdrop-blur-md rounded-2xl flex items-center justify-center mb-auto ring-4 ring-white/10">
                <ImageIcon className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display font-bold text-3xl mb-4 tracking-tight">AI Thị giác máy tính</h3>
                <p className="text-indigo-50/80 font-medium leading-relaxed mb-6">
                  Tích hợp Gemini AI để nhận diện bìa sách, tự động trích xuất thông tin và gợi ý tóm tắt nội dung thông minh.
                </p>
                <div className="flex gap-2">
                  <div className="px-3 py-1 bg-white/20 rounded-full text-[10px] font-bold uppercase tracking-widest">Ocr</div>
                  <div className="px-3 py-1 bg-white/20 rounded-full text-[10px] font-bold uppercase tracking-widest">Gemini 1.5</div>
                </div>
              </div>
            </motion.div>

            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.6 }}
              className="md:col-span-2 lg:col-span-1 p-8 bg-slate-950 text-white rounded-[2.5rem] group flex flex-col justify-end"
            >
              <div className="w-12 h-12 bg-white/10 text-white rounded-2xl flex items-center justify-center mb-6">
                <TrendingUp className="w-6 h-6" />
              </div>
              <h3 className="font-display font-bold text-xl mb-2">Thi đua & Thăng hạng</h3>
              <p className="text-sm text-slate-400 font-medium leading-relaxed">Hệ thống tích điểm, huy chương và bảng vàng vinh danh học sinh nỗ lực.</p>
            </motion.div>
          </div>
        </motion.div>
      </main>
      
      <footer className="py-12 border-t border-slate-100 w-full flex flex-col items-center gap-6">
        <div className="flex items-center gap-8 opacity-40">
           <div className="flex items-center gap-2">
              <Shield className="w-4 h-4" />
              <span className="text-[10px] font-black uppercase tracking-widest">Bảo mật</span>
           </div>
           <div className="flex items-center gap-2">
              <Star className="w-4 h-4" />
              <span className="text-[10px] font-black uppercase tracking-widest">Tiêu chuẩn quốc gia</span>
           </div>
        </div>
        <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.3em]">
          © 2026 Trần Quốc Toản Smart Library. All Rights Reserved.
        </p>
      </footer>
    </div>
  );
}

