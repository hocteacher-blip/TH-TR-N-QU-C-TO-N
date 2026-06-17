import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../App';
import { useBorrowings, useBooks, useUsers } from '../../hooks/useData';
import { addDoc, collection, doc, updateDoc, increment, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, logActivity } from '../../lib/firebase';
import { QrCode, Clock, CheckCircle2, AlertCircle, Calendar, User, Book as BookIcon, Check, X, Loader2, ArrowRight, Filter, Search, ChevronDown, FileDown, History, Zap, AlertTriangle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn, formatDate, exportToCSV } from '../../lib/utils';
import { Borrowing } from '../../types';

interface BorrowingsSectionProps {
  isAdminView?: boolean;
  onOpenReport?: (id?: string, title?: string) => void;
  defaultMainTab?: 'active' | 'history';
}

export function BorrowingsSection({ isAdminView, onOpenReport, defaultMainTab = 'active' }: BorrowingsSectionProps) {
  const { profile } = useAuth();
  const { borrowings, loading: borrowingsLoading } = useBorrowings(isAdminView ? undefined : profile?.uid);
  const { books } = useBooks();
  const { users } = useUsers(profile?.role);
  
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scanMode, setScanMode] = useState<'checkout' | 'checkin'>('checkout');
  const [identifiedUser, setIdentifiedUser] = useState<any | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [viewTab, setViewTab] = useState<'all' | 'personal'>(isAdminView ? 'all' : 'personal');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateRangeFilter, setDateRangeFilter] = useState<string>('all');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [mainTab, setMainTab] = useState<'active' | 'history'>(defaultMainTab);
  const [historySort, setHistorySort] = useState<{ key: keyof Borrowing; direction: 'asc' | 'desc' }>({
    key: 'returnDate',
    direction: 'desc'
  });

  const filteredBorrowings = useMemo(() => {
    let result = borrowings;

    // Filter by view tab
    if (viewTab === 'personal') {
      result = result.filter(b => b.userId === profile?.uid);
    }

    // Search filter
    if (searchTerm) {
      const lowerSearch = searchTerm.toLowerCase();
      result = result.filter(b => 
        b.bookTitle.toLowerCase().includes(lowerSearch) || 
        b.userName.toLowerCase().includes(lowerSearch)
      );
    }

    // Status filter
    if (statusFilter !== 'all') {
      result = result.filter(b => b.status === statusFilter);
    }

    // Date range filter
    if (dateRangeFilter !== 'all') {
      const now = new Date();
      let start: Date | null = null;
      let end: Date | null = null;

      if (dateRangeFilter === '7days') {
        start = new Date();
        start.setDate(now.getDate() - 7);
        start.setHours(0, 0, 0, 0);
      } else if (dateRangeFilter === 'thisMonth') {
        start = new Date(now.getFullYear(), now.getMonth(), 1);
        start.setHours(0, 0, 0, 0);
      } else if (dateRangeFilter === 'custom' && customStartDate && customEndDate) {
        start = new Date(customStartDate);
        start.setHours(0, 0, 0, 0);
        end = new Date(customEndDate);
        end.setHours(23, 59, 59, 999);
      }

      if (start) {
        result = result.filter(b => {
          const borrowDate = new Date(b.borrowDate);
          if (end) {
            return borrowDate >= start! && borrowDate <= end;
          }
          return borrowDate >= start!;
        });
      }
    }
    
    if (!isAdminView) return result;
    
    // If teacher, only show their students
    if (profile?.role === 'teacher') {
      const teacherClassId = profile.classId;
      const myStudentsUids = users.filter(u => u.classId === teacherClassId).map(u => u.uid);
      result = result.filter(b => myStudentsUids.includes(b.userId));
    } else if (profile?.role === 'admin' || profile?.role === 'superadmin') {
      // Admins see all, but can filter by class
      if (classFilter !== 'all') {
        const classStudentsUids = users.filter(u => u.classId === classFilter).map(u => u.uid);
        result = result.filter(b => classStudentsUids.includes(b.userId));
      }
    }
    
    return result;
  }, [borrowings, users, profile, isAdminView, classFilter, statusFilter, searchTerm]);

  const loading = borrowingsLoading;

  const [selectedDueDate, setSelectedDueDate] = useState<string>(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString());

  // Auto-update overdue status
  useEffect(() => {
    if (isAdminView && borrowings.length > 0) {
      const checkOverdue = async () => {
        const now = new Date();
        const batch = writeBatch(db);
        let updatedCount = 0;
        
        borrowings.forEach(b => {
          if (b.status === 'borrowed' && new Date(b.dueDate) < now) {
            batch.update(doc(db, 'borrowings', b.id), { status: 'overdue' });
            updatedCount++;
          }
        });
        
        if (updatedCount > 0) {
          await batch.commit();
        }
      };
      checkOverdue();
    }
  }, [borrowings, isAdminView]);

  const handleUpdateStatus = async (id: string, bookId: string, newStatus: Borrowing['status'], userId?: string, extraData?: { notes?: string, penaltyAmount?: number }) => {
    try {
      const borrowing = borrowings.find(b => b.id === id);
      if (!borrowing) return;
      
      const oldStatus = borrowing.status;
      const batch = writeBatch(db);
      
      const updateData: any = {
        status: newStatus,
        returnDate: ['returned', 'lost', 'rejected'].includes(newStatus) ? new Date().toISOString() : null,
        approvedBy: profile?.displayName,
        ...(extraData || {})
      };

      batch.update(doc(db, 'borrowings', id), updateData);

      const bookRef = doc(db, 'books', bookId);

      // LOGIC FOR INVENTORY ADJUSTMENT
      if (oldStatus === 'requested' && (newStatus === 'borrowed' || newStatus === 'overdue')) {
        batch.update(bookRef, { available: increment(-1) });
      }
      
      if ((oldStatus === 'borrowed' || oldStatus === 'overdue') && newStatus === 'returned') {
        batch.update(bookRef, { available: increment(1) });
        if (userId) {
          batch.update(doc(db, 'users', userId), { readingPoints: increment(10) });
        }
      }
      
      if ((oldStatus === 'borrowed' || oldStatus === 'overdue') && newStatus === 'lost') {
        batch.update(bookRef, { 
          quantity: increment(-1),
          lostCount: increment(1)
        });
      }

      await batch.commit();

      await logActivity({
        userId: profile!.uid,
        userName: profile!.displayName,
        action: 'Cập nhật mượn trả',
        details: `Cập nhật trạng thái từ ${oldStatus} sang ${newStatus} cho sách: ${borrowing.bookTitle}`,
        type: 'borrow'
      });
    } catch (e) {
      console.error(e);
      alert('Có lỗi xảy ra khi cập nhật trạng thái.');
    }
  };

  const handleDirectBorrow = async (bookId: string, bookTitle: string, targetUserId: string, targetUserName: string) => {
    setIsProcessing(true);
    try {
      // 1. Create the borrowing record
      await addDoc(collection(db, 'borrowings'), {
        bookId,
        bookTitle,
        userId: targetUserId,
        userName: targetUserName,
        borrowDate: new Date().toISOString(),
        dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'borrowed',
        approvedBy: profile?.displayName,
      });

      // 2. Decrement availability
      await updateDoc(doc(db, 'books', bookId), { available: increment(-1) });

      // 3. Log activity
      await logActivity({
        userId: profile!.uid,
        userName: profile!.displayName,
        action: 'Mượn trực tiếp',
        details: `Cho mượn trực tiếp: ${bookTitle} cho ${targetUserName}`,
        type: 'borrow'
      });

      alert(`Đã cho mượn thành công cuốn "${bookTitle}"!`);
      setIdentifiedUser(null);
      setIsScannerOpen(false);
    } catch (e) {
      console.error(e);
      alert('Lỗi khi xử lý mượn sách.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDirectReturn = async (bookId: string) => {
    // Find the active borrowing for this book
    const activeLoan = borrowings.find(b => b.bookId === bookId && (b.status === 'borrowed' || b.status === 'overdue'));
    if (!activeLoan) {
      alert('Không tìm thấy bản ghi mượn đang hoạt động cho sách này.');
      return;
    }
    await handleUpdateStatus(activeLoan.id, activeLoan.bookId, 'returned', activeLoan.userId);
    alert('Đã thu hồi sách thành công!');
    setIsScannerOpen(false);
  };

  const handleExportCSV = () => {
    const headers = [
      { key: 'bookTitle', label: 'Tên sách (Book Title)' },
      { key: 'userName', label: 'Người mượn (User Name)' },
      { key: 'borrowDateFormatted', label: 'Ngày mượn (Borrow Date)' },
      { key: 'dueDateFormatted', label: 'Hạn trả (Due Date)' },
      { key: 'returnDateFormatted', label: 'Ngày trả (Return Date)' },
      { key: 'statusLabel', label: 'Trạng thái (Status)' }
    ];

    const targetData = mainTab === 'active' ? activeBorrowings : historyData;

    const data = targetData.map(b => ({
      ...b,
      borrowDateFormatted: b.borrowDate ? formatDate(b.borrowDate) : '',
      dueDateFormatted: b.dueDate ? formatDate(b.dueDate) : '',
      returnDateFormatted: b.returnDate ? formatDate(b.returnDate) : '',
      statusLabel: b.status === 'requested' ? 'Chờ duyệt' :
                   b.status === 'borrowed' ? 'Đang mượn' :
                   b.status === 'overdue' ? 'Quá hạn' :
                   b.status === 'returned' ? 'Đã trả' :
                   b.status === 'lost' ? 'Báo mất' : 'Đã từ chối'
    }));

    exportToCSV(data, `bao-cao-muon-tra-${mainTab === 'active' ? 'hien-tai' : 'lich-su'}-${new Date().toISOString().split('T')[0]}`, headers);
  };

  const activeBorrowings = useMemo(() => filteredBorrowings.filter(b => b.status === 'borrowed' || b.status === 'overdue'), [filteredBorrowings]);
  const pendingRequests = useMemo(() => filteredBorrowings.filter(b => b.status === 'requested'), [filteredBorrowings]);

  const historyData = useMemo(() => {
    const history = filteredBorrowings.filter(b => ['returned', 'lost', 'rejected'].includes(b.status));
    
    return [...history].sort((a, b) => {
      const key = historySort.key;
      let aVal = (a[key] || '');
      let bVal = (b[key] || '');
      
      // Special handling for dates if needed, but ISO strings sort fine
      const modifier = historySort.direction === 'asc' ? 1 : -1;
      return aVal > bVal ? 1 * modifier : -1 * modifier;
    });
  }, [filteredBorrowings, historySort]);

  const requestHistorySort = (key: keyof Borrowing) => {
    setHistorySort(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'desc' ? 'asc' : 'desc'
    }));
  };

  return (
    <div className="space-y-8 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-black text-blue-950 tracking-tight">
            {isAdminView ? 'Quản Lý Mượn Trả' : 'Lịch Sử Mượn Sách'}
          </h2>
          <div className="flex items-center gap-4 mt-2">
            {isAdminView && (
              <div className="flex p-1 bg-slate-100 rounded-xl">
                <button
                  onClick={() => setViewTab('all')}
                  className={cn(
                    "px-4 py-1.5 rounded-lg text-xs font-bold transition-all",
                    viewTab === 'all' ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  Tất cả
                </button>
                <button
                  onClick={() => setViewTab('personal')}
                  className={cn(
                    "px-4 py-1.5 rounded-lg text-xs font-bold transition-all",
                    viewTab === 'personal' ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  Của tôi
                </button>
              </div>
            )}
            <p className="text-slate-500 font-medium text-sm">
              {isAdminView 
                ? (viewTab === 'all' ? 'Phê duyệt yêu cầu và theo dõi tình trạng mượn trả toàn hệ thống.' : 'Xem lại lịch sử mượn sách của cá nhân bạn.')
                : 'Theo dõi các cuốn sách bạn đang mượn và đã đọc.'}
            </p>
          </div>
        </div>
        
        <div className="flex flex-wrap gap-3">
          {isAdminView ? (
            <>
              {profile?.role === 'teacher' ? (
                <div className="flex items-center gap-2 px-4 py-2 bg-purple-50 text-purple-700 rounded-xl border border-purple-100">
                  <span className="text-[10px] font-black uppercase tracking-widest">Đang quản lý lớp:</span>
                  <span className="text-sm font-bold">{profile.classId || 'Chưa thiết lập'}</span>
                </div>
              ) : (
                  <div className="relative">
                    <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <select
                      value={classFilter}
                      onChange={(e) => setClassFilter(e.target.value)}
                      className="pl-10 pr-8 py-3 bg-white border border-slate-200 rounded-2xl text-xs font-bold focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none"
                    >
                      <option value="all">Tất cả lớp học</option>
                      {[...new Set(users.map(u => u.classId).filter(Boolean))].sort().map(clsId => (
                        <option key={clsId as string} value={clsId as string}>Lớp {clsId as string}</option>
                      ))}
                    </select>
                  </div>
              )}

              <button 
                onClick={() => {
                  setScanMode('checkin');
                  setIsScannerOpen(true);
                }}
                className="flex items-center gap-2 px-6 py-4 bg-emerald-100 text-emerald-700 rounded-2xl font-bold hover:bg-emerald-200 transition-all border border-emerald-200"
              >
                <CheckCircle2 className="w-5 h-5" /> Trả sách nhanh
              </button>
              <button 
                onClick={() => {
                  setScanMode('checkout');
                  setIdentifiedUser(null);
                  setIsScannerOpen(true);
                }}
                className="flex items-center gap-2 px-6 py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all"
              >
                <QrCode className="w-5 h-5" /> Mượn sách nhanh
              </button>
            </>
          ) : (
            <button 
              onClick={() => setIsScannerOpen(true)}
              className="flex items-center gap-2 px-6 py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all"
            >
              <QrCode className="w-5 h-5" /> Quét mã mượn nhanh
            </button>
          )}

          <button 
            onClick={handleExportCSV}
            className={cn(
              "flex items-center gap-2 px-4 rounded-2xl font-bold transition-all text-xs",
              isAdminView 
                ? "py-2 bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 self-center" 
                : "py-4 bg-slate-100 text-slate-600 hover:bg-slate-200"
            )}
          >
            <FileDown className="w-4 h-4" /> Xuất CSV
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 items-stretch lg:items-center bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm transition-all hover:shadow-md">
        <div className="relative flex-1 group">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-blue-600 transition-colors" />
          <input 
            type="text" 
            placeholder="Tìm theo tên sách, tên người mượn..."
            className="w-full pl-12 pr-4 py-4 bg-slate-50 border-transparent rounded-2xl text-sm font-semibold focus:bg-white focus:ring-4 focus:ring-blue-100/50 transition-all outline-none"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        
        <div className="relative group w-full lg:w-48 shrink-0">
          <Filter className={cn(
            "absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors",
            statusFilter !== 'all' ? "text-blue-600" : "text-slate-400"
          )} />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full pl-10 pr-10 py-4 bg-slate-50 border-transparent rounded-2xl text-[10px] font-black uppercase tracking-widest focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer"
          >
            <option value="all">Trạng thái</option>
            <option value="requested">Chờ duyệt</option>
            <option value="borrowed">Đang mượn</option>
            <option value="overdue">Quá hạn</option>
            <option value="returned">Đã trả</option>
            <option value="lost">Báo mất</option>
          </select>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>

        <div className="relative group w-full lg:w-48 shrink-0">
          <Calendar className={cn(
            "absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors",
            dateRangeFilter !== 'all' ? "text-blue-600" : "text-slate-400"
          )} />
          <select
            value={dateRangeFilter}
            onChange={(e) => setDateRangeFilter(e.target.value)}
            className="w-full pl-10 pr-10 py-4 bg-slate-50 border-transparent rounded-2xl text-[10px] font-black uppercase tracking-widest focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer"
          >
            <option value="all">Thời gian</option>
            <option value="7days">7 ngày qua</option>
            <option value="thisMonth">Tháng này</option>
            <option value="custom">Tùy chọn</option>
          </select>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>

        {dateRangeFilter === 'custom' && (
          <div className="flex flex-col sm:flex-row gap-2 shrink-0">
            <input 
              type="date"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              className="px-4 py-3 bg-slate-50 border-transparent rounded-2xl text-xs font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
            />
            <div className="self-center text-slate-400 text-[10px] font-black uppercase tracking-widest">đến</div>
            <input 
              type="date"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="px-4 py-3 bg-slate-50 border-transparent rounded-2xl text-xs font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
            />
          </div>
        )}
      </div>

      <div className="flex border-b border-slate-100">
        <button
          onClick={() => setMainTab('active')}
          className={cn(
            "px-8 py-4 text-sm font-bold transition-all relative",
            mainTab === 'active' ? "text-blue-600" : "text-slate-400 hover:text-slate-600"
          )}
        >
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4" />
            Đang mượn & Yêu cầu
          </div>
          {mainTab === 'active' && (
            <motion.div 
              layoutId="activeMainTab"
              className="absolute bottom-0 left-0 right-0 h-1 bg-blue-600 rounded-t-full"
            />
          )}
        </button>
        <button
          onClick={() => setMainTab('history')}
          className={cn(
            "px-8 py-4 text-sm font-bold transition-all relative",
            mainTab === 'history' ? "text-blue-600" : "text-slate-400 hover:text-slate-600"
          )}
        >
          <div className="flex items-center gap-2">
            <History className="w-4 h-4" />
            Lịch sử mượn trả
          </div>
          {mainTab === 'history' && (
            <motion.div 
              layoutId="activeMainTab"
              className="absolute bottom-0 left-0 right-0 h-1 bg-blue-600 rounded-t-full"
            />
          )}
        </button>
      </div>

      {mainTab === 'history' && !isAdminView && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Tổng lượt mượn</p>
            <div className="flex items-center gap-2">
              <BookIcon className="w-5 h-5 text-blue-600" />
              <p className="text-2xl font-black text-slate-800">{historyData.filter(h => h.status === 'returned').length}</p>
            </div>
          </div>
          <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Điểm đọc đã nhận</p>
            <div className="flex items-center gap-2">
              <Zap className="w-5 h-5 text-yellow-500 fill-yellow-500" />
              <p className="text-2xl font-black text-slate-800">{historyData.filter(h => h.status === 'returned').length * 10}</p>
            </div>
          </div>
          <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Vinh dự</p>
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-emerald-600" />
              <p className="text-2xl font-black text-slate-800">
                {historyData.filter(h => h.status === 'returned').length >= 10 ? 'Mọt Sách' : 'Người Đọc Mới'}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="md:col-span-2 space-y-8">
          {mainTab === 'active' ? (
            <section className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
              <div className="p-6 border-b border-slate-50 bg-slate-50/50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-blue-600" />
                  <h3 className="font-bold text-slate-800">
                    {isAdminView ? 'Danh sách mượn hiện tại' : 'Sách đang mượn'}
                  </h3>
                </div>
                <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-[10px] font-black uppercase tracking-widest">
                  {activeBorrowings.length} bản ghi
                </span>
              </div>
              
              <div className="divide-y divide-slate-50">
                {activeBorrowings.map((b) => (
                  <div key={b.id} className="p-6 flex flex-col sm:flex-row sm:items-center gap-4 hover:bg-slate-50 transition-colors">
                    <div className="w-12 h-12 bg-blue-50 rounded-2xl flex items-center justify-center text-blue-600 shrink-0">
                      <BookIcon className="w-6 h-6" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-slate-900 truncate">{b.bookTitle}</h4>
                        {b.status === 'overdue' && (
                          <span className="px-2 py-0.5 bg-red-100 text-red-600 rounded text-[9px] font-black uppercase">QUÁ HẠN</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1">
                        {viewTab !== 'personal' && (
                          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest flex items-center gap-1">
                            <User className="w-3 h-3" /> {b.userName}
                          </p>
                        )}
                        <p className="text-[10px] text-blue-600 font-bold uppercase tracking-widest flex items-center gap-1">
                          <Calendar className="w-3 h-3" /> {formatDate(b.borrowDate)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="text-right">
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest leading-none mb-1">Hạn trả</p>
                        <p className={cn(
                          "text-xs font-black",
                          new Date(b.dueDate) < new Date() ? "text-red-500" : "text-slate-700"
                        )}>
                          {formatDate(b.dueDate)}
                        </p>
                      </div>
                      {isAdminView ? (
                        <div className="flex flex-wrap gap-2">
                          <button 
                            onClick={() => {
                              const note = prompt('Ghi chú trả sách (nếu có):');
                              handleUpdateStatus(b.id, b.bookId, 'returned', b.userId, note ? { notes: note } : undefined);
                            }}
                            className="px-3 py-1.5 bg-green-500 text-white text-[10px] font-black uppercase tracking-wider rounded-xl hover:bg-green-600 transition-all shadow-sm active:scale-95 flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" /> Thu hồi
                          </button>
                          {b.status !== 'overdue' && (
                            <button 
                              onClick={() => {
                                const note = prompt('Lý do đánh dấu quá hạn:');
                                handleUpdateStatus(b.id, b.bookId, 'overdue', undefined, note ? { notes: note } : undefined);
                              }}
                              className="px-3 py-1.5 bg-orange-100 text-orange-700 text-[10px] font-black uppercase tracking-wider rounded-xl hover:bg-orange-200 transition-all border border-orange-200 flex items-center gap-1"
                            >
                              <AlertCircle className="w-3 h-3" /> Đánh dấu quá hạn
                            </button>
                          )}
                          <button 
                            onClick={() => {
                              const reason = prompt('Lý do báo mất hoặc chi tiết bồi thường (nếu có):');
                              if (confirm('Xác nhận báo mất sách này? Hệ thống sẽ trừ 1 vào tổng số lượng sách trong kho.')) {
                                handleUpdateStatus(b.id, b.bookId, 'lost', undefined, reason ? { notes: reason } : undefined);
                              }
                            }}
                            className="px-3 py-1.5 bg-red-50 text-red-600 text-[10px] font-black uppercase tracking-wider rounded-xl hover:bg-red-600 hover:text-white transition-all border border-red-100 flex items-center gap-1"
                          >
                            <X className="w-3 h-3" /> Mất
                          </button>
                        </div>
                      ) : (
                        <button 
                          onClick={() => onOpenReport?.(b.bookId, b.bookTitle)}
                          className="px-3 py-1.5 bg-red-50 text-red-600 text-[10px] font-black uppercase tracking-wider rounded-xl hover:bg-red-600 hover:text-white transition-all border border-red-100 flex items-center gap-1"
                        >
                          <AlertTriangle className="w-3 h-3" /> Báo lỗi
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {activeBorrowings.length === 0 && (
                  <div className="py-20 text-center">
                    <BookIcon className="w-12 h-12 text-slate-100 mx-auto mb-3" />
                    <p className="text-slate-400 font-medium">Không có sách nào đang mượn</p>
                  </div>
                )}
              </div>
            </section>
          ) : (
            <section className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
              <div className="p-6 border-b border-slate-50 bg-slate-50/50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="w-5 h-5 text-blue-600" />
                  <h3 className="font-bold text-slate-800">Lịch sử mượn trả</h3>
                </div>
                <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-[10px] font-black uppercase tracking-widest">
                  {historyData.length} bản ghi
                </span>
              </div>
              
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Sách</th>
                      {isAdminView && (
                        <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Người mượn</th>
                      )}
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest cursor-pointer hover:text-blue-600 transition-colors"
                        onClick={() => requestHistorySort('borrowDate')}
                      >
                        <div className="flex items-center gap-1">
                          Ngày mượn
                          {historySort.key === 'borrowDate' && <ChevronDown className={cn("w-3 h-3 transition-transform", historySort.direction === 'asc' ? "rotate-180" : "")} />}
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest cursor-pointer hover:text-blue-600 transition-colors"
                        onClick={() => requestHistorySort('returnDate')}
                      >
                        <div className="flex items-center gap-1">
                          Ngày trả
                          {historySort.key === 'returnDate' && <ChevronDown className={cn("w-3 h-3 transition-transform", historySort.direction === 'asc' ? "rotate-180" : "")} />}
                        </div>
                      </th>
                      <th 
                        className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest cursor-pointer hover:text-blue-600 transition-colors"
                        onClick={() => requestHistorySort('status')}
                      >
                        <div className="flex items-center gap-1">
                          Trạng thái
                          {historySort.key === 'status' && <ChevronDown className={cn("w-3 h-3 transition-transform", historySort.direction === 'asc' ? "rotate-180" : "")} />}
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {historyData.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 bg-slate-100 rounded-lg flex items-center justify-center text-slate-500">
                              <BookIcon className="w-4 h-4" />
                            </div>
                            <span className="text-xs font-bold text-slate-700 truncate max-w-[150px]">{b.bookTitle}</span>
                          </div>
                        </td>
                        {isAdminView && (
                          <td className="px-6 py-4 text-xs font-medium text-slate-600">{b.userName}</td>
                        )}
                        <td className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-tighter">
                          {formatDate(b.borrowDate)}
                        </td>
                        <td className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-tighter">
                          {b.returnDate ? formatDate(b.returnDate) : '-'}
                        </td>
                        <td className="px-6 py-4">
                          <span className={cn(
                            "px-2 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest",
                            b.status === 'returned' ? "bg-emerald-100 text-emerald-700" :
                            b.status === 'overdue' ? "bg-red-100 text-red-700" :
                            b.status === 'lost' ? "bg-orange-100 text-orange-700" :
                            "bg-slate-100 text-slate-500"
                          )}>
                            {b.status === 'returned' ? 'Đã trả' :
                             b.status === 'overdue' ? 'Quá hạn' :
                             b.status === 'lost' ? 'Báo mất' : 'Đã từ chối'}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {historyData.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-20 text-center">
                          <History className="w-12 h-12 text-slate-100 mx-auto mb-3" />
                          <p className="text-slate-400 font-medium text-sm">Không có dữ liệu lịch sử</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        <div className="space-y-8">
          <section className="bg-white rounded-[32px] border border-orange-100 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-orange-50 bg-orange-50/30 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-orange-500" />
                <h3 className="font-bold text-slate-800">Yêu cầu mượn mới</h3>
              </div>
              <span className="bg-orange-500 text-white text-[10px] font-black px-2 py-0.5 rounded-lg">
                {pendingRequests.length}
              </span>
            </div>
            <div className="divide-y divide-slate-50">
              {pendingRequests.map((b) => (
                <div key={b.id} className="p-6 space-y-4">
                  <div>
                    <h4 className="font-bold text-slate-900 leading-tight">{b.bookTitle}</h4>
                    <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">Học sinh: {b.userName}</p>
                  </div>
                  {isAdminView && (
                    <div className="flex gap-2">
                      <button 
                        onClick={() => handleUpdateStatus(b.id, b.bookId, 'borrowed')}
                        className="flex-1 py-3 bg-blue-600 text-white text-xs font-bold rounded-xl hover:bg-blue-700 transition-colors shadow-lg shadow-blue-100"
                      >
                        Cho mượn ngay
                      </button>
                      <button 
                         onClick={() => handleUpdateStatus(b.id, b.bookId, 'rejected')}
                        className="p-3 bg-slate-100 text-slate-400 rounded-xl hover:bg-red-50 hover:text-red-500 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  {!isAdminView && (
                    <div className="flex items-center gap-2 text-orange-600 bg-orange-50 p-2 rounded-xl text-[10px] font-bold uppercase tracking-wide">
                      <Clock className="w-3 h-3 animate-pulse" /> Đang chờ duyệt...
                    </div>
                  )}
                </div>
              ))}
              {pendingRequests.length === 0 && (
                <div className="py-12 text-center text-slate-300 text-xs font-medium italic">
                  Không có yêu cầu nào đang chờ
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* QR Scanner Simulation Modal */}
      <AnimatePresence>
        {isScannerOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsScannerOpen(false)}
              className="absolute inset-0 bg-blue-950/60 backdrop-blur-md" 
            />
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative w-full max-w-sm bg-white rounded-[40px] shadow-2xl p-8 overflow-hidden text-center"
            >
              <div className="w-20 h-20 bg-blue-100 text-blue-600 rounded-[30px] flex items-center justify-center mx-auto mb-6">
                <QrCode className="w-10 h-10" />
              </div>
              <h3 className="text-2xl font-black text-blue-950 mb-2">
                {scanMode === 'checkout' 
                  ? (!identifiedUser ? 'Quét Thẻ Học Sinh' : 'Quét Mã Sách') 
                  : 'Quét Mã Trả Sách'}
              </h3>
              <p className="text-sm text-slate-500 font-medium mb-8 leading-relaxed">
                {scanMode === 'checkout' 
                  ? (!identifiedUser ? 'Vui lòng quét mã QR trên thẻ học sinh để xác định người mượn.' : `Chọn sách cho ${identifiedUser.displayName}`) 
                  : 'Quét mã QR trên gáy sách để thu hồi nhanh.'}
              </p>
              
              <div className="relative aspect-square bg-slate-900 rounded-[30px] border-4 border-slate-800 flex items-center justify-center mb-8 overflow-hidden">
                {isProcessing ? (
                   <div className="flex flex-col items-center gap-4 text-blue-400">
                      <Loader2 className="w-10 h-10 animate-spin" />
                      <p className="text-[10px] font-black uppercase tracking-widest">Đang xử lý...</p>
                   </div>
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center flex-col text-slate-500 gap-4">
                    <div className="w-40 h-40 border-2 border-dashed border-blue-500/50 rounded-2xl relative">
                      <div className="absolute inset-0 bg-blue-500/20 animate-pulse" />
                      <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-blue-400 -m-1" />
                      <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-blue-400 -m-1" />
                      <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-blue-400 -m-1" />
                      <div className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-blue-400 -m-1" />
                      
                      <motion.div 
                        animate={{ top: ['0%', '100%', '0%'] }}
                        transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                        className="absolute left-0 right-0 h-0.5 bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.8)] z-10"
                      />
                    </div>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-400">Đang chờ quét...</p>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                {scanMode === 'checkout' && !identifiedUser && (
                   <div className="space-y-3">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Giả lập: Chọn học sinh</p>
                      <button 
                        onClick={() => setIdentifiedUser({ uid: 'mock-uid-1', displayName: 'Nguyễn Văn A' })}
                        className="w-full py-4 bg-slate-100 rounded-2xl text-sm font-bold flex items-center justify-center gap-2"
                      >
                         Phát hiện: Nguyễn Văn A <ArrowRight className="w-4 h-4" />
                      </button>
                   </div>
                )}

                {((scanMode === 'checkout' && identifiedUser) || scanMode === 'checkin') && (
                  <div className="space-y-3">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Hoặc chọn sách thủ công</p>
                    <select 
                      disabled={isProcessing}
                      className="w-full p-4 bg-slate-50 rounded-2xl text-sm font-bold border-none ring-1 ring-slate-100"
                      onChange={(e) => {
                        const bookId = e.target.value;
                        const book = books.find(b => b.id === bookId);
                        if (!book) return;
                        
                        if (scanMode === 'checkout') {
                          handleDirectBorrow(book.id, book.title, identifiedUser.uid, identifiedUser.displayName);
                        } else {
                          handleDirectReturn(book.id);
                        }
                      }}
                    >
                      <option value="">-- Chọn sách --</option>
                      {books.filter(b => b.available > 0 || scanMode === 'checkin').map(b => (
                        <option key={b.id} value={b.id}>{b.title}</option>
                      ))}
                    </select>
                  </div>
                )}

                <button 
                  onClick={() => {
                    setIsScannerOpen(false);
                    setIdentifiedUser(null);
                  }}
                  className="w-full py-4 text-slate-400 text-sm font-bold hover:text-slate-600 transition-colors"
                >
                  Đóng camera
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
