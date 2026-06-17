import React, { useState, useEffect } from 'react';
import { useAuth } from '../../App';
import { FileText, Plus, Calendar, Download, Search, Trash2, X, Loader2, Globe, ExternalLink, Eye } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, addDoc, query, orderBy, onSnapshot, deleteDoc, doc } from 'firebase/firestore';
import { db, logActivity, handleFirestoreError, OperationType } from '../../lib/firebase';
import { EducationDoc, PartnerLibrary } from '../../types';
import { format } from 'date-fns';
import { cn } from '../../lib/utils';

export function EducationSection() {
  const { profile } = useAuth();
  const [docs, setDocs] = useState<EducationDoc[]>([]);
  const [partners, setPartners] = useState<PartnerLibrary[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'docs' | 'partners'>('docs');
  const [viewingPdfUrl, setViewingPdfUrl] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'policy' | 'guide' | 'report' | 'other'>('all');
  
  const [docFormData, setDocFormData] = useState({
    title: '',
    docNumber: '',
    issueDate: '',
    category: 'other' as 'policy' | 'guide' | 'report' | 'other',
    content: '',
    fileUrl: '',
    status: 'published' as 'draft' | 'published'
  });

  useEffect(() => {
    const qDocs = query(collection(db, 'educationDocs'), orderBy('issueDate', 'desc'));
    const unsubscribeDocs = onSnapshot(qDocs, (snapshot) => {
      let docsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as EducationDoc));
      
      // Auto-add a sample document if empty
      if (docsData.length === 0 && !loading) {
        const seedDoc = {
          title: "Hướng dẫn thực hiện nhiệm vụ năm học 2025-2026",
          docNumber: "1234/BGDĐT-GDTrH",
          issueDate: "2026-05-04",
          content: "Nội dung hướng dẫn chi tiết về việc triển khai các hoạt động thư viện và thiết bị trường học cho năm học mới.",
          fileUrl: "https://moet.gov.vn",
          category: 'guide',
          status: 'published',
          createdBy: 'system',
          createdAt: new Date().toISOString()
        };
        addDoc(collection(db, 'educationDocs'), seedDoc).catch(console.error);
      }

      // Filter drafts based on permissions
      const isAdmin = profile?.role === 'admin' || profile?.role === 'superadmin';
      const isTeacher = profile?.role === 'teacher';
      
      if (!isAdmin) {
        docsData = docsData.filter(d => d.status === 'published' || (isTeacher && d.createdBy === profile?.uid));
      }

      setDocs(docsData);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'educationDocs');
    });

    const qPartners = query(collection(db, 'partnerLibraries'), orderBy('createdAt', 'desc'));
    const unsubscribePartners = onSnapshot(qPartners, (snapshot) => {
      setPartners(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PartnerLibrary)));
      setLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'partnerLibraries');
    });

    return () => {
      unsubscribeDocs();
      unsubscribePartners();
    };
  }, [loading, profile]);

  const handleSaveDoc = async (e: React.FormEvent, forceStatus?: 'draft' | 'published') => {
    e.preventDefault();
    if (!profile) return;

    const status = forceStatus || docFormData.status;

    try {
      await addDoc(collection(db, 'educationDocs'), {
        ...docFormData,
        status,
        createdBy: profile.uid,
        createdAt: new Date().toISOString()
      });

      await logActivity({
        userId: profile.uid,
        userName: profile.displayName || profile.email,
        action: status === 'draft' ? 'Lưu nháp văn bản' : 'Thêm văn bản',
        details: `${status === 'draft' ? 'Lưu nháp' : 'Thêm'} văn bản: ${docFormData.title} (${docFormData.docNumber})`,
        type: 'admin'
      });

      setIsModalOpen(false);
      setDocFormData({ title: '', docNumber: '', issueDate: '', category: 'other', content: '', fileUrl: '', status: 'published' });
    } catch (err) {
      console.error(err);
      alert('Không thể lưu văn bản.');
    }
  };

  const handleDeleteDoc = async (id: string) => {
    const docToDelete = docs.find(d => d.id === id);
    if (!docToDelete || !profile) return;

    if (window.confirm(`Bạn có chắc chắn muốn xóa công văn "${docToDelete.title}"?`)) {
      try {
        await deleteDoc(doc(db, 'educationDocs', id));
        await logActivity({
          userId: profile.uid,
          userName: profile.displayName || profile.email,
          action: 'Xóa công văn',
          details: `Xóa công văn: ${docToDelete.title} (${docToDelete.docNumber})`,
          type: 'admin'
        });
      } catch (err) {
        console.error(err);
      }
    }
  };

  const filteredDocs = docs.filter(d => 
    (categoryFilter === 'all' || d.category === categoryFilter) &&
    (d.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
     d.docNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
     (d.content && d.content.toLowerCase().includes(searchTerm.toLowerCase())))
  );

  const filteredPartners = partners.filter(p => 
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const isAdmin = profile?.role === 'admin' || profile?.role === 'superadmin';
  const isTeacher = profile?.role === 'teacher';
  const isPrivileged = isAdmin || isTeacher;

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black text-blue-950 tracking-tight">Kinh Nghiệm & Tài Nguyên</h2>
          <p className="text-slate-500 font-medium tracking-tight">Văn bản chỉ đạo và liên kết thư viện đối tác hữu ích.</p>
        </div>
        
        <div className="flex flex-wrap gap-4">
           {/* Category Filter */}
           {activeTab === 'docs' && (
             <div className="flex bg-slate-100 p-1 rounded-2xl overflow-x-auto no-scrollbar">
               {[
                 { id: 'all', label: 'Tất cả' },
                 { id: 'policy', label: 'Chính sách' },
                 { id: 'guide', label: 'Hướng dẫn' },
                 { id: 'report', label: 'Báo cáo' },
                 { id: 'other', label: 'Khác' }
               ].map(cat => (
                 <button 
                   key={cat.id}
                   onClick={() => setCategoryFilter(cat.id as any)}
                   className={cn(
                     "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap",
                     categoryFilter === cat.id ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:text-slate-800"
                   )}
                 >
                   {cat.label}
                 </button>
               ))}
             </div>
           )}

           {/* Tab Switcher */}
           <div className="flex bg-slate-100 p-1 rounded-2xl">
             <button 
               onClick={() => setActiveTab('docs')}
               className={cn(
                 "px-6 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                 activeTab === 'docs' ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-800"
               )}
             >
               Văn Bản
             </button>
             <button 
               onClick={() => setActiveTab('partners')}
               className={cn(
                 "px-6 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                 activeTab === 'partners' ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-800"
               )}
             >
               Thư Viện Đối Tác
             </button>
           </div>

           <div className="relative group min-w-[240px]">
             <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-blue-600 transition-colors" />
             <input 
               type="text" 
               placeholder={activeTab === 'docs' ? "Tìm số hiệu, tên..." : "Tìm tên thư viện..."}
               className="w-full pl-12 pr-10 py-3 bg-white border border-slate-100 rounded-2xl text-xs font-bold focus:ring-4 focus:ring-blue-100 transition-all outline-none"
               value={searchTerm}
               onChange={(e) => setSearchTerm(e.target.value)}
             />
             {searchTerm && (
               <button 
                 onClick={() => setSearchTerm('')}
                 className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-colors"
               >
                 <X className="w-3 h-3" />
               </button>
             )}
           </div>

           {isPrivileged && activeTab === 'docs' && (
             <motion.button
               whileHover={{ scale: 1.05 }}
               whileTap={{ scale: 0.95 }}
               onClick={() => setIsModalOpen(true)}
               className="flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-2xl font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all text-xs uppercase tracking-widest"
             >
               <Plus className="w-4 h-4" /> Thêm văn bản
             </motion.button>
           )}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'docs' ? (
          <motion.div 
            key="docs"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {filteredDocs.map((doc) => (
              <div 
                key={doc.id}
                className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm hover:shadow-xl hover:shadow-blue-950/5 transition-all group"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl w-fit group-hover:scale-110 transition-transform text-xs">
                    <FileText className="w-6 h-6" />
                  </div>
                  {doc.status === 'draft' && (
                    <span className="px-3 py-1 bg-amber-50 text-amber-600 border border-amber-100 rounded-full text-[10px] font-black uppercase tracking-widest">
                      Bản nháp
                    </span>
                  )}
                </div>
                
                <div className="mb-4">
                  <span className={cn(
                    "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest",
                    doc.category === 'policy' ? "bg-purple-50 text-purple-600 border border-purple-100" :
                    doc.category === 'guide' ? "bg-emerald-50 text-emerald-600 border border-emerald-100" :
                    doc.category === 'report' ? "bg-blue-50 text-blue-600 border border-blue-100" :
                    "bg-slate-50 text-slate-600 border border-slate-100"
                  )}>
                    {doc.category === 'policy' ? 'Chính sách' :
                     doc.category === 'guide' ? 'Hướng dẫn' :
                     doc.category === 'report' ? 'Báo cáo' : 'Khác'}
                  </span>
                </div>

                <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest leading-none mb-2">{doc.docNumber}</p>
                <h3 className="text-lg font-black text-slate-900 leading-tight line-clamp-2 min-h-[3.5rem]">{doc.title}</h3>
                {doc.content && (
                  <p className="mt-2 text-xs text-slate-500 line-clamp-3 font-medium leading-relaxed">
                    {doc.content}
                  </p>
                )}

                <div className="mt-6 flex items-center justify-between">
                   <div className="flex items-center gap-2 text-slate-400">
                      <Calendar className="w-3 h-3" />
                      <span className="text-[10px] font-bold uppercase">{format(new Date(doc.issueDate), 'dd/MM/yyyy')}</span>
                   </div>
                   
                   <div className="flex items-center gap-2">
                     {doc.fileUrl && (
                       <div className="flex items-center gap-1">
                         <button 
                           onClick={() => setViewingPdfUrl(doc.fileUrl!)} 
                           className="p-2 text-indigo-600 hover:bg-indigo-50 rounded-xl transition-colors"
                           title="Xem trước"
                         >
                           <Eye className="w-5 h-5" />
                         </button>
                         <a href={doc.fileUrl} target="_blank" rel="noreferrer" className="p-2 text-blue-600 hover:bg-blue-50 rounded-xl transition-colors">
                           <Download className="w-5 h-5" />
                         </a>
                       </div>
                     )}
                     {isAdmin && (
                       <button onClick={() => handleDeleteDoc(doc.id)} className="p-2 text-slate-400 hover:text-red-500 transition-colors">
                         <Trash2 className="w-5 h-5" />
                       </button>
                     )}
                   </div>
                </div>
              </div>
            ))}
            {!loading && filteredDocs.length === 0 && (
              <div className="col-span-full py-20 text-center bg-white border border-dashed border-slate-200 rounded-[40px]">
                <p className="text-slate-400 font-medium">Chưa có văn bản chỉ đạo nào.</p>
              </div>
            )}
          </motion.div>
        ) : (
          <motion.div 
            key="partners"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6"
          >
            {filteredPartners.map((partner) => (
              <div 
                key={partner.id}
                className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm hover:shadow-xl hover:shadow-blue-950/5 transition-all group flex flex-col items-center text-center"
              >
                <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mb-6 overflow-hidden border border-slate-100">
                  {partner.logoUrl ? (
                    <img src={partner.logoUrl} alt={partner.name} className="w-full h-full object-cover" />
                  ) : (
                    <Globe className="w-8 h-8 text-slate-300" />
                  )}
                </div>
                
                <h3 className="text-lg font-black text-slate-900 leading-tight mb-2">{partner.name}</h3>
                <p className="text-xs text-slate-500 font-medium leading-relaxed mb-6 line-clamp-3 text-center">
                  {partner.description}
                </p>
                
                <div className="mt-auto w-full">
                  <a 
                    href={partner.url} 
                    target="_blank" 
                    rel="noreferrer"
                    className="flex items-center justify-center gap-2 py-3 bg-blue-50 text-blue-600 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-600 hover:text-white transition-all w-full"
                  >
                    Truy cập <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
            {!loading && filteredPartners.length === 0 && (
              <div className="col-span-full py-20 text-center bg-white border border-dashed border-slate-200 rounded-[40px]">
                <Globe className="w-12 h-12 text-slate-200 mx-auto mb-4" />
                <p className="text-slate-400 font-medium">Chưa có liên kết thư viện đối tác nào.</p>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* PDF Viewer */}
      <AnimatePresence>
        {viewingPdfUrl && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setViewingPdfUrl(null)}
              className="absolute inset-0 bg-slate-900/80 backdrop-blur-md" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-6xl h-[90vh] bg-white rounded-[40px] shadow-2xl overflow-hidden flex flex-col"
            >
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-white shrink-0">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-900 leading-none">Xem Trước Văn Bản</h3>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1">Hệ thống xem trực tuyến</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <a href={viewingPdfUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-600 rounded-xl text-xs font-bold hover:bg-blue-100 transition-all">
                    <Download className="w-4 h-4" /> Tải xuống
                  </a>
                  <button onClick={() => setViewingPdfUrl(null)} className="p-2 hover:bg-slate-100 rounded-xl transition-colors">
                    <X className="w-6 h-6" />
                  </button>
                </div>
              </div>
              <div className="flex-1 bg-slate-50 relative">
                <iframe 
                  src={viewingPdfUrl.includes('drive.google.com') && !viewingPdfUrl.includes('preview') 
                    ? viewingPdfUrl.replace('/view', '/preview') 
                    : viewingPdfUrl} 
                  className="w-full h-full border-none"
                  title="PDF Viewer"
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Doc Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-blue-950/40 backdrop-blur-sm" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl p-8 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-2xl font-black text-blue-950">Thêm Văn Bản Mới</h3>
                <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-xl"><X /></button>
              </div>
              <form onSubmit={handleSaveDoc} className="space-y-6 font-medium">
                <div className="space-y-2">
                  <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Tên văn bản *</label>
                  <input required type="text" className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none" value={docFormData.title} onChange={e => setDocFormData({...docFormData, title: e.target.value})} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Số hiệu *</label>
                    <input required type="text" className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none" value={docFormData.docNumber} onChange={e => setDocFormData({...docFormData, docNumber: e.target.value})} placeholder="123/QD-BGDDT" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Ngày ban hành *</label>
                    <input required type="date" className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none" value={docFormData.issueDate} onChange={e => setDocFormData({...docFormData, issueDate: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Phân loại *</label>
                    <select required className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold" value={docFormData.category} onChange={e => setDocFormData({...docFormData, category: e.target.value as any})}>
                      <option value="policy">Chính sách</option>
                      <option value="guide">Hướng dẫn</option>
                      <option value="report">Báo cáo</option>
                      <option value="other">Khác</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Link tệp (Drive/Web)</label>
                  <input type="url" className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none" value={docFormData.fileUrl} onChange={e => setDocFormData({...docFormData, fileUrl: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Nội dung tóm tắt</label>
                  <textarea rows={4} className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none resize-none" value={docFormData.content} onChange={e => setDocFormData({...docFormData, content: e.target.value})} />
                </div>
                <div className="grid grid-cols-2 gap-4 pt-4">
                  <button type="button" onClick={(e) => handleSaveDoc(e as any, 'draft')} className="py-5 bg-slate-100 text-slate-700 rounded-3xl font-black text-lg hover:bg-slate-200 transition-all">Lưu nháp</button>
                  <button type="button" onClick={(e) => handleSaveDoc(e as any, 'published')} className="py-5 bg-blue-600 text-white rounded-3xl font-black text-lg shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all">Xuất bản</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
