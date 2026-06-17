import React, { useState, useEffect } from 'react';
import { useAuth } from '../../App';
import { Plus, Clock, CheckCircle2, XCircle, MessageSquare, Loader2, Trash2, Check, AlertTriangle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, addDoc, query, onSnapshot, doc, updateDoc, deleteDoc, orderBy, where } from 'firebase/firestore';
import { db, logActivity } from '../../lib/firebase';
import { BookProposal } from '../../types';
import { cn } from '../../lib/utils';
import { format } from 'date-fns';
import { vi } from 'date-fns/locale';

export function ProposalsSection() {
  const { profile } = useAuth();
  const [proposals, setProposals] = useState<BookProposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState({ title: '', author: '', reason: '' });

  useEffect(() => {
    if (!profile) return;

    let q = query(collection(db, 'bookProposals'), orderBy('createdAt', 'desc'));
    
    // Server-side filtering for students to respect privacy and rules
    if (profile.role === 'student') {
      q = query(
        collection(db, 'bookProposals'), 
        where('userId', '==', profile.uid),
        orderBy('createdAt', 'desc')
      );
    }

    const unsubscribe = onSnapshot(q, (snapshot) => {
      setProposals(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as BookProposal)));
      setLoading(false);
    }, (error) => {
      console.error("Error fetching proposals:", error);
      setLoading(false);
    });

    return unsubscribe;
  }, [profile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || isSubmitting) return;

    setIsSubmitting(true);
    setError(null);
    try {
      await addDoc(collection(db, 'bookProposals'), {
        userId: profile.uid,
        userName: profile.displayName,
        title: formData.title.trim(),
        author: formData.author.trim(),
        reason: formData.reason.trim(),
        status: 'pending',
        createdAt: new Date().toISOString()
      });

      await logActivity({
        userId: profile.uid,
        userName: profile.displayName,
        action: 'Đề xuất sách',
        details: `Đề xuất cuốn sách mới: ${formData.title}`,
        type: 'book'
      });

      setIsSuccess(true);
      setTimeout(() => {
        setIsModalOpen(false);
        setFormData({ title: '', author: '', reason: '' });
        setIsSuccess(false);
      }, 3000);
    } catch (err) {
      console.error(err);
      setError('Có lỗi xảy ra khi gửi đề xuất. Vui lòng thử lại sau.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: 'approved' | 'rejected', notes: string = '') => {
    if (!profile || profile.role === 'student') return;
    try {
      await updateDoc(doc(db, 'bookProposals', id), {
        status,
        adminNotes: notes,
        updatedBy: profile.uid,
        updatedAt: new Date().toISOString()
      });
      
      await logActivity({
        userId: profile.uid,
        userName: profile.displayName,
        action: status === 'approved' ? 'Duyệt đề xuất' : 'Từ chối đề xuất',
        details: `${status === 'approved' ? 'Phê duyệt' : 'Từ chối'} đề xuất sách ID: ${id}`,
        type: 'admin'
      });
    } catch (error) {
      console.error(error);
    }
  };

  const handleDelete = async (id: string) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa đề xuất này?')) {
      try {
        await deleteDoc(doc(db, 'bookProposals', id));
      } catch (error) {
        console.error(error);
      }
    }
  };

  const filteredProposals = proposals; // Now filtered by query

  return (
    <div className="space-y-8 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black text-blue-950 tracking-tight">Đề xuất Sách mới</h2>
          <p className="text-slate-500 font-medium italic">Bạn muốn đọc cuốn sách nào? Hãy gửi ý kiến cho chúng tôi!</p>
        </div>
        
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => {
            setIsModalOpen(true);
            setIsSuccess(false);
            setError(null);
          }}
          className="flex items-center gap-2 px-8 py-4 bg-blue-600 text-white rounded-2xl font-black shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all font-sans"
        >
          <Plus className="w-5 h-5" /> Gửi đề xuất ngay
        </motion.button>
      </div>

      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          {filteredProposals.map((proposal) => (
            <motion.div 
              key={proposal.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6 hover:shadow-xl hover:shadow-blue-900/5 transition-all"
            >
              <div className="flex items-start gap-4">
                <div className={cn(
                  "p-4 rounded-2xl shrink-0",
                  proposal.status === 'pending' ? "bg-amber-50 text-amber-600" :
                  proposal.status === 'approved' ? "bg-emerald-50 text-emerald-600" :
                  "bg-red-50 text-red-600"
                )}>
                  {proposal.status === 'pending' ? <Clock className="w-6 h-6" /> :
                   proposal.status === 'approved' ? <CheckCircle2 className="w-6 h-6" /> :
                   <XCircle className="w-6 h-6" />}
                </div>
                <div>
                  <h4 className="font-black text-lg text-slate-900">{proposal.title}</h4>
                  <p className="text-slate-500 font-bold text-sm">Tác giả: {proposal.author || 'Chưa rõ'}</p>
                  <p className="text-slate-400 text-xs mt-1">Gửi bởi: <span className="text-slate-600">{proposal.userName}</span> • {format(new Date(proposal.createdAt), 'dd MMMM yyyy, HH:mm', { locale: vi })}</p>
                  {proposal.reason && (
                    <div className="mt-4 p-3 bg-slate-50 rounded-xl text-sm italic text-slate-600 border-l-4 border-slate-200">
                      "{proposal.reason}"
                    </div>
                  )}
                  {proposal.adminNotes && (
                    <div className="mt-2 p-3 bg-blue-50 text-blue-700 rounded-xl text-xs font-bold flex items-center gap-2">
                       <MessageSquare className="w-4 h-4" /> Phản hồi: {proposal.adminNotes}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 self-end md:self-center">
                {profile?.role !== 'student' && proposal.status === 'pending' && (
                  <>
                    <button 
                      onClick={() => {
                        const note = prompt('Ghi chú (tùy chọn):');
                        handleUpdateStatus(proposal.id, 'approved', note || '');
                      }}
                      className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold shadow-lg shadow-emerald-100 hover:bg-emerald-700 transition-all"
                    >
                      Duyệt
                    </button>
                    <button 
                      onClick={() => {
                        const note = prompt('Lý do từ chối:');
                        handleUpdateStatus(proposal.id, 'rejected', note || '');
                      }}
                      className="px-4 py-2 bg-red-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-red-100 hover:bg-red-600 transition-all"
                    >
                      Từ chối
                    </button>
                  </>
                )}
                {profile?.role !== 'student' && (
                  <button 
                    onClick={() => handleDelete(proposal.id)}
                    className="p-2 text-slate-300 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}
              </div>
            </motion.div>
          ))}

          {filteredProposals.length === 0 && (
            <div className="py-20 text-center bg-white border border-dashed border-slate-200 rounded-[40px]">
              <p className="text-slate-400 font-medium italic">Chưa có đề xuất nào.</p>
            </div>
          )}
        </div>
      )}

      {/* Proposal Modal */}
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
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl p-8 overflow-hidden"
            >
              {isSuccess ? (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="flex flex-col items-center justify-center py-10 text-center"
                >
                  <div className="w-20 h-20 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mb-6 shadow-lg shadow-emerald-100">
                    <Check className="w-10 h-10" />
                  </div>
                  <h3 className="text-2xl font-black text-slate-900 mb-2">Đã gửi đề xuất!</h3>
                  <p className="text-slate-500 font-medium">Cảm ơn bạn đã đóng góp ý kiến để xây dựng thư viện tốt hơn.</p>
                </motion.div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-8">
                    <h3 className="text-2xl font-black text-blue-950">Gửi Đề Xuất Sách</h3>
                    <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-xl transition-colors"><XCircle className="w-6 h-6 text-slate-400" /></button>
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-6">
                    {error && (
                      <div className="p-4 bg-red-50 border border-red-100 rounded-2xl text-red-600 text-xs font-bold flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4" />
                        {error}
                      </div>
                    )}
                    <div className="space-y-2">
                      <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Tên cuốn sách *</label>
                  <input 
                    required
                    type="text" 
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                    value={formData.title}
                    onChange={e => setFormData({...formData, title: e.target.value})}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Tác giả (nếu biết)</label>
                  <input 
                    type="text" 
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                    value={formData.author}
                    onChange={e => setFormData({...formData, author: e.target.value})}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-black text-slate-400 uppercase tracking-widest pl-1">Lý do đề xuất (tại sao bạn muốn đọc?)</label>
                  <textarea 
                    rows={3}
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none resize-none"
                    value={formData.reason}
                    onChange={e => setFormData({...formData, reason: e.target.value})}
                  />
                </div>
                <button 
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-5 bg-blue-600 text-white rounded-3xl font-black text-lg shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all flex items-center justify-center gap-3 disabled:bg-slate-300"
                >
                  {isSubmitting ? <Loader2 className="w-6 h-6 animate-spin" /> : 'Gửi đăng ký đề xuất'}
                </button>
              </form>
              </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
