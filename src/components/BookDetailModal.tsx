import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Camera, ScanLine, Globe, ExternalLink, GraduationCap, Send, MessageSquare, Clock, AlertTriangle, BookOpen, Star, QrCode, Download, Share2, Loader2, Sparkles, Eye, Check } from 'lucide-react';
import { Book, UserProfile } from '../types';
import { cn, resizeImage } from '../lib/utils';
import { addDoc, collection, updateDoc, doc, arrayUnion, serverTimestamp } from 'firebase/firestore';
import { db, logActivity, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatDistanceToNow } from 'date-fns';
import { vi } from 'date-fns/locale';
import { QRCodeCanvas } from 'qrcode.react';
import { recognizeBookFromImage } from '../lib/gemini';

import { useToast } from '../context/ToastContext';

interface BookDetailModalProps {
  book: Book | null;
  onClose: () => void;
  profile: UserProfile | null;
  borrowCount?: number;
  rank?: number;
}

export function BookDetailModal({ book, onClose, profile, borrowCount = 0, rank }: BookDetailModalProps) {
  const { toast } = useToast();
  const [commentText, setCommentText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReportFormOpen, setIsReportFormOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [isReporting, setIsReporting] = useState(false);
  const [isReportSuccess, setIsReportSuccess] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [hoverRating, setHoverRating] = useState(0);
  const [showQR, setShowQR] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const qrRef = useRef<HTMLCanvasElement>(null);

  if (!book) return null;

  const isAdmin = profile?.role === 'admin' || profile?.role === 'superadmin';
  const canEditCover = isAdmin || profile?.role === 'teacher';

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canEditCover) return;

    if (file.size > 5 * 1024 * 1024) {
      toast('Kích thước ảnh quá lớn (vui lòng chọn ảnh dưới 5MB)', 'warning');
      return;
    }

    setIsUploadingCover(true);
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const originalBase64 = reader.result as string;
        const base64String = await resizeImage(originalBase64, 600, 800);
        
        const useAI = confirm("Bạn có muốn AI phân tích bìa sách này để tự động cập nhật thông tin sách không?");
        
        let aiDetails = {};
        if (useAI) {
          try {
            const base64Data = base64String.split(',')[1];
            aiDetails = await recognizeBookFromImage(base64Data);
          } catch (aiErr) {
            console.error("AI error:", aiErr);
            toast('Không thể phân tích ảnh bìa bằng AI.', 'warning');
          }
        }

        await updateDoc(doc(db, 'books', book.id), {
          coverUrl: base64String,
          ...aiDetails,
          updatedAt: new Date().toISOString()
        });

        await logActivity({
          userId: profile!.uid,
          userName: profile!.displayName || profile!.email,
          action: 'Cập nhật bìa sách',
          details: `Cập nhật ảnh bìa cho sách: ${book.title}`,
          type: 'admin'
        });
        setIsUploadingCover(false);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Error uploading cover:', err);
      toast('Không thể tải ảnh lên.', 'error');
      setIsUploadingCover(false);
    }
  };

  const bookUrl = `${window.location.origin}${window.location.pathname}?bookId=${book.id}`;

  const downloadQR = () => {
    if (qrRef.current) {
      const canvas = qrRef.current;
      const pngUrl = canvas
        .toDataURL("image/png")
        .replace("image/png", "image/octet-stream");
      let downloadLink = document.createElement("a");
      downloadLink.href = pngUrl;
      downloadLink.download = `qrcode-${book.title.replace(/\s+/g, '-').toLowerCase()}.png`;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: book.title,
          text: `Xem sách "${book.title}" của tác giả ${book.author} trên Thư viện số`,
          url: bookUrl,
        });
      } catch (err) {
        console.error("Share failed", err);
      }
    } else {
      try {
        await navigator.clipboard.writeText(bookUrl);
        setIsCopied(true);
        toast('Đã sao chép liên kết sách vào bộ nhớ tạm!', 'success');
        setTimeout(() => setIsCopied(false), 2000);
      } catch (err) {
        console.error("Clipboard failed", err);
        toast('Không thể sao chép liên kết.', 'error');
      }
    }
  };

  const handleRateBook = async (rating: number) => {
    if (!profile) return;

    try {
      const newRating = {
        userId: profile.uid,
        rating,
        timestamp: new Date().toISOString()
      };

      const existingRatings = book.ratings || [];
      const userRatingIndex = existingRatings.findIndex(r => r.userId === profile.uid);
      
      let updatedRatings;
      if (userRatingIndex > -1) {
        updatedRatings = [...existingRatings];
        updatedRatings[userRatingIndex] = newRating;
      } else {
        updatedRatings = [...existingRatings, newRating];
      }

      const total = updatedRatings.reduce((acc, curr) => acc + curr.rating, 0);
      const avg = total / updatedRatings.length;

      await updateDoc(doc(db, 'books', book.id), {
        ratings: updatedRatings,
        averageRating: avg,
        totalRatings: updatedRatings.length
      });

      await logActivity({
        userId: profile.uid,
        userName: profile.displayName,
        action: 'Đánh giá sách',
        details: `Đánh giá ${rating} sao cho sách "${book.title}"`,
        type: 'book'
      });

    } catch (err: any) {
      if (err?.code === 'permission-denied') {
        handleFirestoreError(err, OperationType.UPDATE, `books/${book.id}`);
      }
      console.error("Failed to rate book", err);
      toast('Không thể gửi đánh giá.', 'error');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !reportReason) return;

    setIsReporting(true);
    setReportError(null);
    try {
      await addDoc(collection(db, 'bookReports'), {
        bookId: book.id,
        bookTitle: book.title,
        userId: profile.uid,
        userName: profile.displayName || 'Người dùng',
        reason: reportReason,
        details: reportDetails,
        status: 'pending',
        createdAt: new Date().toISOString()
      });

      await logActivity({
        userId: profile.uid,
        userName: profile.displayName,
        action: 'Báo lỗi sách',
        details: `Báo cáo sách "${book.title}": ${reportReason}`,
        type: 'report'
      });

      setIsReportSuccess(true);
      toast('Gửi báo cáo thành công!', 'success');
      setTimeout(() => {
        setIsReportFormOpen(false);
        setIsReportSuccess(false);
        setReportReason('');
        setReportDetails('');
      }, 3000);
    } catch (err) {
      console.error("Failed to submit report", err);
      setReportError('Không thể gửi báo cáo hiện tại. Vui lòng thử lại sau.');
      toast('Gửi báo cáo thất bại.', 'error');
    } finally {
      setIsReporting(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !commentText.trim()) return;

    setIsSubmitting(true);
    try {
      const newComment = {
        userId: profile.uid,
        userName: profile.displayName || 'Người dùng',
        userPhotoURL: profile.photoURL || '',
        text: commentText.trim(),
        timestamp: new Date().toISOString()
      };

      await updateDoc(doc(db, 'books', book.id), {
        comments: arrayUnion(newComment)
      });

      await logActivity({
        userId: profile.uid,
        userName: profile.displayName,
        action: 'Bình luận sách',
        details: `Đã để lại bình luận cho sách "${book.title}"`,
        type: 'book'
      });

      setCommentText('');
    } catch (err: any) {
      if (err?.code === 'permission-denied') {
        handleFirestoreError(err, OperationType.UPDATE, `books/${book.id}`);
      }
      console.error("Failed to add comment", err);
      toast('Không thể gửi bình luận.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDigitalBorrow = async () => {
    if (!book.digitalUrl) return;
    
    // Open the URL
    window.open(book.digitalUrl, '_blank');

    // Log activity if profile exists
    if (profile) {
      try {
        await logActivity({
          userId: profile.uid,
          userName: profile.displayName,
          action: 'Mượn sách điện tử',
          details: `Truy cập bản kỹ thuật số của sách: ${book.title}`,
          type: 'book'
        });

        // Optionally increment view count
        await updateDoc(doc(db, 'books', book.id), {
          viewCount: (book.viewCount || 0) + 1
        });
      } catch (err) {
        console.error("Failed to log digital borrow", err);
      }
    }
  };

  const handleBorrowRequest = async () => {
    if (!profile) return;
    if (book.available <= 0) {
      toast('Sách này hiện đã được mượn hết.', 'warning');
      return;
    }

    try {
      await addDoc(collection(db, 'borrowings'), {
        userId: profile.uid,
        userName: profile.displayName || 'Học sinh',
        bookId: book.id,
        bookTitle: book.title,
        status: 'requested',
        borrowDate: new Date().toISOString(),
        dueDate: new Date(Date.now() + (profile?.isVIP ? 21 : 14) * 24 * 60 * 60 * 1000).toISOString(),
      });
      
      await logActivity({
        userId: profile.uid,
        userName: profile.displayName,
        action: 'Yêu cầu mượn',
        details: `Gửi yêu cầu mượn sách: ${book.title}`,
        type: 'borrow'
      });

      toast('Đã gửi yêu cầu mượn sách thành công! Vui lòng chờ giáo viên hoặc thủ thư phê duyệt tại mục "Lịch sử mượn".', 'success');
      onClose();
    } catch (err) {
      console.error("Failed to request borrowing", err);
      toast('Có lỗi xảy ra khi gửi yêu cầu.', 'error');
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-blue-950/60 backdrop-blur-md" 
        />
        
        <motion.div 
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="relative w-full max-w-4xl bg-white rounded-[40px] shadow-2xl overflow-hidden flex flex-col md:flex-row"
        >
          <div className="w-full md:w-2/5 bg-slate-50 relative group overflow-hidden">
            <AnimatePresence>
              {isUploadingCover && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-[60] bg-white/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center"
                >
                  <div className="w-16 h-16 bg-blue-600 rounded-[28px] flex items-center justify-center shadow-2xl shadow-blue-200 mb-6 animate-bounce">
                    <Loader2 className="w-8 h-8 text-white animate-spin" />
                  </div>
                  <div className="space-y-2">
                    <p className="text-sm font-black text-blue-900 uppercase tracking-widest px-4 py-1 bg-blue-50 rounded-full inline-block">Đang xử lý</p>
                    <p className="text-xs font-bold text-blue-600/70 leading-relaxed max-w-[200px]">Đang sử dụng AI để tự động cập nhật thông tin sách...</p>
                  </div>
                  <div className="absolute bottom-10 left-1/2 -translate-x-1/2 flex gap-1.5">
                    <motion.div animate={{ scale: [1, 1.5, 1], opacity: [0.5, 1, 0.5] }} transition={{ repeat: Infinity, duration: 1.2 }} className="w-1.5 h-1.5 bg-blue-600 rounded-full shadow-[0_0_8px_rgba(37,99,235,0.5)]" />
                    <motion.div animate={{ scale: [1, 1.5, 1], opacity: [0.5, 1, 0.5] }} transition={{ repeat: Infinity, duration: 1.2, delay: 0.2 }} className="w-1.5 h-1.5 bg-blue-600 rounded-full shadow-[0_0_8px_rgba(37,99,235,0.5)]" />
                    <motion.div animate={{ scale: [1, 1.5, 1], opacity: [0.5, 1, 0.5] }} transition={{ repeat: Infinity, duration: 1.2, delay: 0.4 }} className="w-1.5 h-1.5 bg-blue-600 rounded-full shadow-[0_0_8px_rgba(37,99,235,0.5)]" />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {book.coverUrl ? (
              <div className="relative w-full h-full">
                <img src={book.coverUrl} alt={book.title} className="w-full h-full object-cover" />
                {canEditCover && (
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    disabled={isUploadingCover}
                    className="absolute bottom-6 right-6 p-4 bg-white/90 backdrop-blur shadow-2xl rounded-2xl text-blue-600 hover:bg-blue-600 hover:text-white transition-all opacity-0 group-hover:opacity-100 flex items-center gap-2 font-bold text-xs uppercase tracking-widest disabled:opacity-50"
                  >
                    {isUploadingCover ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                    Thay đổi ảnh bìa
                  </button>
                )}
              </div>
            ) : (
              <div className="w-full h-full min-h-[400px] flex flex-col items-center justify-center text-slate-300 p-8 text-center">
                 <Camera className="w-20 h-20 mb-4 opacity-20" />
                 <p className="font-bold uppercase tracking-widest text-slate-400 mb-6">Chưa có ảnh bìa</p>
                 {canEditCover && (
                   <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    disabled={isUploadingCover}
                    className="px-6 py-3 bg-blue-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-700 transition-all shadow-xl shadow-blue-100 flex items-center gap-2 disabled:opacity-50"
                  >
                    {isUploadingCover ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                    Tải ảnh lên ngay
                  </button>
                 )}
              </div>
            )}
            
            {canEditCover && (
              <input 
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept="image/*"
                onChange={handleUploadCover}
              />
            )}
            <div className="absolute top-6 left-6 flex flex-col gap-2">
              <div className="px-4 py-2 bg-white/90 backdrop-blur shadow-sm rounded-2xl text-[10px] font-black uppercase tracking-widest text-blue-600 flex items-center gap-2">
                <ScanLine className="w-3 h-3" /> {book.category}
              </div>
              {book.ageGroup && (
                <div className="px-4 py-2 bg-white/90 backdrop-blur shadow-sm rounded-2xl text-[10px] font-black uppercase tracking-widest text-emerald-600 flex items-center gap-2">
                  <GraduationCap className="w-3 h-3" /> {book.ageGroup}
                </div>
              )}
            </div>
          </div>

          <div className="flex-1 p-10 flex flex-col">
            <div className="flex justify-between items-start mb-6">
              <div>
                <h2 className="text-3xl font-black text-blue-950 leading-tight mb-2">{book.title}</h2>
                <div className="flex flex-wrap items-center gap-4 mb-4">
                  <p className="text-lg font-bold text-slate-500">Tác giả: {book.author}</p>
                  
                  <div className="flex items-center gap-1 bg-amber-50 px-3 py-1 rounded-full border border-amber-100">
                    <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                    <span className="text-sm font-black text-amber-700">
                      {book.averageRating ? book.averageRating.toFixed(1) : '0.0'}
                    </span>
                    <span className="text-[10px] font-bold text-amber-400">
                      ({book.totalRatings || 0})
                    </span>
                  </div>

                    <div className="flex items-center gap-2">
                      <button 
                        onClick={handleShare}
                        className={cn(
                          "group flex items-center gap-2 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-sm",
                          isCopied ? "bg-emerald-600 text-white" : "bg-indigo-50 text-indigo-600 hover:bg-indigo-600 hover:text-white"
                        )}
                      >
                        {isCopied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5 group-hover:scale-110 transition-transform" />}
                        {isCopied ? "Đã chép" : "Chia sẻ"}
                      </button>

                      {profile && (
                        <>
                          <button 
                            onClick={() => {
                              setReportReason('');
                              setReportDetails('');
                              setIsReportFormOpen(true);
                            }}
                            className="group flex items-center gap-2 px-3 py-1.5 bg-red-50 text-red-600 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-red-600 hover:text-white transition-all shadow-sm"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 group-hover:scale-110 transition-transform" /> 
                            Báo lỗi
                          </button>

                          <button 
                            onClick={() => setShowQR(!showQR)}
                            className={cn(
                              "group flex items-center gap-2 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-sm",
                              showQR ? "bg-blue-600 text-white" : "bg-blue-50 text-blue-600 hover:bg-blue-600 hover:text-white"
                            )}
                          >
                            <QrCode className="w-3.5 h-3.5 group-hover:rotate-12 transition-transform" /> 
                            {showQR ? "Ẩn Mã QR" : "Mã QR"}
                          </button>
                        </>
                      )}
                    </div>
                </div>

                {profile && (
                  <div className="flex items-center gap-2 mb-2 p-3 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Đánh giá của bạn:</p>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => {
                        const userRating = book.ratings?.find(r => r.userId === profile.uid)?.rating || 0;
                        const isActive = (hoverRating || userRating) >= star;
                        return (
                          <button
                            key={star}
                            onMouseEnter={() => setHoverRating(star)}
                            onMouseLeave={() => setHoverRating(0)}
                            onClick={() => handleRateBook(star)}
                            className="transition-transform active:scale-90"
                          >
                            <Star 
                              className={cn(
                                "w-5 h-5 transition-colors",
                                isActive ? "text-amber-500 fill-amber-500" : "text-slate-300"
                              )} 
                            />
                          </button>
                        );
                      })}
                      {book.totalRatings && book.totalRatings > 0 && (
                        <span className="text-[10px] font-black text-amber-600 bg-amber-50 px-2 py-0.5 rounded-lg ml-2">
                          {book.averageRating?.toFixed(1) || '0.0'} ({book.totalRatings} lượt)
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <button 
                onClick={onClose}
                className="p-3 bg-slate-100 hover:bg-slate-200 rounded-2xl transition-colors text-slate-600"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 flex flex-col justify-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Vị trí kệ</p>
                <p className="font-bold text-slate-800 text-sm">{book.location || 'Chưa cập nhật'}</p>
              </div>
              <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 flex flex-col justify-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Mã ISBN</p>
                <p className="font-bold text-slate-800 text-sm">{book.isbn || 'N/A'}</p>
              </div>
              <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 flex flex-col justify-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Độ tuổi</p>
                <p className="font-bold text-slate-800 text-sm">{book.ageGroup || 'Tất cả'}</p>
              </div>
              <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 flex flex-col justify-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Phân loại phụ</p>
                <p className="font-bold text-slate-800 text-sm">{book.subCategory || 'Tham khảo'}</p>
              </div>
              <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 flex flex-col justify-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">NXB</p>
                <p className="font-bold text-slate-800 text-sm">{book.publisher || 'N/A'}</p>
              </div>
              <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 flex flex-col justify-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Năm XB</p>
                <p className="font-bold text-slate-800 text-sm">{book.publishYear || 'N/A'}</p>
              </div>
              <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 flex flex-col justify-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Ngày nhập kho</p>
                <p className="font-bold text-slate-800 text-sm">
                  {book.createdAt ? new Date(book.createdAt).toLocaleDateString('vi-VN') : 'N/A'}
                </p>
              </div>
              <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 flex flex-col justify-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Sẵn có / Tổng</p>
                <p className="font-bold text-slate-800 text-sm">{book.available} / {book.quantity}</p>
              </div>
              <div className="p-4 bg-indigo-50 rounded-3xl border border-indigo-100 flex flex-col justify-center">
                <p className="text-[10px] font-black text-indigo-400 uppercase tracking-widest mb-1">Tổng lượt mượn</p>
                <p className="font-bold text-indigo-600 text-sm">{borrowCount} lượt</p>
              </div>
              <div className="p-4 bg-blue-50 rounded-3xl border border-blue-100 flex flex-col justify-center">
                <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-1">Tình trạng</p>
                <p className="font-bold text-blue-600 text-sm">{book.available > 0 ? 'Có thể mượn' : 'Hết sách'}</p>
              </div>
              <div className="p-4 bg-red-50 rounded-3xl border border-red-100 flex flex-col justify-center">
                <p className="text-[10px] font-black text-red-400 uppercase tracking-widest mb-1">Hư hỏng / Mất</p>
                <p className="font-bold text-red-600 text-sm">{book.damagedCount || 0} / {book.lostCount || 0}</p>
              </div>
              {rank && rank <= 10 && (
                <div className="p-4 bg-yellow-50 rounded-3xl border border-yellow-100 flex flex-col justify-center">
                  <p className="text-[10px] font-black text-yellow-600 uppercase tracking-widest mb-1">Xếp hạng thư viện</p>
                  <p className="font-bold text-yellow-700 text-sm">Hạng #{rank}</p>
                </div>
              )}
            </div>

            <div className="flex-1 space-y-8 overflow-y-auto pr-4 custom-scrollbar">
              <AnimatePresence>
                {showQR && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="p-6 bg-slate-50 rounded-[32px] border border-slate-100 flex flex-col items-center gap-4">
                      <div className="p-4 bg-white rounded-2xl shadow-inner border border-slate-100">
                        <QRCodeCanvas
                          ref={qrRef}
                          value={bookUrl}
                          size={160}
                          level="H"
                          includeMargin={true}
                        />
                      </div>
                      <div className="text-center">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Quét để truy cập nhanh</p>
                        <button 
                          onClick={downloadQR}
                          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-100"
                        >
                          <Download className="w-4 h-4" /> Tải xuống Mã QR
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <section>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Mô tả nội dung</p>
                <p className="text-slate-600 leading-relaxed font-medium whitespace-pre-wrap">
                  {book.description || 'Cuốn sách này chưa có phần mô tả chi tiết.'}
                </p>
              </section>

              {book.registrationCodes && book.registrationCodes.length > 0 && (
                <section>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Mã đăng ký cá biệt ({book.registrationCodes.length})</p>
                  <div className="flex flex-wrap gap-2">
                    {book.registrationCodes.slice(0, 30).map(code => (
                      <span key={code} className="px-2 py-1 bg-slate-100 text-slate-600 text-[10px] font-mono font-bold rounded-lg border border-slate-200">
                        {code}
                      </span>
                    ))}
                    {book.registrationCodes.length > 30 && (
                      <span className="px-2 py-1 bg-slate-50 text-slate-400 text-[10px] font-bold rounded-lg italic">
                        + {book.registrationCodes.length - 30} mã khác...
                      </span>
                    )}
                  </div>
                </section>
              )}

              <section>
                <div className="flex items-center gap-2 mb-4">
                  <MessageSquare className="w-4 h-4 text-blue-600" />
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Bình luận ({book.comments?.length || 0})</p>
                </div>
                
                <div className="space-y-4 mb-6">
                   {book.comments && book.comments.length > 0 ? (
                     [...book.comments].reverse().map((c, i) => (
                       <div key={i} className="flex gap-4 p-4 rounded-3xl bg-slate-50/50 border border-slate-100 hover:bg-slate-50 transition-colors">
                          <img 
                            src={c.userPhotoURL || `https://ui-avatars.com/api/?name=${c.userName}&background=random`} 
                            alt={c.userName}
                            className="w-10 h-10 rounded-2xl object-cover ring-2 ring-white shadow-sm shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between mb-1">
                               <div className="flex items-center gap-2">
                                 <span className="text-xs font-black text-slate-900 truncate">{c.userName}</span>
                                 {book.ratings?.find(r => r.userId === c.userId) && (
                                   <div className="flex items-center gap-0.5 bg-amber-50 px-1.5 py-0.5 rounded-lg border border-amber-100/50">
                                     <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-500" />
                                     <span className="text-[9px] font-black text-amber-700">
                                       {book.ratings.find(r => r.userId === c.userId)?.rating}
                                     </span>
                                   </div>
                                 )}
                               </div>
                               <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1 shrink-0">
                                 <Clock className="w-3 h-3" />
                                 {formatDistanceToNow(new Date(c.timestamp), { addSuffix: true, locale: vi })}
                               </span>
                            </div>
                            <p className="text-sm text-slate-600 font-medium leading-relaxed">{c.text}</p>
                          </div>
                       </div>
                     ))
                   ) : (
                     <p className="text-xs text-slate-400 italic">Chưa có bình luận nào cho cuốn sách này.</p>
                   )}
                </div>

                {profile ? (
                  <form onSubmit={handleAddComment} className="relative">
                    <textarea 
                       required
                       value={commentText}
                       onChange={(e) => setCommentText(e.target.value)}
                       placeholder="Viết cảm nghĩ của bạn về cuốn sách..."
                       className="w-full p-4 pr-12 bg-white border border-slate-200 rounded-2xl text-sm font-medium focus:ring-4 focus:ring-blue-100 outline-none transition-all resize-none min-h-[80px]"
                    />
                    <button 
                      type="submit"
                      disabled={isSubmitting || !commentText.trim()}
                      className="absolute bottom-3 right-3 p-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:bg-slate-300 transition-colors shadow-lg shadow-blue-100"
                    >
                       {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    </button>
                  </form>
                ) : (
                  <div className="p-6 bg-slate-50 rounded-3xl border border-dashed border-slate-200 text-center">
                    <p className="text-sm font-bold text-slate-500 mb-2">Đăng nhập để để lại bình luận</p>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Hãy tham gia cộng đồng người đọc để chia sẻ cảm nghĩ về cuốn sách này nhé!</p>
                  </div>
                )}
              </section>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 mt-auto">
              {profile?.role === 'student' && (
                <button 
                  disabled={book.available <= 0 && !book.isDigital}
                  onClick={handleBorrowRequest}
                  className={cn(
                    "py-5 rounded-[24px] font-black text-lg shadow-xl transition-all flex items-center justify-center gap-3 flex-1",
                    (book.available > 0 || book.isDigital)
                      ? "bg-blue-600 text-white shadow-blue-100 hover:bg-blue-700 hover:-translate-y-1" 
                      : "bg-slate-100 text-slate-400 cursor-not-allowed shadow-none"
                  )}
                >
                  <BookOpen className="w-6 h-6" />
                  {(book.available > 0 || book.isDigital) ? 'Mượn sách' : 'Hết sách giấy'}
                </button>
              )}

              {(book.type === 'digital' || book.isDigital) && book.digitalUrl && (
                <button 
                  onClick={handleDigitalBorrow}
                  className="py-5 bg-emerald-600 text-white rounded-[24px] font-black text-lg flex items-center justify-center gap-3 shadow-xl shadow-emerald-100 hover:bg-emerald-700 hover:-translate-y-1 transition-all flex-1"
                >
                  <Globe className="w-6 h-6" /> Đọc sách điện tử
                </button>
              )}

              {!((book.type === 'digital' || book.isDigital) && book.digitalUrl && profile?.role === 'student' && book.available > 0) && (
                <button 
                  onClick={onClose}
                  className="py-5 bg-slate-100 text-slate-500 rounded-[24px] font-black text-lg flex items-center justify-center gap-3 hover:bg-slate-200 transition-all flex-1"
                >
                  Quay lại
                </button>
              )}
            </div>

            {book.type === 'digital' && (
              <div className="mt-4 p-4 bg-emerald-50 rounded-2xl border border-emerald-100 text-emerald-800 text-xs font-medium">
                Sách này hỗ trợ đọc trực tuyến. Bạn có thể xem ngay bản điện tử hoặc gửi yêu cầu mượn sách giấy nếu còn hàng.
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {/* Report Form Modal */}
      <AnimatePresence>
        {isReportFormOpen && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsReportFormOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" 
            />
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative w-full max-w-md bg-white rounded-[32px] shadow-2xl p-8 overflow-hidden"
            >
              {isReportSuccess ? (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="flex flex-col items-center justify-center py-8 text-center"
                >
                  <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mb-4 shadow-lg shadow-emerald-100">
                    <Check className="w-8 h-8" />
                  </div>
                  <h3 className="text-xl font-black text-slate-900 mb-2">Gửi thành công!</h3>
                  <p className="text-sm text-slate-500 font-medium">Cảm ơn bạn đã báo cáo. Chúng tôi sẽ kiểm tra lại nội dung này.</p>
                </motion.div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-red-50 text-red-600 rounded-xl">
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <h3 className="text-xl font-black text-slate-900">Báo lỗi sách</h3>
                    </div>
                    <button 
                      onClick={() => setIsReportFormOpen(false)}
                      className="p-2 hover:bg-slate-100 rounded-xl text-slate-400 transition-colors"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <form onSubmit={handleSubmitReport} className="space-y-6">
                    {reportError && (
                      <div className="p-4 bg-red-50 border border-red-100 rounded-2xl text-red-600 text-xs font-bold">
                        {reportError}
                      </div>
                    )}
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1">Lý do báo cáo</label>
                  <select 
                    required
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:ring-4 focus:ring-red-100 outline-none transition-all appearance-none"
                  >
                    <option value="">-- Chọn lý do --</option>
                    <option value="Nội dung không phù hợp">Nội dung không phù hợp</option>
                    <option value="Thông tin sai lệch">Thông tin sai lệch</option>
                    <option value="Link hỏng">Link hỏng</option>
                    <option value="Sách hư hỏng/mất">Sách hư hỏng/mất</option>
                    <option value="Khác">Khác</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1">Chi tiết thêm (không bắt buộc)</label>
                  <textarea 
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Mô tả cụ thể vấn đề bạn gặp phải..."
                    className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-4 focus:ring-red-100 outline-none transition-all resize-none min-h-[100px]"
                  />
                </div>

                <div className="flex gap-3">
                  <button 
                    type="button"
                    onClick={() => setIsReportFormOpen(false)}
                    className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black hover:bg-slate-200 transition-all"
                  >
                    Hủy bỏ
                  </button>
                  <button 
                    type="submit"
                    disabled={isReporting || !reportReason}
                    className="flex-2 py-4 bg-red-600 text-white rounded-2xl font-black hover:bg-red-700 disabled:bg-slate-300 transition-all shadow-lg shadow-red-100 flex items-center justify-center gap-2"
                  >
                    {isReporting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Đang gửi...
                      </>
                    ) : (
                      'Gửi báo cáo'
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
    </AnimatePresence>
  );
}
