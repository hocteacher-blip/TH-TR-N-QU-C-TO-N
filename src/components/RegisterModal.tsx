import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { UserPlus, School, User, CircleDot, Loader2, Sparkles, X, Fingerprint } from 'lucide-react';
import { collection, onSnapshot, doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { UserProfile, SchoolClass } from '../types';
import { cn } from '../lib/utils';
import { getAuth, signOut } from 'firebase/auth';

interface RegisterModalProps {
  profile: UserProfile;
  isOpen: boolean;
  onComplete: (updatedProfile: UserProfile) => void;
  onClose?: () => void;
}

export function RegisterModal({ profile, isOpen, onComplete, onClose }: RegisterModalProps) {
  const [name, setName] = useState(profile.displayName || '');
  const [classId, setClassId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [gender, setGender] = useState<'Nam' | 'Nữ' | 'Khác'>('Nam');
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogout = () => {
    signOut(getAuth());
    if (onClose) onClose();
  };

  useEffect(() => {
    if (isOpen) {
      const unsub = onSnapshot(collection(db, 'classes'), (snap) => {
        setClasses(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as SchoolClass)));
      });
      return unsub;
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !classId) return;

    setLoading(true);
    setError(null);
    try {
      const updates = {
        displayName: name,
        classId: classId,
        studentId: studentId,
        gender: gender,
        isProfileComplete: true
      };

      await updateDoc(doc(db, 'users', profile.uid), updates);
      onComplete({ ...profile, ...updates });
    } catch (error: any) {
      console.error("Error updating profile:", error);
      setError('Có lỗi xảy ra khi cập nhật thông tin. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-blue-950/40 backdrop-blur-md"
          />
          
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl overflow-hidden"
          >
            <button 
              onClick={handleLogout}
              className="absolute top-6 right-6 p-2 bg-slate-50 text-slate-400 hover:text-red-500 rounded-xl transition-colors z-10"
              title="Đăng xuất"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="p-8 md:p-12">
              <AnimatePresence mode="wait">
                {error ? (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="flex flex-col items-center text-center py-10"
                  >
                    <div className="w-20 h-20 bg-red-50 text-red-500 rounded-full flex items-center justify-center mb-6">
                      <X className="w-10 h-10" />
                    </div>
                    <h3 className="text-2xl font-black text-red-600 mb-2">Đăng ký thất bại</h3>
                    <p className="text-slate-500 font-medium mb-8">{error}</p>
                    <button 
                      onClick={() => setError(null)}
                      className="px-8 py-4 bg-slate-900 text-white rounded-2xl font-bold hover:bg-slate-800 transition-all flex items-center gap-2"
                    >
                      <X className="w-4 h-4" /> Đóng & Thử lại
                    </button>
                  </motion.div>
                ) : (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="space-y-8"
                  >
                    <div className="flex flex-col items-center text-center">
                      <div className="w-20 h-20 bg-blue-50 rounded-full flex items-center justify-center mb-6 relative">
                        <UserPlus className="w-10 h-10 text-blue-600" />
                        <div className="absolute -top-1 -right-1">
                          <Sparkles className="w-6 h-6 text-yellow-500 fill-yellow-500 animate-pulse" />
                        </div>
                      </div>
                      <h2 className="text-3xl font-black text-blue-950 tracking-tight leading-tight">Hoàn tất đăng ký</h2>
                      <p className="text-slate-500 font-medium mt-2">Vui lòng cập nhật thông tin để bắt đầu sử dụng thư viện.</p>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-6">
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-4">Họ và tên</label>
                        <div className="relative">
                          <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                          <input
                            required
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="w-full pl-12 pr-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-800 focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                            placeholder="Nhập họ và tên của bạn"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-4">Lớp học</label>
                          <div className="relative">
                            <School className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                            <select
                              required
                              value={classId}
                              onChange={(e) => setClassId(e.target.value)}
                              className="w-full pl-12 pr-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-800 appearance-none focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none text-sm"
                            >
                              <option value="">Lớp của bạn</option>
                              {classes.map((cls) => (
                                <option key={cls.id} value={cls.name}>{cls.name}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-4">Mã học sinh</label>
                          <div className="relative">
                            <Fingerprint className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                            <input
                              type="text"
                              value={studentId}
                              onChange={(e) => setStudentId(e.target.value)}
                              className="w-full pl-12 pr-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-800 focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none text-sm"
                              placeholder="Mã HS (tùy chọn)"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-4">Giới tính</label>
                        <div className="grid grid-cols-3 gap-3">
                          {(['Nam', 'Nữ', 'Khác'] as const).map((g) => (
                            <button
                              key={g}
                              type="button"
                              onClick={() => setGender(g)}
                              className={cn(
                                "py-4 rounded-2xl font-bold flex items-center justify-center gap-2 border transition-all text-xs",
                                gender === g 
                                  ? "bg-blue-600 border-blue-600 text-white shadow-lg shadow-blue-100" 
                                  : "bg-slate-50 border-slate-100 text-slate-500 hover:bg-slate-100"
                              )}
                            >
                              <CircleDot className={cn("w-3 h-3", gender === g ? "fill-white" : "text-slate-300")} />
                              {g}
                            </button>
                          ))}
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading || !name || !classId}
                        className="w-full py-5 bg-blue-600 text-white rounded-3xl font-black text-lg shadow-xl shadow-blue-100 hover:bg-blue-700 hover:-translate-y-1 active:translate-y-0 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3 mt-4"
                      >
                        {loading ? <Loader2 className="w-6 h-6 animate-spin" /> : <UserPlus className="w-6 h-6" />}
                        Xác nhận đăng ký
                      </button>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>
              
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest text-center mt-8 leading-relaxed">
                Thông tin này giúp chúng tôi quản lý thành viên <br /> và bình chọn sách phù hợp hơn.
              </p>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
