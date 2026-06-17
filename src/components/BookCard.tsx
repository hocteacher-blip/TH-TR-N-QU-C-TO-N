import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Book as BookIcon, MapPin, Tag, Clock, Share2, Check, QrCode, Download, X, GraduationCap, Trash2, AlertTriangle, Loader2, MessageSquare, Send, Star, Camera, Sparkles, Eye, Bookmark, Trophy } from 'lucide-react';
import { Book } from '../types';
import { cn, resizeImage } from '../lib/utils';
import { QRCodeCanvas } from 'qrcode.react';
import { useAuth } from '../App';
import { doc, deleteDoc, updateDoc, arrayUnion, arrayRemove, collection, addDoc } from 'firebase/firestore';
import { db, logActivity, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatDistanceToNow } from 'date-fns';
import { vi } from 'date-fns/locale';
import { recognizeBookFromImage } from '../lib/gemini';

import { ReportBookModal } from './ReportBookModal';

import { useToast } from '../context/ToastContext';

interface BookCardProps {
  book: Book;
  onClick: (book: Book) => void;
  borrowCount?: number;
  rank?: number;
}

export function BookCard({ book, onClick, borrowCount = 0, rank }: BookCardProps) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const isAvailable = book.available > 0 || book.isDigital;
  const [copied, setCopied] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [showEbookModal, setShowEbookModal] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [hoverRating, setHoverRating] = useState(0);
  const [commentText, setCommentText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isDeleting = useRef(false);
  const [isDeletingState, setIsDeletingState] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const qrRef = useRef<HTMLCanvasElement>(null);
  const downloadRef = useRef<HTMLCanvasElement>(null);

  const [isHovered, setIsHovered] = useState(false);
  const isAdmin = profile?.role === 'admin' || profile?.role === 'superadmin';
  const canEditCover = isAdmin || profile?.role === 'teacher';

  const isTracked = profile?.wishlist?.includes(book.id);

  const handleToggleWishlist = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!profile) {
      toast('Vui lòng đăng nhập để theo dõi sách!', 'info');
      return;
    }

    try {
      const userRef = doc(db, 'users', profile.uid);
      if (isTracked) {
        await updateDoc(userRef, {
          wishlist: arrayRemove(book.id)
        });
        toast(`Đã bỏ theo dõi "${book.title}"`, 'success');
      } else {
        await updateDoc(userRef, {
          wishlist: arrayUnion(book.id)
        });
        toast(`Đã thêm "${book.title}" vào danh sách theo dõi`, 'success');
      }
    } catch (err) {
      console.error('Error toggling wishlist:', err);
      toast('Không thể thực hiện tác vụ này.', 'error');
    }
  };

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canEditCover) return;

    if (file.size > 5 * 1024 * 1024) { // 5MB limit for selection, we resize below
      toast('Kích thước ảnh quá lớn (vui lòng chọn ảnh dưới 5MB)', 'warning');
      return;
    }

    setIsUploading(true);
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const originalBase64 = reader.result as string;
        
        // Resize to ensure Firestore document size limit (1MB) is respected
        const base64String = await resizeImage(originalBase64, 600, 800);
        
        // Ask if want to use AI to update details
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
        setIsUploading(false);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Error uploading cover:', err);
      toast('Không thể tải ảnh lên.', 'error');
      setIsUploading(false);
    }
  };
  
  const handleRate = async (rating: number) => {
    if (!profile) {
      toast('Vui lòng đăng nhập để đánh giá sách!', 'info');
      return;
    }

    try {
      const currentRatings = book.ratings || [];
      const userRatingIndex = currentRatings.findIndex(r => r.userId === profile.uid);
      
      let newRatings;
      const newRatingEntry = {
        userId: profile.uid,
        rating,
        timestamp: new Date().toISOString()
      };

      if (userRatingIndex > -1) {
        newRatings = [...currentRatings];
        newRatings[userRatingIndex] = newRatingEntry;
      } else {
        newRatings = [...currentRatings, newRatingEntry];
      }

      const totalValue = newRatings.reduce((acc, curr) => acc + curr.rating, 0);
      const averageRating = totalValue / newRatings.length;

      await updateDoc(doc(db, 'books', book.id), {
        ratings: newRatings,
        averageRating,
        totalRatings: newRatings.length
      });

      await logActivity({
        userId: profile.uid,
        userName: profile.displayName || profile.email,
        action: 'Đánh giá sách',
        details: `Đánh giá ${rating} sao cho sách: ${book.title}`,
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

  const CARD_COLORS = [
    { name: 'Trắng', value: '#ffffff', class: 'bg-white' },
    { name: 'Xanh dương nhạt', value: '#eff6ff', class: 'bg-blue-50' },
    { name: 'Xanh lá nhạt', value: '#f0fdf4', class: 'bg-green-50' },
    { name: 'Hồng nhạt', value: '#fdf2f8', class: 'bg-pink-50' },
    { name: 'Vàng nhạt', value: '#fefce8', class: 'bg-yellow-50' },
    { name: 'Tím nhạt', value: '#f5f3ff', class: 'bg-purple-50' },
  ];

  const handleUpdateColor = async (color: string) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'books', book.id), {
        cardColor: color
      });
      setShowColorPicker(false);
    } catch (err) {
      console.error('Error updating color:', err);
    }
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!profile) return;
    
    setIsDeletingState(true);
    isDeleting.current = true;
    try {
      await deleteDoc(doc(db, 'books', book.id));
      
      await logActivity({
        userId: profile.uid,
        userName: profile.displayName || profile.email,
        action: 'Xóa sách',
        details: `Xóa sách: ${book.title} (ID: ${book.id})`,
        type: 'admin'
      });
      
      setShowConfirmDelete(false);
    } catch (err) {
      console.error('Error deleting book:', err);
      toast('Không thể xóa sách. Vui lòng thử lại sau.', 'error');
    } finally {
      setIsDeletingState(false);
      isDeleting.current = false;
    }
  };

  const handleConfirmDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowConfirmDelete(true);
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

  const handleShare = (e: React.MouseEvent) => {
    e.stopPropagation();
    const shareUrl = `${window.location.origin}?bookId=${book.id}`;
    
    if (navigator.share) {
      navigator.share({
        title: book.title,
        text: `Check out this book: ${book.title} by ${book.author}`,
        url: shareUrl,
      }).catch(console.error);
    } else {
      navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleQRClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowQR(true);
  };

  const downloadQR = (e: React.MouseEvent, ref: React.RefObject<HTMLCanvasElement | null>) => {
    e.stopPropagation();
    if (ref.current) {
      try {
        const canvas = ref.current;
        const pngUrl = canvas.toDataURL("image/png");
        const downloadLink = document.createElement("a");
        downloadLink.href = pngUrl;
        downloadLink.download = `QR-${book.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.png`;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
        toast(`Đã tải xuống mã QR cho "${book.title}"`, 'success');
      } catch (err) {
        console.error("QR Download error:", err);
        toast('Không thể tải xuống mã QR. Vui lòng thử lại.', 'error');
      }
    }
  };

  return (
    <>
      <div className="hidden">
        <QRCodeCanvas
          ref={downloadRef}
          value={`${window.location.origin}?bookId=${book.id}`}
          size={512}
          level="H"
          includeMargin={true}
        />
      </div>
      <motion.div
        layout
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ 
          y: -8, 
          scale: 1.02,
          transition: { type: "spring", stiffness: 400, damping: 10 }
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onClick={() => onClick(book)}
        style={{ backgroundColor: book.cardColor }}
        className={cn(
          "rounded-[32px] p-5 shadow-sm border border-slate-100 cursor-pointer hover:shadow-xl transition-all group relative overflow-hidden",
          !book.cardColor && "bg-white"
        )}
      >
        <div className="relative aspect-[3/4] mb-5 bg-slate-50 rounded-[24px] overflow-hidden">
          <AnimatePresence>
            {isUploading && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-[60] bg-white/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center"
              >
                <div className="w-12 h-12 bg-blue-600 rounded-2xl flex items-center justify-center shadow-xl shadow-blue-200 mb-4 animate-bounce">
                  <Loader2 className="w-6 h-6 text-white animate-spin" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-black text-blue-900 uppercase tracking-widest">Đang xử lý</p>
                  <p className="text-[10px] font-bold text-blue-600/70 leading-tight">Vui lòng đợi trong giây lát khi AI phân tích ảnh...</p>
                </div>
                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex gap-1">
                  <motion.div animate={{ scale: [1, 1.5, 1] }} transition={{ repeat: Infinity, duration: 1 }} className="w-1 h-1 bg-blue-600 rounded-full" />
                  <motion.div animate={{ scale: [1, 1.5, 1] }} transition={{ repeat: Infinity, duration: 1, delay: 0.2 }} className="w-1 h-1 bg-blue-600 rounded-full" />
                  <motion.div animate={{ scale: [1, 1.5, 1] }} transition={{ repeat: Infinity, duration: 1, delay: 0.4 }} className="w-1 h-1 bg-blue-600 rounded-full" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {book.coverUrl ? (
            <img 
              src={book.coverUrl} 
              alt={book.title} 
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
          ) : (
            <div 
              onClick={(e) => {
                if (canEditCover) {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }
              }}
              className={cn(
                "w-full h-full flex flex-col items-center justify-center text-slate-300 relative group/placeholder transition-colors",
                canEditCover && "cursor-pointer hover:bg-slate-200"
              )}
            >
              <BookIcon className="w-12 h-12 mb-2" />
              <p className="text-xs font-medium uppercase tracking-widest text-slate-400">Chưa có bìa</p>
              
              {canEditCover && (
                <div className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-blue-700 transition-all opacity-0 group-hover/placeholder:opacity-100 shadow-xl shadow-blue-200 flex items-center gap-2">
                  {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                  Tải ảnh lên
                </div>
              )}
            </div>
          )}

          {/* Rank Badge */}
          {rank && rank <= 10 && (
            <div className={cn(
              "absolute top-3 left-3 z-20 px-3 py-1 rounded-xl font-black text-white shadow-xl flex items-center gap-1.5 border border-white/20 backdrop-blur-md",
              rank === 1 ? "bg-yellow-500 scale-110" : 
              rank === 2 ? "bg-slate-400" : 
              rank === 3 ? "bg-amber-600" : "bg-blue-600"
            )}>
              <Trophy className="w-3.5 h-3.5" />
              <span className="text-[10px] uppercase tracking-tighter">Hạng {rank}</span>
            </div>
          )}

          {/* Quick QR Hover Overlay */}
          <div 
            onClick={(e) => {
              e.stopPropagation();
              downloadQR(e, downloadRef);
            }}
            className="absolute inset-x-0 bottom-0 bg-white/95 backdrop-blur-md p-4 flex flex-col items-center justify-center translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-out border-t border-slate-100 shadow-2xl cursor-pointer group/qr"
          >
            <QRCodeCanvas
              value={`${window.location.origin}?bookId=${book.id}`}
              size={80}
              level="H"
              includeMargin={false}
              className="rounded-lg shadow-sm group-hover/qr:scale-110 transition-transform"
            />
            <p className="mt-2 text-[8px] font-black text-blue-600 uppercase tracking-widest flex items-center gap-1">
              <Download className="w-2 h-2" /> Click để tải QR
            </p>
          </div>
          
          {/* Top Actions - QR & Share (Right) */}
          <div className="absolute top-3 right-3 flex flex-col gap-2 md:opacity-0 group-hover:opacity-100 transition-all duration-300 z-10">
            <button 
              onClick={handleQRClick}
              className="p-2.5 bg-white/95 backdrop-blur shadow-xl rounded-2xl text-slate-700 hover:text-blue-600 hover:scale-110 transition-all border border-slate-100 active:scale-95"
              title="Xem và tải Mã QR"
            >
              <QrCode className="w-4 h-4" />
            </button>
            <button 
              onClick={(e) => downloadQR(e, downloadRef)}
              className="p-2.5 bg-white/95 backdrop-blur shadow-xl rounded-2xl text-slate-700 hover:text-indigo-600 hover:scale-110 transition-all border border-slate-100 active:scale-95"
              title="Tải nhanh mã QR"
            >
              <Download className="w-4 h-4" />
            </button>
          </div>

          {/* Top Actions - Tools & Admin (Left) */}
          <div className="absolute top-3 left-3 flex flex-col gap-2 md:opacity-0 group-hover:opacity-100 transition-all duration-300 z-10">
            <button 
              onClick={handleShare}
              className="p-2.5 bg-white/95 backdrop-blur shadow-xl rounded-2xl text-slate-700 hover:text-blue-600 hover:scale-110 transition-all border border-slate-100 active:scale-95"
              title="Chia sẻ sách"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button 
              onClick={handleToggleWishlist}
              className={cn(
                "p-2.5 backdrop-blur shadow-xl rounded-2xl transition-all border active:scale-95",
                isTracked 
                  ? "bg-rose-500 text-white border-rose-400 hover:bg-rose-600 scale-110" 
                  : "bg-white/95 text-slate-700 border-slate-100 hover:text-rose-500 hover:scale-110"
              )}
              title={isTracked ? "Bỏ theo dõi" : "Theo dõi sách"}
            >
              <Bookmark className={cn("w-4 h-4", isTracked && "fill-current")} />
            </button>
            <AnimatePresence>
              {copied && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.8, x: 10 }}
                  animate={{ opacity: 1, scale: 1, x: 0 }}
                  exit={{ opacity: 0, scale: 0.8, x: 10 }}
                  className="absolute left-full ml-3 top-0 px-3 py-1.5 bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest rounded-xl shadow-2xl whitespace-nowrap z-50 ring-4 ring-white"
                >
                  Đã sao chép!
                </motion.div>
              )}
            </AnimatePresence>
            {canEditCover && (
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                disabled={isUploading}
                className="p-2.5 bg-white/95 backdrop-blur shadow-xl rounded-2xl text-slate-700 hover:text-blue-600 hover:scale-110 transition-all border border-slate-100 active:scale-95 disabled:opacity-50"
                title="Thay đổi ảnh bìa"
              >
                {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
              </button>
            )}
            <button 
              onClick={(e) => {
                e.stopPropagation();
                setShowReportModal(true);
              }}
              className="p-2.5 bg-white/95 backdrop-blur shadow-xl rounded-2xl text-slate-700 hover:text-red-500 hover:scale-110 transition-all border border-slate-100 active:scale-105"
              title="Báo lỗi sách"
            >
              <AlertTriangle className="w-4 h-4" />
            </button>
            {isAdmin && (
              <div className="relative">
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowColorPicker(!showColorPicker);
                  }}
                  className="p-2.5 bg-white/95 backdrop-blur shadow-xl rounded-2xl text-slate-700 hover:text-blue-600 hover:scale-110 transition-all border border-slate-100 active:scale-95"
                  title="Chọn màu nền"
                >
                  <Tag className="w-4 h-4" />
                </button>
                
                <AnimatePresence>
                  {showColorPicker && (
                    <motion.div 
                      initial={{ scale: 0.8, opacity: 0, x: -10 }}
                      animate={{ scale: 1, opacity: 1, x: 0 }}
                      exit={{ scale: 0.8, opacity: 0, x: -10 }}
                      className="absolute left-full ml-2 top-0 bg-white rounded-2xl p-2 shadow-2xl border border-slate-100 flex flex-col gap-2 z-50 min-w-24 mt-[100%]"
                      style={{ transform: 'translateY(-100%)' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="grid grid-cols-3 gap-1.5">
                        {CARD_COLORS.map((c) => (
                          <button
                            key={c.value}
                            onClick={() => handleUpdateColor(c.value)}
                            className={cn(
                              "w-6 h-6 rounded-lg border border-slate-200 transition-transform hover:scale-110",
                              book.cardColor === c.value && "ring-2 ring-blue-400"
                            )}
                            style={{ backgroundColor: c.value }}
                            title={c.name}
                          />
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
            {isAdmin && (
              <button 
                onClick={(e) => {
                   e.stopPropagation();
                   handleConfirmDelete(e);
                }}
                className="p-2.5 bg-red-50/95 backdrop-blur shadow-xl rounded-2xl text-red-500 hover:bg-red-500 hover:text-white transition-all border border-red-100 active:scale-95"
                title="Xóa sách"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="absolute bottom-3 left-3 flex flex-col items-start gap-1 z-10 group-hover:opacity-0 transition-opacity">
            <div className={cn(
              "px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider shadow-sm",
              isAvailable ? "bg-emerald-500 text-white" : "bg-red-500 text-white"
            )}>
              {isAvailable ? 'Sẵn sàng' : 'Hết sách'}
            </div>
            <div className="px-1.5 py-0.5 bg-white/90 backdrop-blur-sm rounded-md text-[8px] font-black text-slate-600 shadow-sm border border-slate-100/50">
              {book.available}/{book.quantity} cuốn
            </div>
            <div className={cn(
              "px-1.5 py-0.5 rounded-md text-[8px] font-black uppercase tracking-wider shadow-sm border",
              (book.type === 'digital' || book.isDigital) ? "bg-purple-600 text-white border-purple-400" : "bg-white text-slate-700 border-slate-200"
            )}>
              {(book.type === 'digital' || book.isDigital) ? 'E-Book / Số' : 'Sách Giấy'}
            </div>
          </div>
        </div>


        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <p className="text-[10px] font-bold text-blue-600 uppercase tracking-widest flex items-center gap-1">
              <Tag className="w-3 h-3" /> {book.category}
            </p>
            {book.averageRating !== undefined && book.averageRating > 0 && (
              <div className="flex items-center gap-0.5 bg-amber-50 px-1.5 py-0.5 rounded-lg border border-amber-100">
                <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-500" />
                <span className="text-[9px] font-black text-amber-700">
                  {book.averageRating.toFixed(1)}
                </span>
              </div>
            )}
            {book.ageGroup && (
              <p className={cn(
                "text-[10px] font-bold uppercase tracking-widest flex items-center gap-1 px-2 py-0.5 rounded-lg",
                book.ageGroup === 'Mầm non' ? "bg-pink-50 text-pink-600" :
                book.ageGroup === 'Tiểu học' ? "bg-emerald-50 text-emerald-600" :
                (book.ageGroup === 'Trung học cơ sở' || book.ageGroup === 'Trung học phổ thông') ? "bg-blue-50 text-blue-600" : "bg-slate-50 text-slate-600"
              )}>
                <GraduationCap className="w-3 h-3" /> {book.ageGroup}
              </p>
            )}
          </div>
          <h3 className="font-bold text-slate-800 line-clamp-1 leading-tight group-hover:text-blue-700 transition-colors">
            {book.title}
          </h3>
          <p className="text-xs text-slate-500 font-medium mb-1">{book.author}</p>
          
          <div className="flex items-center gap-1 mb-2">
            {[1, 2, 3, 4, 5].map((star) => {
              const userRating = book.ratings?.find(r => r.userId === profile?.uid)?.rating || 0;
              const isActive = (hoverRating || userRating) >= star;
              return (
                <Star
                  key={star}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRate(star);
                  }}
                  className={cn(
                    "w-3.5 h-3.5 cursor-pointer transition-all",
                    isActive ? "text-amber-500 fill-amber-500 scale-110" : "text-slate-200"
                  )}
                />
              );
            })}
            {book.totalRatings && book.totalRatings > 0 ? (
              <span className="text-[10px] text-slate-400 font-medium ml-1">
                {book.averageRating?.toFixed(1) || '0.0'} ({book.totalRatings})
              </span>
            ) : (
              <span className="text-[10px] text-slate-300 font-medium ml-1 italic">
                Chưa có đánh giá
              </span>
            )}
          </div>
          
          {book.description && (
            <motion.p 
              layout
              className={cn(
                "text-[11px] text-slate-500 leading-relaxed italic pt-1",
                isHovered ? "" : "line-clamp-2"
              )}
            >
              {book.description}
            </motion.p>
          )}

          <AnimatePresence>
            {isHovered && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden pt-2 border-t border-slate-50 mt-2 space-y-1"
              >
                <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                  <span>NXB:</span>
                  <span className="text-slate-600 font-bold">{book.publisher || 'N/A'}</span>
                </div>
                <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
                  <span>Năm XB:</span>
                  <span className="text-slate-600 font-bold">{book.publishYear || 'N/A'}</span>
                </div>
                {!book.description && (
                  <p className="text-[10px] text-slate-500 italic">Chưa có mô tả cho cuốn sách này.</p>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex items-center flex-wrap gap-3 pt-2">
            {book.description && (
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  onClick(book);
                }}
                className="text-[10px] font-bold text-blue-600 hover:text-blue-800 hover:underline transition-all flex items-center gap-1"
              >
                Chi tiết
              </button>
            )}

            <button 
              onClick={(e) => {
                e.stopPropagation();
                setShowQR(true);
              }}
              className="px-3 py-1.5 bg-indigo-50 text-indigo-600 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-indigo-600 hover:text-white transition-all flex items-center gap-1.5 shadow-sm active:scale-95 shrink-0"
            >
              <QrCode className="w-3.5 h-3.5" />
              Mã QR
            </button>

            <button 
              onClick={(e) => {
                e.stopPropagation();
                setShowReportModal(true);
              }}
              className="text-[10px] font-bold text-red-600 hover:text-red-800 hover:underline transition-all flex items-center gap-1"
            >
              <AlertTriangle className="w-3 h-3" />
              Báo lỗi
            </button>

            <div className="ml-auto flex items-center flex-wrap justify-end gap-2">
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  setShowComments(!showComments);
                }}
                className={cn(
                  "flex items-center gap-1 text-[10px] font-bold transition-all p-1.5 rounded-lg shrink-0",
                  showComments ? "text-blue-600 bg-blue-50" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                )}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span className="sr-only">Bình luận</span>
                {book.comments?.length || 0}
              </button>

              <button 
                onClick={handleToggleWishlist}
                className={cn(
                  "px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 shadow-sm active:scale-95 shrink-0 border",
                  isTracked 
                    ? "bg-rose-100 text-rose-600 border-rose-200" 
                    : "bg-slate-50 text-slate-500 border-slate-100 hover:bg-slate-100 hover:text-slate-700"
                )}
              >
                <Bookmark className={cn("w-3 h-3", isTracked && "fill-current")} />
                {isTracked ? 'Đang theo dõi' : 'Theo dõi'}
              </button>

              {isAdmin && (
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    handleConfirmDelete(e);
                  }}
                  className="px-3 py-1.5 bg-red-50 text-red-600 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-red-600 hover:text-white transition-all flex items-center gap-1.5 shadow-sm active:scale-95 shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                  Xóa
                </button>
              )}

              {!profile ? (
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    toast('Vui lòng đăng nhập để mượn sách!', 'info');
                  }}
                  className="px-4 py-1.5 bg-slate-100 text-slate-500 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-slate-200 transition-all flex items-center gap-1.5 shadow-sm active:scale-95"
                >
                  <BookIcon className="w-3 h-3" />
                  Đăng nhập
                </button>
              ) : isAvailable ? (
                <button 
                  disabled={isSubmitting}
                  onClick={async (e) => {
                    e.stopPropagation();
                    
                    if (book.isDigital && book.digitalUrl) {
                      setShowEbookModal(true);
                      await logActivity({
                        userId: profile.uid,
                        userName: profile.displayName || profile.email,
                        action: 'Mượn E-Book',
                        details: `Đọc sách điện tử: ${book.title}`,
                        type: 'borrow'
                      });
                      return;
                    }

                    if (confirm(`Bạn muốn mượn cuốn sách "${book.title}"?`)) {
                      setIsSubmitting(true);
                      try {
                        const borrowRef = collection(db, 'borrowings');
                        const returnDate = new Date();
                        returnDate.setDate(returnDate.getDate() + 14);

                        await addDoc(borrowRef, {
                          userId: profile.uid,
                          userName: profile.displayName || profile.email,
                          userEmail: profile.email,
                          bookId: book.id,
                          bookTitle: book.title,
                          status: 'requested',
                          borrowDate: new Date().toISOString(),
                          dueDate: returnDate.toISOString(),
                          createdAt: new Date().toISOString()
                        });

                        await updateDoc(doc(db, 'books', book.id), {
                          available: book.available - 1
                        });

                        await logActivity({
                          userId: profile.uid,
                          userName: profile.displayName || profile.email,
                          action: 'Yêu cầu mượn sách',
                          details: `Yêu cầu mượn: ${book.title}`,
                          type: 'borrow'
                        });

                        toast('Yêu cầu mượn sách đã được gửi đi và đang chờ duyệt!', 'success');
                      } catch (err) {
                        console.error(err);
                        toast('Có lỗi xảy ra khi gửi yêu cầu mượn.', 'error');
                      } finally {
                        setIsSubmitting(false);
                      }
                    }
                  }}
                  className="px-4 py-1.5 bg-blue-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-blue-700 transition-all flex items-center gap-1.5 shadow-sm active:scale-95 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <BookIcon className="w-3 h-3" />
                  )}
                  Mượn sách
                </button>
              ) : (
                <button 
                  disabled
                  className="px-4 py-1.5 bg-slate-100 text-slate-400 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm opacity-60 cursor-not-allowed"
                >
                  <AlertTriangle className="w-3 h-3" />
                  Hết sách
                </button>
              )}
            </div>
          </div>

          <AnimatePresence>
            {showComments && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden border-t border-slate-50 mt-3"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="pt-3 space-y-3">
                  <div className="max-h-[220px] overflow-y-auto pr-1 space-y-3 scrollbar-thin scrollbar-thumb-slate-200">
                    {book.comments && book.comments.length > 0 ? (
                      [...book.comments].reverse().map((c, i) => (
                        <div key={i} className="flex gap-2.5">
                          <img 
                            src={c.userPhotoURL || `https://ui-avatars.com/api/?name=${c.userName}&background=random`} 
                            alt={c.userName}
                            className="w-7 h-7 rounded-lg object-cover shadow-sm bg-white shrink-0 border border-slate-100"
                          />
                          <div className="flex-1 min-w-0 bg-slate-50 rounded-2xl p-2.5 overflow-hidden">
                            <div className="flex items-center justify-between gap-2 mb-0.5">
                              <span className="text-[11px] font-bold text-slate-900 truncate max-w-[100px]">{c.userName}</span>
                              <span className="text-[9px] font-medium text-slate-400 shrink-0">
                                {formatDistanceToNow(new Date(c.timestamp), { addSuffix: true, locale: vi })}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 leading-relaxed break-words whitespace-pre-wrap">{c.text}</p>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-6">
                        <MessageSquare className="w-8 h-8 text-slate-100 mx-auto mb-2" />
                        <p className="text-[10px] text-slate-400 font-medium italic">Chưa có bình luận nào. Hãy trở thành người đầu tiên!</p>
                      </div>
                    )}
                  </div>

                  {profile ? (
                    <form onSubmit={handleAddComment} className="relative flex items-center gap-2 pt-1 border-t border-slate-50">
                      <img 
                        src={profile.photoURL || `https://ui-avatars.com/api/?name=${profile.displayName || profile.email}&background=random`} 
                        className="w-7 h-7 rounded-lg object-cover border border-slate-100"
                        alt="My profile"
                      />
                      <div className="relative flex-1">
                        <input 
                          type="text"
                          required
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          placeholder="Viết bình luận của bạn..."
                          className="w-full pl-3 pr-10 py-2 bg-slate-50 border border-slate-100 rounded-xl text-[11px] font-medium focus:ring-2 focus:ring-blue-100 outline-none transition-all placeholder:text-slate-400"
                        />
                        <button 
                          type="submit"
                          disabled={isSubmitting || !commentText.trim()}
                          className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 text-blue-600 hover:text-blue-700 disabled:text-slate-300 transition-colors"
                        >
                          {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="text-[9px] text-slate-400 text-center font-bold uppercase tracking-wider bg-slate-50 py-2 rounded-lg">
                      Đăng nhập để bình luận
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-50 grid grid-cols-2 gap-2">
          <div className="flex items-center gap-1.5 text-slate-400">
            <MapPin className="w-3.5 h-3.5" />
            <span className="text-[11px] font-medium">{book.location}</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-400 justify-end">
            <Bookmark className="w-3.5 h-3.5 text-blue-400" />
            <span className="text-[11px] font-black text-blue-600">{borrowCount}</span>
            <div className="w-px h-3 bg-slate-100 mx-1" />
            <Clock className="w-3.5 h-3.5" />
            <span className="text-[11px] font-medium">{book.available}/{book.quantity}</span>
          </div>
        </div>
        
        {book.isDigital && book.digitalUrl && (
          <button 
            onClick={(e) => {
              e.stopPropagation();
              setShowEbookModal(true);
            }}
            className="mt-3 w-full py-2 bg-blue-50 text-blue-600 text-[10px] font-bold uppercase tracking-wider rounded-xl hover:bg-blue-600 hover:text-white transition-all shadow-sm flex items-center justify-center gap-2"
          >
            <Eye className="w-3.5 h-3.5" />
            Đọc sách điện tử
          </button>
        )}

        <ReportBookModal 
          isOpen={showReportModal}
          onClose={() => setShowReportModal(false)}
          profile={profile}
          initialBookId={book.id}
          initialBookTitle={book.title}
        />
      </motion.div>

      <AnimatePresence>
        {showEbookModal && (
          <div className="fixed inset-0 z-[140] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowEbookModal(false)}
              className="absolute inset-0 bg-indigo-950/40 backdrop-blur-md"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-white p-8 rounded-[40px] shadow-2xl max-w-sm w-full text-center border border-indigo-50"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-20 h-20 bg-indigo-50 rounded-[32px] flex items-center justify-center mx-auto mb-6">
                <Sparkles className="w-10 h-10 text-indigo-600 animate-pulse" />
              </div>

              <h3 className="text-2xl font-black text-slate-900 mb-3 tracking-tight">E-Book Sẵn Sàng!</h3>
              <p className="text-sm text-slate-500 font-medium mb-8 leading-relaxed">
                Bạn đã mượn thành công phiên bản điện tử của cuốn sách <span className="text-indigo-600 font-bold">"{book.title}"</span>. Bạn có thể xem trực tuyến hoặc tải xuống ngay bây giờ.
              </p>

              <div className="space-y-3">
                <a 
                  href={book.digitalUrl} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold shadow-xl shadow-indigo-100 hover:bg-indigo-700 transition-all flex items-center justify-center gap-2 uppercase tracking-widest text-[10px]"
                >
                  <Eye className="w-4 h-4" /> Đọc Trực Tuyến
                </a>
                <button
                  onClick={() => setShowEbookModal(false)}
                  className="w-full py-4 bg-slate-50 text-slate-500 rounded-2xl font-bold hover:bg-slate-100 transition-all text-[10px] uppercase tracking-widest"
                >
                  Đóng
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {showConfirmDelete && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowConfirmDelete(false)}
              className="absolute inset-0 bg-red-950/20 backdrop-blur-md"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-white p-8 rounded-[40px] shadow-2xl max-w-sm w-full text-center border border-red-50"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-20 h-20 bg-red-50 rounded-[32px] flex items-center justify-center mx-auto mb-6">
                <AlertTriangle className="w-10 h-10 text-red-500" />
              </div>

              <h3 className="text-2xl font-black text-blue-950 mb-3 tracking-tight">Xác nhận xóa?</h3>
              <p className="text-sm text-slate-500 font-medium mb-8 leading-relaxed">
                Bạn có chắc chắn muốn xóa cuốn sách <span className="text-red-600 font-bold">"{book.title}"</span>? Hành động này không thể hoàn tác.
              </p>

              <div className="grid grid-cols-2 gap-4">
                <button
                  onClick={() => setShowConfirmDelete(false)}
                  className="py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                  disabled={isDeletingState}
                >
                  Hủy bỏ
                </button>
                <button
                  onClick={handleDelete}
                  disabled={isDeletingState}
                  className="py-4 bg-red-600 text-white rounded-2xl font-bold shadow-xl shadow-red-200 hover:bg-red-700 transition-all flex items-center justify-center gap-2"
                >
                  {isDeletingState ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Đang xóa...
                    </>
                  ) : (
                    'Đúng, xóa đi'
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {showQR && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowQR(false)}
              className="absolute inset-0 bg-blue-950/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-white p-8 rounded-[32px] shadow-2xl max-w-sm w-full text-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button 
                onClick={() => setShowQR(false)}
                className="absolute top-4 right-4 p-2 bg-slate-50 text-slate-400 hover:text-slate-600 rounded-xl transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="mb-6">
                <h3 className="text-xl font-black text-blue-950 mb-2">Mã QR Sách</h3>
                <p className="text-xs text-slate-500 font-medium">{book.title}</p>
              </div>

              <div 
                className="bg-slate-50 p-6 rounded-3xl inline-block mb-6 relative cursor-pointer group/modal-qr"
                onClick={(e) => downloadQR(e, qrRef)}
                title="Nhấp để tải xuống mã QR"
              >
                <QRCodeCanvas
                  ref={qrRef}
                  value={`${window.location.origin}?bookId=${book.id}`}
                  size={200}
                  level="H"
                  includeMargin={true}
                  className="rounded-xl shadow-inner bg-white p-2 group-hover/modal-qr:scale-[1.02] transition-transform"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-blue-600/0 group-hover/modal-qr:bg-blue-600/5 transition-colors rounded-3xl">
                  <Download className="w-10 h-10 text-white opacity-0 group-hover/modal-qr:opacity-100 transition-opacity drop-shadow-lg" />
                </div>
              </div>

              <button
                onClick={(e) => downloadQR(e, qrRef)}
                className="w-full py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all flex items-center justify-center gap-2"
              >
                <Download className="w-5 h-5" /> Tải xuống mã QR
              </button>
              
              <p className="mt-4 text-[10px] text-slate-400 font-bold uppercase tracking-widest leading-relaxed">
                Quét mã này để truy cập trực tiếp <br /> trang thông tin chi tiết của cuốn sách
              </p>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
