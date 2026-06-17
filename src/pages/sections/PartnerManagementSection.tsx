import React, { useState, useEffect } from 'react';
import { useAuth } from '../../App';
import { Plus, Search, Trash2, X, Loader2, Globe, ExternalLink, Edit2, Link as LinkIcon, Info, Image as ImageIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, addDoc, query, orderBy, onSnapshot, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { db, logActivity, handleFirestoreError, OperationType } from '../../lib/firebase';
import { PartnerLibrary } from '../../types';
import { cn } from '../../lib/utils';

export function PartnerManagementSection() {
  const { profile } = useAuth();
  const [partners, setPartners] = useState<PartnerLibrary[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingPartnerId, setEditingPartnerId] = useState<string | null>(null);
  
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    url: '',
    logoUrl: ''
  });

  useEffect(() => {
    const q = query(collection(db, 'partnerLibraries'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setPartners(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PartnerLibrary)));
      setLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'partnerLibraries');
    });

    return () => unsubscribe();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    try {
      if (editingPartnerId) {
        await updateDoc(doc(db, 'partnerLibraries', editingPartnerId), {
          ...formData,
          updatedAt: new Date().toISOString()
        });

        await logActivity({
          userId: profile.uid,
          userName: profile.displayName || profile.email,
          action: 'Cập nhật thư viện đối tác',
          details: `Cập nhật thư viện đối tác: ${formData.name}`,
          type: 'admin'
        });
      } else {
        await addDoc(collection(db, 'partnerLibraries'), {
          ...formData,
          createdAt: new Date().toISOString()
        });

        await logActivity({
          userId: profile.uid,
          userName: profile.displayName || profile.email,
          action: 'Thêm thư viện đối tác',
          details: `Thêm thư viện đối tác: ${formData.name}`,
          type: 'admin'
        });
      }

      setIsModalOpen(false);
      setEditingPartnerId(null);
      setFormData({ name: '', description: '', url: '', logoUrl: '' });
    } catch (err) {
      console.error(err);
      alert('Không thể lưu thông tin đối tác.');
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!profile) return;
    if (window.confirm(`Bạn có chắc chắn muốn xóa đối tác "${name}"?`)) {
      try {
        await deleteDoc(doc(db, 'partnerLibraries', id));
        await logActivity({
          userId: profile.uid,
          userName: profile.displayName || profile.email,
          action: 'Xóa đối tác',
          details: `Xóa đối tác: ${name}`,
          type: 'admin'
        });
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleEdit = (partner: PartnerLibrary) => {
    setFormData({
      name: partner.name,
      description: partner.description,
      url: partner.url,
      logoUrl: partner.logoUrl || ''
    });
    setEditingPartnerId(partner.id);
    setIsModalOpen(true);
  };

  const filteredPartners = partners.filter(p => 
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black text-blue-950 tracking-tight">Quản Lý Thư Viện Đối Tác</h2>
          <p className="text-slate-500 font-medium tracking-tight">Quản lý các liên kết đến các hệ thống thư viện bên ngoài.</p>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="relative group min-w-[300px]">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-blue-600 transition-colors" />
            <input 
              type="text" 
              placeholder="Tìm kiếm đối tác..."
              className="w-full pl-12 pr-10 py-3 bg-white border border-slate-100 rounded-2xl text-xs font-bold focus:ring-4 focus:ring-blue-100 transition-all outline-none shadow-sm"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              setEditingPartnerId(null);
              setFormData({ name: '', description: '', url: '', logoUrl: '' });
              setIsModalOpen(true);
            }}
            className="flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-2xl font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all text-xs uppercase tracking-widest"
          >
            <Plus className="w-4 h-4" /> Thêm Đối Tác
          </motion.button>
        </div>
      </div>

      <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50">
                <th className="px-8 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">Logo</th>
                <th className="px-8 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">Tên & Mô tả</th>
                <th className="px-8 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">Liên kết</th>
                <th className="px-8 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">Ngày tạo</th>
                <th className="px-8 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filteredPartners.map((partner) => (
                <tr key={partner.id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="px-8 py-6">
                    <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center overflow-hidden border border-slate-200">
                      {partner.logoUrl ? (
                        <img src={partner.logoUrl} alt={partner.name} className="w-full h-full object-cover" />
                      ) : (
                        <Globe className="w-6 h-6 text-slate-300" />
                      )}
                    </div>
                  </td>
                  <td className="px-8 py-6">
                    <div className="max-w-md">
                      <h4 className="font-black text-slate-900 group-hover:text-blue-600 transition-colors uppercase tracking-tight text-sm">{partner.name}</h4>
                      <p className="text-xs text-slate-400 mt-1 line-clamp-1 font-medium">{partner.description}</p>
                    </div>
                  </td>
                  <td className="px-8 py-6">
                    <a 
                      href={partner.url} 
                      target="_blank" 
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-3 py-1.5 bg-blue-50 text-blue-600 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-blue-600 hover:text-white transition-all shadow-sm"
                    >
                      <ExternalLink className="w-3 h-3" /> Truy cập
                    </a>
                  </td>
                  <td className="px-8 py-6">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{partner.createdAt ? new Date(partner.createdAt).toLocaleDateString('vi-VN') : '---'}</span>
                  </td>
                  <td className="px-8 py-6">
                    <div className="flex items-center justify-end gap-2">
                       <button 
                        onClick={() => handleEdit(partner)}
                        className="p-2.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all"
                        title="Chỉnh sửa"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={() => handleDelete(partner.id, partner.name)}
                        className="p-2.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                        title="Xóa"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {loading && (
          <div className="py-20 flex flex-col items-center justify-center gap-4">
            <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
            <p className="text-slate-400 font-black uppercase tracking-widest text-[10px]">Đang tải dữ liệu...</p>
          </div>
        )}

        {!loading && filteredPartners.length === 0 && (
          <div className="py-20 text-center">
            <Globe className="w-16 h-16 text-slate-100 mx-auto mb-4" />
            <p className="text-slate-400 font-medium">Chưa có liên kết đối tác nào trong hệ thống.</p>
          </div>
        )}
      </div>

      {/* Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-blue-950/40 backdrop-blur-sm" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl p-8 overflow-hidden"
            >
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl shadow-sm">
                      <LinkIcon className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-2xl font-black text-blue-950 leading-tight">
                        {editingPartnerId ? 'Chỉnh Sửa Đối Tác' : 'Thêm Đối Tác Mới'}
                      </h3>
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1">Hệ thống thư viện liên kết</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setIsModalOpen(false)} 
                    className="p-2 hover:bg-slate-100 rounded-xl transition-colors"
                  >
                    <X className="w-6 h-6 text-slate-400" />
                  </button>
                </div>

                <form onSubmit={handleSave} className="space-y-6">
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs font-black text-slate-400 uppercase tracking-widest pl-1">
                      <Globe className="w-3 h-3" /> Tên thư viện đối tác *
                    </label>
                    <input 
                      required 
                      type="text" 
                      className="w-full px-6 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold placeholder:text-slate-300" 
                      placeholder="VD: Thư viện Quốc gia Việt Nam"
                      value={formData.name} 
                      onChange={e => setFormData({...formData, name: e.target.value})} 
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs font-black text-slate-400 uppercase tracking-widest pl-1">
                      <Info className="w-3 h-3" /> Mô tả ngắn
                    </label>
                    <textarea 
                      rows={3} 
                      className="w-full px-6 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none resize-none font-medium placeholder:text-slate-300" 
                      placeholder="Một vài dòng giới thiệu về thư viện..."
                      value={formData.description} 
                      onChange={e => setFormData({...formData, description: e.target.value})} 
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs font-black text-slate-400 uppercase tracking-widest pl-1">
                      <LinkIcon className="w-3 h-3" /> Địa chỉ Website (URL) *
                    </label>
                    <input 
                      required 
                      type="url" 
                      className="w-full px-6 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold placeholder:text-slate-300" 
                      placeholder="https://..."
                      value={formData.url} 
                      onChange={e => setFormData({...formData, url: e.target.value})} 
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs font-black text-slate-400 uppercase tracking-widest pl-1">
                      <ImageIcon className="w-3 h-3" /> Link Logo (Tùy chọn)
                    </label>
                    <input 
                      type="url" 
                      className="w-full px-6 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold placeholder:text-slate-300" 
                      placeholder="https://example.com/logo.png"
                      value={formData.logoUrl} 
                      onChange={e => setFormData({...formData, logoUrl: e.target.value})} 
                    />
                  </div>

                  <motion.button 
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.99 }}
                    type="submit" 
                    className="w-full py-5 bg-blue-600 text-white rounded-3xl font-black text-lg shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all mt-4"
                  >
                    {editingPartnerId ? 'CẬP NHẬT LIÊN KẾT' : 'THÊM LIÊN KẾT MỚI'}
                  </motion.button>
                </form>
              </div>

              {/* Decorative background element */}
              <div className="absolute -bottom-24 -right-24 w-64 h-64 bg-blue-50 rounded-full blur-3xl opacity-50 select-none pointer-events-none" />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
