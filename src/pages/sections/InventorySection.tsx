import React, { useState, useEffect } from 'react';
import { useAuth } from '../../App';
import { useBooks } from '../../hooks/useData';
import { FileSpreadsheet, Download, Upload, Plus, Trash2, Loader2, ArrowUpRight, ArrowDownLeft, Calendar, Search, Filter, Database, History, ChevronDown, FileDown, ListFilter, GraduationCap, X, Save } from 'lucide-react';
import { motion } from 'motion/react';
import { collection, addDoc, query, orderBy, onSnapshot, doc, updateDoc, writeBatch, limit } from 'firebase/firestore';
import { db, logActivity } from '../../lib/firebase';
import { Book, InventoryLog } from '../../types';
import { cn, exportToCSV } from '../../lib/utils';
import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import { vi } from 'date-fns/locale';

export function InventorySection() {
  const { profile } = useAuth();
  const { books } = useBooks();

  if (profile?.role !== 'admin' && profile?.role !== 'superadmin' && profile?.role !== 'teacher') {
    return (
      <div className="py-20 text-center">
        <h2 className="text-2xl font-black text-slate-900">Truy cập bị từ chối</h2>
        <p className="text-slate-500">Bạn không có quyền quản lý kho sách.</p>
      </div>
    );
  }
  const [logs, setLogs] = useState<InventoryLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewData, setPreviewData] = useState<{ items: any[], type: 'import' | 'export' } | null>(null);
  const [activeView, setActiveView] = useState<'logs' | 'inventory'>('inventory');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [subCategoryFilter, setSubCategoryFilter] = useState('all');
  const [ageGroupFilter, setAgeGroupFilter] = useState('all');

  const categories = ['Sách giáo khoa', 'Sách tham khảo', 'Nghiệp vụ', 'Video bài giảng', 'Truyện thiếu nhi', 'Kỹ năng sống', 'Văn học', 'Ngoại ngữ', 'Khác'];
  const subCategories = ['SGK', 'Tham khảo', 'Nghiệp vụ', 'Video bài giảng'];
  const ageGroups = ['Tất cả', 'Mầm non', 'Tiểu học', 'Trung học cơ sở', 'Trung học phổ thông'];

  useEffect(() => {
    const q = query(collection(db, 'inventoryLogs'), orderBy('date', 'desc'), limit(100));
    return onSnapshot(q, (snapshot) => {
      setLogs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as InventoryLog)));
      setLoading(false);
    });
  }, []);

  const filteredBooks = books.filter(book => {
    const matchesSearch = book.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         book.id.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = categoryFilter === 'all' || book.category === categoryFilter;
    const matchesSubCategory = subCategoryFilter === 'all' || book.subCategory === subCategoryFilter;
    const matchesAgeGroup = ageGroupFilter === 'all' || book.ageGroup === ageGroupFilter;
    return matchesSearch && matchesCategory && matchesSubCategory && matchesAgeGroup;
  });

  const filteredLogs = logs.filter(log => {
    const book = books.find(b => b.id === log.bookId);
    const matchesSearch = log.bookTitle.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         log.bookId.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = categoryFilter === 'all' || (book && book.category === categoryFilter);
    const matchesSubCategory = subCategoryFilter === 'all' || (book && book.subCategory === subCategoryFilter);
    const matchesAgeGroup = ageGroupFilter === 'all' || (book && book.ageGroup === ageGroupFilter);
    return matchesSearch && matchesCategory && matchesSubCategory && matchesAgeGroup;
  });

  const handleExportInventoryCSV = () => {
    const headers = [
      { key: 'id', label: 'Mã sách (ID)' },
      { key: 'title', label: 'Tên sách' },
      { key: 'category', label: 'Phân loại' },
      { key: 'quantity', label: 'Tổng kho' },
      { key: 'available', label: 'Sẵn sàng' },
      { key: 'damagedCount', label: 'Hư hỏng' },
      { key: 'lostCount', label: 'Bị mất' },
      { key: 'location', label: 'Vị trí' }
    ];

    const data = filteredBooks.map(book => ({
      ...book,
      damagedCount: book.damagedCount || 0,
      lostCount: book.lostCount || 0,
      location: book.location || '-'
    }));

    exportToCSV(data, `Ton_kho_sach_${format(new Date(), 'ddMMyyyy')}`, headers);
  };

  const downloadTemplate = (type: 'import' | 'export') => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([{
      bookId: 'Mã sách (ID)',
      title: 'Tên sách',
      quantity: 1,
      note: 'Ghi chú'
    }]);
    XLSX.utils.book_append_sheet(wb, ws, "Mẫu phiếu");
    XLSX.writeFile(wb, `Mau_phieu_${type === 'import' ? 'nhap' : 'xuat'}_kho.xlsx`);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'import' | 'export') => {
    const file = e.target.files?.[0];
    if (!file || !profile) return;

    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data);
      const jsonData = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]) as any[];
      
      setPreviewData({ items: jsonData, type });
    } catch (err) {
      console.error(err);
      alert('Lỗi khi đọc file. Vui lòng kiểm tra lại định dạng.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCommitBatch = async () => {
    if (!previewData || !profile) return;

    setIsProcessing(true);
    try {
      const batch = writeBatch(db);
      const logsCollection = collection(db, 'inventoryLogs');
      let successCount = 0;

      for (const item of previewData.items) {
        const book = books.find(b => b.id === (item.bookId || item['Mã sách (ID)']) || b.title === (item.title || item['Tên sách']));
        if (book) {
          const qtyField = item.quantity || item['Số lượng'] || 0;
          const qtyChange = Number(qtyField) || 0;
          const newQty = previewData.type === 'import' ? book.quantity + qtyChange : book.quantity - qtyChange;
          const newAvailable = previewData.type === 'import' ? book.available + qtyChange : book.available - qtyChange;

          if (newQty < 0 || newAvailable < 0) continue;

          batch.update(doc(db, 'books', book.id), { 
            quantity: newQty,
            available: newAvailable
          });

          const logRef = doc(logsCollection);
          batch.set(logRef, {
            type: previewData.type,
            bookId: book.id,
            bookTitle: book.title,
            quantity: qtyChange,
            date: new Date().toISOString(),
            note: item.note || item['Ghi chú'] || 'Xử lý hàng loạt',
            operatorId: profile.uid,
            operatorName: profile.displayName
          });
          successCount++;
        }
      }

      await batch.commit();
      
      await logActivity({
          userId: profile.uid,
          userName: profile.displayName,
          action: `Xử lý ${previewData.type === 'import' ? 'nhập' : 'xuất'} kho hàng loạt`,
          details: `Đã cập nhật ${successCount} đầu sách từ file Excel`,
          type: 'book'
      });

      alert(`Đã xử lý ${successCount} đầu sách thành công!`);
      setPreviewData(null);
    } catch (err) {
      console.error(err);
      alert('Lỗi khi cập nhật dữ liệu. Vui lòng thử lại.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black text-blue-950 tracking-tight">Quản Lý Kho Sách</h2>
          <p className="text-slate-500 font-medium">Nhập/Xuất kho hàng loạt qua Excel & Theo dõi biến động.</p>
        </div>
        
        <div className="flex flex-wrap gap-4">
          <div className="space-y-2">
            <p className="text-[10px] font-black text-emerald-600 uppercase tracking-widest pl-1">Nhập Kho</p>
            <div className="flex gap-2">
              <button 
                onClick={() => downloadTemplate('import')}
                className="p-3 bg-emerald-50 text-emerald-600 rounded-xl hover:bg-emerald-100 transition-all shadow-sm"
                title="Tải mẫu nhập"
              >
                <Download className="w-5 h-5" />
              </button>
              <label className="flex items-center gap-2 px-6 py-3 bg-emerald-600 text-white rounded-2xl font-bold cursor-pointer hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-100">
                <Upload className="w-5 h-5" />
                <span>Up Phiếu Nhập</span>
                <input type="file" className="hidden" accept=".xlsx,.xls" onChange={(e) => handleFileUpload(e, 'import')} />
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[10px] font-black text-rose-600 uppercase tracking-widest pl-1">Xuất Kho</p>
            <div className="flex gap-2">
              <button 
                onClick={() => downloadTemplate('export')}
                className="p-3 bg-rose-50 text-rose-600 rounded-xl hover:bg-rose-100 transition-all shadow-sm"
                title="Tải mẫu xuất"
              >
                <Download className="w-5 h-5" />
              </button>
              <label className="flex items-center gap-2 px-6 py-3 bg-rose-600 text-white rounded-2xl font-bold cursor-pointer hover:bg-rose-700 transition-all shadow-lg shadow-rose-100">
                <Upload className="w-5 h-5" />
                <span>Up Phiếu Xuất</span>
                <input type="file" className="hidden" accept=".xlsx,.xls" onChange={(e) => handleFileUpload(e, 'export')} />
              </label>
            </div>
          </div>
        </div>
      </div>

        <div className="flex flex-col xl:flex-row gap-6 items-stretch xl:items-center bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm transition-all hover:shadow-md">
          <div className="flex bg-slate-50 p-1.5 rounded-2xl shrink-0">
            <button 
              onClick={() => setActiveView('inventory')}
              className={cn(
                "px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2",
                activeView === 'inventory' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
              )}
            >
              <Database className="w-4 h-4" /> Tồn kho hiện tại
            </button>
            <button 
              onClick={() => setActiveView('logs')}
              className={cn(
                "px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2",
                activeView === 'logs' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
              )}
            >
              <History className="w-4 h-4" /> Lịch sử biến động
            </button>
          </div>
          
          <div className="flex gap-2 shrink-0">
            <button 
              onClick={() => {
                // Focus the Books section and open modal with AI tab
                const booksSection = document.getElementById('books-section');
                if (booksSection) {
                  // This is a bit hacky but works if they are on same page
                  (window as any).setActiveTab?.('books');
                  // Trigger modal open via event or state if possible
                }
                alert('Vui lòng chuyển sang tab "Kho sách" và chọn "Quét sách (AI)" để thêm sách với hỗ trợ AI.');
              }}
              className="px-4 py-2 bg-yellow-50 text-yellow-700 rounded-xl text-[10px] font-black uppercase tracking-widest border border-yellow-100 hover:bg-yellow-100 transition-all flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> Thêm sách (AI)
            </button>
            <button 
              onClick={() => alert('Vui lòng chuyển sang tab "Kho sách" và chọn "Nhập Excel" để thêm sách hàng loạt.')}
              className="px-4 py-2 bg-emerald-50 text-emerald-700 rounded-xl text-[10px] font-black uppercase tracking-widest border border-emerald-100 hover:bg-emerald-100 transition-all flex items-center gap-2"
            >
              <FileSpreadsheet className="w-4 h-4" /> Nhập Excel
            </button>
            {activeView === 'inventory' && (
              <button 
                onClick={handleExportInventoryCSV}
                className="px-4 py-2 bg-blue-50 text-blue-700 rounded-xl text-[10px] font-black uppercase tracking-widest border border-blue-100 hover:bg-blue-100 transition-all flex items-center gap-2"
              >
                <FileDown className="w-4 h-4" /> Xuất CSV
              </button>
            )}
          </div>

          <div className="relative flex-1 group">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-blue-600 transition-colors" />
          <input 
            type="text" 
            placeholder="Tìm theo tên sách, mã ID..."
            className="w-full pl-12 pr-4 py-4 bg-slate-50 border-transparent rounded-2xl text-sm font-semibold focus:bg-white focus:ring-4 focus:ring-blue-100/50 transition-all outline-none"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="relative group w-full lg:w-48 shrink-0">
          <Filter className={cn(
            "absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors",
            categoryFilter !== 'all' ? "text-blue-600" : "text-slate-400"
          )} />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full pl-10 pr-10 py-4 bg-slate-50 border-transparent rounded-2xl text-[10px] font-black uppercase tracking-widest focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer"
          >
            <option value="all">Thể loại</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>

        <div className="relative group w-full lg:w-48 shrink-0">
          <ListFilter className={cn(
            "absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors",
            subCategoryFilter !== 'all' ? "text-blue-600" : "text-slate-400"
          )} />
          <select
            value={subCategoryFilter}
            onChange={(e) => setSubCategoryFilter(e.target.value)}
            className="w-full pl-10 pr-10 py-4 bg-slate-50 border-transparent rounded-2xl text-[10px] font-black uppercase tracking-widest focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer"
          >
            <option value="all">Phân loại phụ</option>
            {subCategories.map(sc => (
               <option key={sc} value={sc}>{sc === 'SGK' ? 'Sách giáo khoa' : sc === 'Tham khảo' ? 'Sách tham khảo' : sc}</option>
            ))}
          </select>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>

        <div className="relative group w-full lg:w-48 shrink-0">
          <GraduationCap className={cn(
            "absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors",
            ageGroupFilter !== 'all' ? "text-blue-600" : "text-slate-400"
          )} />
          <select
            value={ageGroupFilter}
            onChange={(e) => setAgeGroupFilter(e.target.value)}
            className="w-full pl-10 pr-10 py-4 bg-slate-50 border-transparent rounded-2xl text-[10px] font-black uppercase tracking-widest focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer"
          >
            <option value="all">Cấp học</option>
            {ageGroups.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>
      </div>

      {isProcessing && (
        <div className="bg-blue-600 text-white p-4 rounded-2xl flex items-center justify-center gap-3 animate-pulse">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="font-bold">Đang xử lý dữ liệu kho... Vui lòng không đóng trang.</span>
        </div>
      )}

      <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
        <div className="p-8 border-b border-slate-50 flex items-center justify-between bg-white sticky top-0 z-10">
           <h3 className="text-xl font-bold text-blue-950">
             {activeView === 'inventory' ? 'Báo Cáo Tồn Kho Thực Tế' : 'Lịch Sử Biến Động Kho'}
           </h3>
           <div className="flex items-center gap-2 text-slate-400">
             <Calendar className="w-4 h-4" />
             <span className="text-xs font-bold uppercase">
               {activeView === 'inventory' ? `${filteredBooks.length} đầu sách` : '100 hoạt động gần nhất'}
             </span>
           </div>
        </div>
        
        <div className="overflow-x-auto">
          {activeView === 'inventory' ? (
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50">
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Sách</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Phân loại</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Tổng kho</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Sẵn sàng</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">ISBN</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Hư hỏng/Mất</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Vị trí</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredBooks.map((book) => (
                  <tr key={book.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-8 py-5">
                      <p className="text-sm font-black text-slate-900 line-clamp-1">{book.title}</p>
                      <p className="text-[10px] text-slate-400 font-mono">ID: {book.id}</p>
                    </td>
                    <td className="px-8 py-5">
                      <span className="px-2.5 py-1 bg-blue-50 text-blue-600 rounded-lg text-[10px] font-black uppercase tracking-wider">
                        {book.category}
                      </span>
                    </td>
                    <td className="px-8 py-5 text-center">
                      <p className="text-sm font-black text-slate-700">{book.quantity}</p>
                    </td>
                    <td className="px-8 py-5 text-center">
                       <span className={cn(
                         "px-2.5 py-1 rounded-lg text-[10px] font-black",
                         book.available > 0 ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
                       )}>
                         {book.available}
                       </span>
                    </td>
                    <td className="px-8 py-5 text-center">
                      <p className="text-xs font-mono text-slate-500">{book.isbn || 'N/A'}</p>
                    </td>
                    <td className="px-8 py-5 text-center">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">
                        {book.damagedCount || 0} HH / {book.lostCount || 0} Mất
                      </p>
                    </td>
                    <td className="px-8 py-5">
                      <p className="text-xs text-slate-500 font-medium">{book.location || '-'}</p>
                    </td>
                  </tr>
                ))}
                {filteredBooks.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-8 py-20 text-center">
                      <div className="flex flex-col items-center gap-3">
                         <div className="p-4 bg-slate-50 rounded-full">
                           <Search className="w-8 h-8 text-slate-300" />
                         </div>
                         <p className="text-slate-400 font-medium">Không tìm thấy sách nào phù hợp với bộ lọc.</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50">
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Thời gian</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Loại</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Sách</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Số lượng</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Người thực hiện</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-8 py-5">
                      <p className="text-sm font-bold text-slate-700">{format(new Date(log.date), 'dd/MM/yyyy')}</p>
                      <p className="text-[10px] text-slate-400">{format(new Date(log.date), 'HH:mm')}</p>
                    </td>
                    <td className="px-8 py-5">
                      <span className={cn(
                        "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-tight flex items-center gap-1 w-fit",
                        log.type === 'import' ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
                      )}>
                        {log.type === 'import' ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownLeft className="w-3 h-3" />}
                        {log.type === 'import' ? 'Nhập kho' : 'Xuất kho'}
                      </span>
                    </td>
                    <td className="px-8 py-5">
                      <p className="text-sm font-black text-slate-900 line-clamp-1">{log.bookTitle}</p>
                      <p className="text-[10px] text-slate-400 font-mono">ID: {log.bookId}</p>
                    </td>
                    <td className="px-8 py-5 text-center">
                      <span className={cn(
                        "text-lg font-black",
                        log.type === 'import' ? "text-emerald-600" : "text-rose-600"
                      )}>
                        {log.type === 'import' ? '+' : '-'}{log.quantity}
                      </span>
                    </td>
                    <td className="px-8 py-5">
                      <p className="text-sm font-bold text-slate-700">{log.operatorName}</p>
                    </td>
                    <td className="px-8 py-5">
                      <p className="text-xs text-slate-500 font-medium">{log.note || '-'}</p>
                    </td>
                  </tr>
                ))}
                {filteredLogs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-8 py-20 text-center">
                      <div className="flex flex-col items-center gap-3">
                         <div className="p-4 bg-slate-50 rounded-full">
                           <Search className="w-8 h-8 text-slate-300" />
                         </div>
                         <p className="text-slate-400 font-medium">Không tìm thấy hoạt động kho nào phù hợp.</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {previewData && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 bg-blue-950/40 backdrop-blur-sm"
            onClick={() => setPreviewData(null)}
          />
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="relative w-full max-w-4xl bg-white rounded-[40px] shadow-2xl overflow-hidden shadow-blue-900/20"
          >
            <div className="p-8 border-b border-slate-100 flex items-center justify-between bg-white">
              <div>
                <h3 className="text-2xl font-black text-blue-950 tracking-tight">Xem Trước Dữ Liệu</h3>
                <p className="text-slate-500 font-bold">Kiểm tra thông tin trước khi {previewData.type === 'import' ? 'nhập' : 'xuất'} kho</p>
              </div>
              <button onClick={() => setPreviewData(null)} className="p-3 hover:bg-slate-100 rounded-2xl transition-colors">
                <X className="w-6 h-6 text-slate-400" />
              </button>
            </div>

            <div className="p-8 max-h-[60vh] overflow-y-auto no-scrollbar">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="pb-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Sách</th>
                    <th className="pb-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Số lượng</th>
                    <th className="pb-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Ghi chú</th>
                    <th className="pb-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {previewData.items.map((item, idx) => {
                    const bookId = item.bookId || item['Mã sách (ID)'];
                    const title = item.title || item['Tên sách'];
                    const book = books.find(b => b.id === bookId || b.title === title);
                    const qty = Number(item.quantity || item['Số lượng'] || 0);

                    return (
                      <tr key={idx} className="group hover:bg-slate-50/50 transition-all">
                        <td className="py-4">
                          <p className="text-sm font-black text-slate-900">{title || 'Không rõ tên'}</p>
                          <p className="text-[10px] text-slate-400 font-mono">ID: {bookId || 'N/A'}</p>
                        </td>
                        <td className="py-4 text-center">
                          <span className={cn(
                            "text-lg font-black",
                            previewData.type === 'import' ? "text-emerald-600" : "text-rose-600"
                          )}>
                            {previewData.type === 'import' ? '+' : '-'}{qty}
                          </span>
                        </td>
                        <td className="py-4">
                          <p className="text-xs text-slate-500 italic">{item.note || item['Ghi chú'] || '-'}</p>
                        </td>
                        <td className="py-4">
                          {!book ? (
                            <span className="px-2.5 py-1 bg-red-100 text-red-600 rounded-lg text-[10px] font-black uppercase">Không tìm thấy</span>
                          ) : previewData.type === 'export' && book.available < qty ? (
                            <span className="px-2.5 py-1 bg-amber-100 text-amber-600 rounded-lg text-[10px] font-black uppercase">Không đủ tồn</span>
                          ) : (
                            <span className="px-2.5 py-1 bg-emerald-100 text-emerald-600 rounded-lg text-[10px] font-black uppercase">Hợp lệ</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="p-8 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2 group">
                <div className="w-10 h-10 bg-white rounded-xl shadow-sm flex items-center justify-center group-hover:scale-110 transition-transform">
                  <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-xs font-black text-slate-400 uppercase tracking-widest">Tổng cộng</p>
                  <p className="text-lg font-black text-blue-950">{previewData.items.length} đầu sách được xử lý</p>
                </div>
              </div>
              <div className="flex gap-4">
                <button 
                  onClick={() => setPreviewData(null)}
                  className="px-8 py-4 bg-white text-slate-700 rounded-2xl font-black uppercase tracking-widest text-xs border border-slate-200 hover:bg-slate-100 transition-all"
                >
                  Hủy bỏ
                </button>
                <button 
                  onClick={handleCommitBatch}
                  disabled={isProcessing}
                  className="px-10 py-4 bg-blue-600 text-white rounded-2xl font-black uppercase tracking-widest text-xs shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Xác nhận cập nhật
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
