import React, { useState, useEffect } from 'react';
import { useAuth } from '../../App';
import { Users, UserCog, Loader2, ShieldAlert, Lock, Unlock, Search, ChevronLeft, ChevronRight, Database, Trash2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, onSnapshot, doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db, logActivity } from '../../lib/firebase';
import { UserProfile, UserRole } from '../../types';
import { cn } from '../../lib/utils';

export function UserManagementSection() {
  const { profile: adminProfile } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const usersPerPage = 10;

  useEffect(() => {
    if (adminProfile?.role !== 'admin' && adminProfile?.role !== 'superadmin' && adminProfile?.role !== 'teacher') return;

    const unsub = onSnapshot(collection(db, 'users'), (snap) => {
      let data = snap.docs.map(doc => ({ ...doc.data() as UserProfile, uid: doc.id }));
      if (adminProfile?.role === 'teacher') {
        data = data.filter(u => u.classId === adminProfile.classId);
      }
      setUsers(data);
      setLoading(false);
    });

    return () => unsub();
  }, [adminProfile?.role, adminProfile?.classId]);

  if (adminProfile?.role !== 'admin' && adminProfile?.role !== 'superadmin' && adminProfile?.role !== 'teacher') {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <ShieldAlert className="w-16 h-16 text-red-500 mb-4" />
        <h2 className="text-2xl font-black text-slate-900">Truy cập bị từ chối</h2>
        <p className="text-slate-500 font-medium">Bạn không có quyền để xem trang này.</p>
      </div>
    );
  }

  const handleUpdateRole = async (uid: string, newRole: UserRole) => {
    const targetUser = users.find(u => u.uid === uid);
    
    if (targetUser?.role === 'superadmin' && adminProfile?.role !== 'superadmin') {
      alert('Bạn không có quyền thay đổi role của Super Admin!');
      return;
    }

    if (newRole === 'superadmin' && adminProfile?.role !== 'superadmin') {
      alert('Chỉ Super Admin mới có thể thiết lập quyền Super Admin!');
      return;
    }

    if (adminProfile?.role === 'teacher' && newRole !== 'student') {
      alert('Giáo viên chỉ có thể quản lý vai trò học sinh!');
      return;
    }

    setUpdatingId(uid);
    try {
      await updateDoc(doc(db, 'users', uid), { role: newRole });
      await logActivity({
        userId: adminProfile.uid,
        userName: adminProfile.displayName,
        action: 'Cập nhật quyền',
        details: `Thay đổi quyền của user ${uid} thành ${newRole}`,
        type: 'admin'
      });
    } catch (err) {
      console.error(err);
      alert('Không thể cập nhật quyền hạn.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteUser = async (user: UserProfile) => {
    if (user.uid === adminProfile?.uid) {
      alert('Bạn không thể xóa tài khoản của chính mình ở đây!');
      return;
    }

    if (user.role === 'superadmin' && adminProfile?.role !== 'superadmin') {
      alert('Bạn không có quyền xóa tài khoản của Super Admin!');
      return;
    }

    if (adminProfile?.role === 'admin' && user.role !== 'student') {
      alert('Quản trị viên chỉ có thể xóa tài khoản học sinh!');
      return;
    }
    
    if (adminProfile?.role === 'teacher' && user.role !== 'student') {
      alert('Giáo viên chỉ có thể xóa tài khoản học sinh!');
      return;
    }

    if (!window.confirm(`Bạn có chắc chắn muốn xóa tài khoản của ${user.displayName}? Hành động này không thể hoàn tác.`)) {
      return;
    }

    setUpdatingId(user.uid);
    try {
      await deleteDoc(doc(db, 'users', user.uid));
      await logActivity({
        userId: adminProfile?.uid || 'unknown',
        userName: adminProfile?.displayName || 'Admin',
        action: 'Xóa tài khoản',
        details: `Đã xóa tài khoản của ${user.displayName} (${user.email})`,
        type: 'admin'
      });
      alert('Đã xóa tài khoản thành công.');
    } catch (err) {
      console.error(err);
      alert('Không thể xóa tài khoản. Kiểm tra lại quyền hạn của bạn.');
    } finally {
      setUpdatingId(null);
    }
  };

  const toggleUserLock = async (user: UserProfile) => {
    const newStatus = user.status === 'locked' ? 'active' : 'locked';
    try {
      await updateDoc(doc(db, 'users', user.uid), { status: newStatus });
      await logActivity({
        userId: adminProfile.uid,
        userName: adminProfile.displayName,
        action: newStatus === 'locked' ? 'Khóa tài khoản' : 'Mở khóa tài khoản',
        details: `${newStatus === 'locked' ? 'Khóa' : 'Mở khóa'} tài khoản của ${user.displayName}`,
        type: 'admin'
      });
    } catch (err) {
      console.error(err);
    }
  };

  const filteredUsers = users.filter(u => 
    u.displayName.toLowerCase().includes(search.toLowerCase()) ||
    u.email.toLowerCase().includes(search.toLowerCase())
  );

  const totalPages = Math.ceil(filteredUsers.length / usersPerPage);
  const paginatedUsers = filteredUsers.slice((page - 1) * usersPerPage, page * usersPerPage);

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <h2 className="text-3xl font-black text-blue-950 tracking-tight">Quản Lý Người Dùng</h2>
        <p className="text-slate-500 font-medium">Xem danh sách, phân quyền và quản lý trạng thái người dùng.</p>
      </div>

      <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
        <div className="p-8 border-b border-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-slate-900 text-white rounded-2xl">
              <UserCog className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 tracking-tight">Danh Sách Người Dùng</h3>
          </div>

          <div className="relative group w-full md:w-72">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-blue-600 transition-colors" />
            <input 
              type="text"
              placeholder="Tìm kiếm người dùng..."
              className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100">
                <th className="px-8 py-4 text-xs font-black text-slate-400 uppercase tracking-widest">Người dùng</th>
                <th className="px-8 py-4 text-xs font-black text-slate-400 uppercase tracking-widest text-center">Trạng thái</th>
                <th className="px-8 py-4 text-xs font-black text-slate-400 uppercase tracking-widest">Vai trò</th>
                <th className="px-8 py-4 text-xs font-black text-slate-400 uppercase tracking-widest text-right">Quyền & Khóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-20 text-center">
                    <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-4" />
                    <p className="text-slate-500 font-medium">Đang tải danh sách người dùng...</p>
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-20 text-center text-slate-400 italic">
                      Không tìm thấy người dùng nào phù hợp.
                  </td>
                </tr>
              ) : (
                paginatedUsers.map((user) => (
                  <tr key={user.uid} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-8 py-4">
                      <div className="flex items-center gap-3">
                        <img 
                          src={user.photoURL || `https://ui-avatars.com/api/?name=${user.displayName}`} 
                          className="w-10 h-10 rounded-xl ring-2 ring-slate-100" 
                          alt="" 
                        />
                        <div>
                            <p className="font-bold text-slate-900">{user.displayName}</p>
                            <p className="text-[10px] text-slate-400 font-medium lowercase">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-8 py-4 text-center">
                       <span className={cn(
                         "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider",
                         user.status === 'locked' ? "bg-red-100 text-red-600" : "bg-green-100 text-green-600"
                       )}>
                         {user.status === 'locked' ? 'Đã khóa' : 'Hoạt động'}
                       </span>
                    </td>
                    <td className="px-8 py-4">
                      <div className="flex items-center gap-2">
                         <span className={cn(
                           "px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider shadow-sm",
                           user.role === 'superadmin' ? "bg-slate-900 text-white" :
                           user.role === 'admin' ? "bg-red-50 text-red-600" : 
                           user.role === 'teacher' ? "bg-purple-50 text-purple-600" : 
                           "bg-blue-50 text-blue-600"
                         )}>
                           {user.role === 'superadmin' ? 'T.Quản Trị' : user.role === 'admin' ? 'Quản trị' : user.role === 'teacher' ? 'Giáo viên' : 'Học sinh'}
                         </span>
                      </div>
                    </td>
                    <td className="px-8 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleDeleteUser(user)}
                          disabled={updatingId === user.uid}
                          className="p-2.5 bg-red-50 text-red-600 rounded-xl hover:bg-red-600 hover:text-white transition-all disabled:opacity-50"
                          title="Xóa tài khoản"
                        >
                          {updatingId === user.uid ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                        </button>
                        <div className="w-px h-6 bg-slate-100 mx-1" />
                        <button
                          onClick={() => toggleUserLock(user)}
                          className={cn(
                            "p-2.5 rounded-xl transition-all",
                            user.status === 'locked' ? "bg-green-50 text-green-600 hover:bg-green-600 hover:text-white" : "bg-red-50 text-red-600 hover:bg-red-600 hover:text-white"
                          )}
                          title={user.status === 'locked' ? "Mở khóa" : "Khóa tài khoản"}
                        >
                          {user.status === 'locked' ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                        </button>
                        <div className="w-px h-6 bg-slate-100 mx-1" />
                        { (adminProfile?.role === 'superadmin' ? ['superadmin', 'admin', 'teacher', 'student'] : ['admin', 'teacher', 'student']).map((r) => (
                          <button
                            key={r}
                            disabled={updatingId === user.uid || user.role === r || (adminProfile?.role !== 'superadmin' && r === 'superadmin')}
                            onClick={() => handleUpdateRole(user.uid, r as UserRole)}
                            className={cn(
                              "w-8 h-8 rounded-lg flex items-center justify-center transition-all",
                              user.role === r 
                                ? "bg-slate-900 text-white" 
                                : (adminProfile?.role !== 'superadmin' && r === 'superadmin') ? "hidden" : "bg-slate-100 text-slate-400 hover:bg-slate-200"
                            )}
                            title={`Chuyển thành ${r}`}
                          >
                            {updatingId === user.uid && user.role !== r ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                                r === 'superadmin' ? <ShieldAlert className="w-3 h-3 text-red-500" /> :
                                r === 'admin' ? <ShieldAlert className="w-3 h-3" /> :
                                r === 'teacher' ? <Database className="w-3 h-3" /> :
                                <Users className="w-3 h-3" />
                            )}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="p-6 border-t border-slate-50 flex items-center justify-between">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">
            Trang {page} / {totalPages || 1}
          </p>
          <div className="flex gap-2">
            <button
              disabled={page === 1}
              onClick={() => setPage(p => p - 1)}
              className="p-2 bg-slate-50 text-slate-400 rounded-xl hover:bg-slate-100 disabled:opacity-30 transition-all border border-slate-100"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage(p => p + 1)}
              className="p-2 bg-slate-50 text-slate-400 rounded-xl hover:bg-slate-100 disabled:opacity-30 transition-all border border-slate-100"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
