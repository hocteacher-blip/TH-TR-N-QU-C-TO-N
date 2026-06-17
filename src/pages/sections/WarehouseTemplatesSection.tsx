import React, { useState, useEffect } from 'react';
import { useAuth } from '../../App';
import { FileDown, Plus, Trash2, X, Loader2, Save, FileSpreadsheet, PackagePlus, PackageMinus, Info, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, addDoc, query, orderBy, onSnapshot, deleteDoc, doc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { WarehouseTemplate } from '../../types';
import { format } from 'date-fns';
import { vi } from 'date-fns/locale';
import { cn } from '../../lib/utils';
import * as XLSX from 'xlsx';

export function WarehouseTemplatesSection() {
  const { profile } = useAuth();
  const [templates, setTemplates] = useState<WarehouseTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    type: 'entry' as 'entry' | 'exit' | 'other',
    fileUrl: ''
  });

  useEffect(() => {
    const q = query(collection(db, 'warehouseTemplates'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      let docsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as WarehouseTemplate));
      
      // Filter drafts
      const isAdmin = profile?.role === 'admin' || profile?.role === 'superadmin';
      const isTeacher = profile?.role === 'teacher';
      if (!isAdmin) {
        docsData = docsData.filter(d => d.status === 'published' || (isTeacher && d.userId === profile?.uid));
      }

      setTemplates(docsData);
      setLoading(false);

      // Auto-seed if empty
      if (docsData.length === 0 && !loading) {
        const seedTemplate = {
          title: "Phiếu Nhập Kho Sách Mới",
          description: "Mẫu biểu chuẩn để ghi nhận thông tin sách mới nhập về thư viện.",
          type: "entry",
          fileUrl: "https://docs.google.com/spreadsheets/d/1example-entry",
          status: 'published',
          userId: 'system',
          uploadedBy: "Hệ thống",
          createdAt: new Date().toISOString()
        };
        addDoc(collection(db, 'warehouseTemplates'), seedTemplate).catch(console.error);
      }
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'warehouseTemplates');
    });
    return () => unsubscribe();
  }, [loading, profile]);

  const handleSave = async (e: React.FormEvent, forceStatus?: 'draft' | 'published') => {
    e.preventDefault();
    if (!profile) return;

    const status = forceStatus || 'published';

    try {
      await addDoc(collection(db, 'warehouseTemplates'), {
        ...formData,
        status,
        userId: profile.uid,
        uploadedBy: profile.displayName || profile.email,
        createdAt: new Date().toISOString()
      });
      setIsModalOpen(false);
      setFormData({ title: '', description: '', type: 'entry', fileUrl: '' });
    } catch (err) {
      console.error(err);
      alert('Không thể lưu mẫu biểu. Vui lòng thử lại.');
    }
  };

  const handleDelete = async (id: string) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa mẫu biểu này?')) {
      try {
        await deleteDoc(doc(db, 'warehouseTemplates', id));
      } catch (err: any) {
        console.error('Lỗi khi xóa mẫu biểu:', err);
        alert('Không thể xóa mẫu biểu.');
      }
    }
  };

  const isAdmin = profile?.role === 'admin' || profile?.role === 'superadmin';

  const handleDownloadTemplate = () => {
    const templateData = [
      {
        title: 'Mẫu phiếu nhập kho tháng ' + format(new Date(), 'MM/yyyy'),
        description: 'Mẫu biểu để nhân viên/thủ thư điền thông tin nhập sách/thiết bị mới.',
        type: 'entry',
        fileUrl: 'https://docs.google.com/spreadsheets/d/your-entry-template-link'
      },
      {
        title: 'Mẫu phiếu xuất kho chuyển liên cấp',
        description: 'Mẫu biểu dùng khi chuyển sách hoặc thiết bị sang thư viện cơ sở khác.',
        type: 'exit',
        fileUrl: 'https://docs.google.com/spreadsheets/d/your-exit-template-link'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Templates");
    
    // Set column widths
    const wscols = [
      { wch: 40 }, // title
      { wch: 50 }, // description
      { wch: 15 }, // type
      { wch: 60 }, // fileUrl
    ];
    ws['!cols'] = wscols;

    XLSX.writeFile(wb, "Library_Warehouse_Templates.xlsx");
  };

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'entry': return <PackagePlus className="w-5 h-5" />;
      case 'exit': return <PackageMinus className="w-5 h-5" />;
      default: return <FileSpreadsheet className="w-5 h-5" />;
    }
  };

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'entry': return 'Mẫu Nhập Kho';
      case 'exit': return 'Mẫu Xuất Kho';
      default: return 'Mẫu Khác';
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black text-blue-950 tracking-tight">Mẫu Biểu Nghiệp Vụ</h2>
          <p className="text-slate-500 font-medium">Quản lý các biểu mẫu nhập/xuất kho cá nhân của thủ thư.</p>
        </div>
        
        {isAdmin && (
          <div className="flex items-center gap-3">
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handleDownloadTemplate}
              className="flex items-center gap-2 px-6 py-3 bg-white text-indigo-600 border-2 border-indigo-100 rounded-2xl font-bold hover:bg-indigo-50 transition-all shadow-sm"
            >
              <Download className="w-5 h-5" /> Tải file mẫu Excel
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setIsModalOpen(true)}
              className="flex items-center gap-2 px-6 py-3 bg-indigo-600 text-white rounded-2xl font-bold shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all"
            >
              <Plus className="w-5 h-5" /> Thêm mẫu biểu
            </motion.button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {templates.map((template) => (
          <motion.div 
            key={template.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm hover:shadow-xl hover:shadow-indigo-950/5 transition-all group"
          >
            <div className="flex items-center justify-between mb-4">
              <div className={cn(
                "p-3 rounded-2xl w-fit group-hover:scale-110 transition-transform",
                template.type === 'entry' ? "bg-emerald-50 text-emerald-600" :
                template.type === 'exit' ? "bg-red-50 text-red-600" : "bg-blue-50 text-blue-600"
              )}>
                {getTypeIcon(template.type)}
              </div>
              {template.status === 'draft' && (
                <span className="px-3 py-1 bg-amber-50 text-amber-600 border border-amber-100 rounded-full text-[10px] font-black uppercase tracking-widest">
                  Bản nháp
                </span>
              )}
            </div>
            
            <div className="space-y-2">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{getTypeLabel(template.type)}</p>
              <h3 className="text-lg font-black text-slate-900 leading-tight">{template.title}</h3>
              {template.description && (
                <p className="text-xs text-slate-500 font-medium line-clamp-2">{template.description}</p>
              )}
            </div>

            <div className="mt-6 flex items-center justify-between">
               <div className="text-[10px] font-bold text-slate-400 italic">
                  Đăng bởi: {template.uploadedBy}
               </div>
               
               <div className="flex items-center gap-2">
                 <a 
                   href={template.fileUrl} 
                   target="_blank" 
                   rel="noreferrer"
                   className="flex items-center gap-2 px-4 py-2 bg-slate-50 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 rounded-xl transition-all text-xs font-black uppercase"
                 >
                   <FileDown className="w-4 h-4" /> Tải mẫu
                 </a>
                 {isAdmin && (
                   <button 
                     onClick={() => handleDelete(template.id)}
                     className="p-2 text-slate-300 hover:text-red-500 transition-colors"
                   >
                     <Trash2 className="w-5 h-5" />
                   </button>
                 )}
               </div>
            </div>
          </motion.div>
        ))}

        {!loading && templates.length === 0 && (
          <div className="col-span-full py-20 text-center bg-white border border-dashed border-slate-200 rounded-[40px]">
            <div className="p-4 bg-slate-50 rounded-full w-fit mx-auto mb-4">
              <Info className="w-8 h-8 text-slate-300" />
            </div>
            <p className="text-slate-400 font-medium">Chưa có mẫu biểu nào được tải lên.</p>
          </div>
        )}
      </div>

      {/* Add Template Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" 
            />
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl p-8 max-h-[90vh] overflow-y-auto border-8 border-indigo-50"
            >
              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-indigo-200">
                    <Plus className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-2xl font-black text-slate-900 tracking-tight">Thêm Mẫu Biểu</h3>
                    <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest leading-none">Tạo không gian làm việc chuyên nghiệp</p>
                  </div>
                </div>
                <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-xl transition-colors"><X /></button>
              </div>

              <form onSubmit={handleSave} className="space-y-6">
                <div className="space-y-2">
                  <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Loại mẫu biểu</label>
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { id: 'entry', label: 'Nhập kho', icon: PackagePlus, color: 'text-emerald-600 bg-emerald-50' },
                      { id: 'exit', label: 'Xuất kho', icon: PackageMinus, color: 'text-rose-600 bg-rose-50' },
                      { id: 'other', label: 'Khác', icon: FileSpreadsheet, color: 'text-blue-600 bg-blue-50' }
                    ].map(type => (
                      <motion.button
                        key={type.id}
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        type="button"
                        onClick={() => setFormData({...formData, type: type.id as any})}
                        className={cn(
                          "p-4 rounded-3xl border-2 transition-all flex flex-col items-center gap-2",
                          formData.type === type.id 
                            ? `border-indigo-600 bg-indigo-50 shadow-[inset_0_2px_4px_rgba(0,0,0,0.05)]` 
                            : "border-slate-100 bg-slate-50 text-slate-400 hover:bg-white hover:border-indigo-200"
                        )}
                      >
                        <type.icon className={cn("w-6 h-6", formData.type === type.id ? "text-indigo-600" : "text-slate-300")} />
                        <span className="text-[10px] font-black uppercase tracking-tight">{type.label}</span>
                      </motion.button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Tên mẫu biểu *</label>
                  <div className="relative group">
                    <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-indigo-500 transition-colors">
                      <Plus className="w-5 h-5" />
                    </div>
                    <input 
                      required
                      type="text" 
                      placeholder="VD: Mẫu phiếu nhập sách mới"
                      className="w-full pl-14 pr-6 py-5 bg-slate-50 border-2 border-slate-100 rounded-3xl focus:bg-white focus:border-indigo-400 focus:ring-8 focus:ring-indigo-100 transition-all outline-none font-bold text-slate-700"
                      value={formData.title}
                      onChange={e => setFormData({...formData, title: e.target.value})}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Mô tả tóm tắt</label>
                  <div className="relative group">
                    <div className="absolute left-5 top-5 text-slate-300 group-focus-within:text-indigo-500 transition-colors">
                      <Info className="w-5 h-5" />
                    </div>
                    <textarea 
                      rows={3}
                      placeholder="Mô tả ngắn gọn về cách sử dụng mẫu này..."
                      className="w-full pl-14 pr-6 py-5 bg-slate-50 border-2 border-slate-100 rounded-3xl focus:bg-white focus:border-indigo-400 focus:ring-8 focus:ring-indigo-100 transition-all outline-none resize-none font-medium text-sm text-slate-600"
                      value={formData.description}
                      onChange={e => setFormData({...formData, description: e.target.value})}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Link tệp mẫu *</label>
                  <div className="relative group">
                    <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-indigo-500 transition-colors">
                      <Download className="w-5 h-5" />
                    </div>
                    <input 
                      required
                      type="url" 
                      placeholder="https://docs.google.com/..."
                      className="w-full pl-14 pr-6 py-5 bg-slate-50 border-2 border-slate-100 rounded-3xl focus:bg-white focus:border-indigo-400 focus:ring-8 focus:ring-indigo-100 transition-all outline-none font-medium text-sm text-slate-600"
                      value={formData.fileUrl}
                      onChange={e => setFormData({...formData, fileUrl: e.target.value})}
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 italic px-2">Cung cấp đường dẫn trực tiếp đến tệp mẫu Excel hoặc Google Sheets.</p>
                </div>

                <button type="submit" className="hidden"></button>
                <div className="grid grid-cols-2 gap-4 pt-4">
                  <button 
                    type="button"
                    onClick={(e) => handleSave(e as any, 'draft')}
                    className="py-5 bg-slate-100 text-slate-700 rounded-3xl font-black text-lg hover:bg-slate-200 transition-all"
                  >
                    Lưu nháp
                  </button>
                  <button 
                    type="button"
                    onClick={(e) => handleSave(e as any, 'published')}
                    className="py-5 bg-gradient-to-r from-indigo-600 to-blue-600 text-white rounded-[32px] font-black text-lg shadow-xl shadow-indigo-100 hover:shadow-indigo-200 transition-all"
                  >
                    Xuất bản
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
