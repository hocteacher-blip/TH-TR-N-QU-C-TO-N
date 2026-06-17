import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, AlertTriangle, Search, Loader2, Check } from 'lucide-react';
import { db, logActivity } from '../lib/firebase';
import { collection, addDoc, query, where, getDocs, limit } from 'firebase/firestore';
import { UserProfile, Book } from '../types';
import { cn } from '../lib/utils';
import { useToast } from '../context/ToastContext';

interface ReportBookModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile | null;
  initialBookId?: string;
  initialBookTitle?: string;
}

export function ReportBookModal({ isOpen, onClose, profile, initialBookId, initialBookTitle }: ReportBookModalProps) {
  const { toast } = useToast();
  const [bookId, setBookId] = useState(initialBookId || '');
  const [bookTitle, setBookTitle] = useState(initialBookTitle || '');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [foundBook, setFoundBook] = useState<Book | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setBookId(initialBookId || '');
      setBookTitle(initialBookTitle || '');
      setIsSuccess(false);
      setError(null);
      setFoundBook(null);
      
      // If book ID is provided, automatically fetch book details to "verify" it
      if (initialBookId) {
        const verify = async () => {
          setIsVerifying(true);
          try {
            const q = query(collection(db, 'books'), where('id', '==', initialBookId.trim()), limit(1));
            const snap = await getDocs(q);
            if (!snap.empty) {
              const bookData = { ...snap.docs[0].data() as Book, id: snap.docs[0].id };
              setFoundBook(bookData);
              setBookTitle(bookData.title);
            }
          } catch (err) {
            console.error('Auto-verify error:', err);
          } finally {
            setIsVerifying(false);
          }
        };
        verify();
      }
    }
  }, [isOpen, initialBookId, initialBookTitle]);

  const handleVerifyBook = async () => {
    if (!bookId.trim()) return;
    
    setIsVerifying(true);
    setFoundBook(null);
    try {
      const q = query(collection(db, 'books'), where('id', '==', bookId.trim()), limit(1));
      const snap = await getDocs(q);
      
      if (!snap.empty) {
        const bookData = { ...snap.docs[0].data() as Book, id: snap.docs[0].id };
        setFoundBook(bookData);
        setBookTitle(bookData.title);
      } else {
        // Try searching by registration code if applicable
        const q2 = query(collection(db, 'books'), where('registrationCodes', 'array-contains', bookId.trim()), limit(1));
        const snap2 = await getDocs(q2);
        if (!snap2.empty) {
          const bookData = { ...snap2.docs[0].data() as Book, id: snap2.docs[0].id };
          setFoundBook(bookData);
          setBookTitle(bookData.title);
        } else {
            setError('Không tìm thấy sách với ID hoặc Mã cá biệt này.');
            toast('Không tìm thấy sách với ID hoặc Mã cá biệt này.', 'error');
        }
      }
    } catch (err) {
      console.error(err);
      setError('Có lỗi khi kiểm tra mã sách.');
      toast('Có lỗi khi kiểm tra mã sách.', 'error');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !reason || (!bookTitle && !bookId)) return;

    setIsSubmitting(true);
    setError(null);
    try {
      await addDoc(collection(db, 'bookReports'), {
        bookId: foundBook?.id || bookId,
        bookTitle: foundBook?.title || bookTitle || 'Không xác định',
        userId: profile.uid,
        userName: profile.displayName || 'Người dùng',
        reason,
        details,
        status: 'pending',
        createdAt: new Date().toISOString()
      });

      await logActivity({
        userId: profile.uid,
        userName: profile.displayName,
        action: 'Báo lỗi sách',
        details: `Báo cáo sách (${bookTitle} - ID: ${bookId}): ${reason}`,
        type: 'report'
      });

      setIsSuccess(true);
      toast('Báo cáo của bạn đã được gửi thành công!', 'success');
      // Reset after delay
      setTimeout(() => {
        onClose();
        setBookId('');
        setBookTitle('');
        setReason('');
        setDetails('');
        setFoundBook(null);
        setIsSuccess(false);
      }, 3000);
    } catch (err) {
      console.error(err);
      setError('Có lỗi xảy ra khi gửi báo cáo. Vui lòng thử lại sau.');
      toast('Gửi báo cáo thất bại. Vui lòng thử lại.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-md" 
          />
          
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl p-10 overflow-hidden"
          >
            {isSuccess ? (
              <motion.div 
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex flex-col items-center justify-center py-12 text-center"
              >
                <div className="w-20 h-20 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mb-6 shadow-lg shadow-emerald-100">
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: "spring", stiffness: 200, damping: 10, delay: 0.2 }}
                  >
                    <Check className="w-10 h-10" />
                  </motion.div>
                </div>
                <h3 className="text-2xl font-black text-slate-900 mb-2">Gửi báo cáo thành công!</h3>
                <p className="text-slate-500 font-medium max-w-xs mx-auto">Cảm ơn bạn đã đóng góp. Chúng tôi sẽ sớm kiểm tra và xử lý vấn đề này.</p>
                <button 
                  onClick={onClose}
                  className="mt-8 px-8 py-3 bg-slate-900 text-white rounded-2xl font-black text-sm uppercase tracking-widest hover:bg-slate-800 transition-all"
                >
                  Đóng
                </button>
              </motion.div>
            ) : (
              <>
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-red-50 text-red-600 rounded-2xl">
                      <AlertTriangle className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-2xl font-black text-slate-900 leading-tight">Báo Lỗi Sách</h3>
                      <p className="text-sm text-slate-500 font-medium font-sans">Thông báo sách hư hỏng, mất hoặc sai thông tin.</p>
                    </div>
                  </div>
                  <button 
                    onClick={onClose}
                    className="p-3 hover:bg-slate-100 rounded-2xl transition-colors text-slate-400"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                  {error && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="p-4 bg-red-50 border border-red-100 rounded-2xl text-red-600 text-xs font-bold flex items-center gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      {error}
                    </motion.div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1">ID Sách / Mã cá biệt</label>
                  <div className="flex gap-2">
                    <input 
                      required
                      type="text" 
                      value={bookId}
                      onChange={(e) => setBookId(e.target.value)}
                      placeholder="VD: STK-00123"
                      className="flex-1 p-4 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:ring-4 focus:ring-red-100 outline-none transition-all placeholder:text-slate-300"
                    />
                    <button 
                      type="button"
                      onClick={handleVerifyBook}
                      className="px-4 bg-slate-100 text-slate-600 rounded-2xl font-black hover:bg-slate-200 transition-all flex items-center justify-center min-w-[56px]"
                    >
                      {isVerifying ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1">Tên sách</label>
                  <input 
                    required
                    type="text" 
                    value={bookTitle}
                    onChange={(e) => setBookTitle(e.target.value)}
                    placeholder="Tên cuốn sách..."
                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:ring-4 focus:ring-red-100 outline-none transition-all placeholder:text-slate-300"
                  />
                </div>
              </div>

              {foundBook && (
                <motion.div 
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-3 bg-blue-50 rounded-xl border border-blue-100 flex items-center gap-3"
                >
                  <div className="w-10 h-10 bg-white rounded-lg p-1 shrink-0">
                      {foundBook.coverUrl ? (
                        <img src={foundBook.coverUrl} className="w-full h-full object-cover rounded shadow-sm" alt="" />
                      ) : (
                        <div className="w-full h-full bg-slate-100 flex items-center justify-center text-slate-300">
                          <AlertTriangle className="w-4 h-4" />
                        </div>
                      )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest leading-none mb-1">Đã xác nhận sách:</p>
                    <p className="text-xs font-bold text-blue-900 truncate">{foundBook.title}</p>
                  </div>
                </motion.div>
              )}

              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1">Lý do báo cáo</label>
                <select 
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:ring-4 focus:ring-red-100 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">-- Chọn lý do --</option>
                  <option value="Sách hư hỏng (Rách, bẩn, hỏng trang)">Sách hư hỏng (Rách, bẩn, hỏng trang)</option>
                  <option value="Sách bị mất / Thiếu">Sách bị mất / Thiếu</option>
                  <option value="Thông tin sách bị sai (Tác giả, Vị trí...)">Thông tin sách bị sai (Tác giả, Vị trí...)</option>
                  <option value="Link hỏng / lỗi QR code">Link hỏng / lỗi QR code</option>
                  <option value="Nội dung không phù hợp">Nội dung không phù hợp</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1">Chi tiết thêm (không bắt buộc)</label>
                <textarea 
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Mô tả cụ thể vấn đề bạn gặp phải..."
                  className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-4 focus:ring-red-100 outline-none transition-all resize-none min-h-[100px] font-sans"
                />
              </div>

              <div className="flex gap-4 pt-4 font-sans">
                <button 
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black hover:bg-slate-200 transition-all uppercase tracking-widest text-[10px]"
                >
                  Hủy bỏ
                </button>
                <button 
                  type="submit"
                  disabled={isSubmitting || !reason || (!bookTitle && !bookId)}
                  className="flex-[2] py-4 bg-red-600 text-white rounded-2xl font-black hover:bg-red-700 disabled:bg-slate-300 transition-all shadow-xl shadow-red-100 flex items-center justify-center gap-3 uppercase tracking-widest text-[10px]"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Đang gửi...
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-4 h-4" /> Gửi báo cáo
                    </>
                  )}
                </button>
              </div>
            </form>
            </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
