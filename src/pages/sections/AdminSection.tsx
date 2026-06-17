import React, { useState, useEffect } from 'react';
import { useAuth } from '../../App';
import { useToast } from '../../context/ToastContext';
import { Users, UserPlus, Database, Settings, ShieldAlert, FileSpreadsheet, Download, Loader2, Check, UserCog, Mail, Plus, Pencil, Trash2, LayoutGrid, GraduationCap, X, Lock, Unlock, Zap, Activity, Clock as ClockIcon, Bell, BarChart3, PieChart, TrendingUp, FileText, AlertTriangle, ChevronLeft, ChevronRight, Search, Award } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, onSnapshot, doc, updateDoc, addDoc, deleteDoc, setDoc, query, orderBy, limit } from 'firebase/firestore';
import { db, logActivity, handleFirestoreError, OperationType } from '../../lib/firebase';
import { UserProfile, UserRole, SchoolClass, ActivityLog, Announcement, Book, Borrowing, BookReport, Badge } from '../../types';
import { cn } from '../../lib/utils';

export function AdminSection() {
  const { profile: adminProfile } = useAuth();
  const { toast } = useToast();
  const [activeSubTab, setActiveSubTab] = useState<'users' | 'classes' | 'logs' | 'announcements' | 'reports' | 'book-reports' | 'badges'>('users');
  
  // Users State
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userPage, setUserPage] = useState(1);
  const usersPerPage = 10;

  // Badges State
  const [badges, setBadges] = useState<Badge[]>([]);
  const [badgesLoading, setBadgesLoading] = useState(true);
  const [isBadgeModalOpen, setIsBadgeModalOpen] = useState(false);
  const [editingBadge, setEditingBadge] = useState<Badge | null>(null);
  const [badgeForm, setBadgeForm] = useState<Partial<Badge>>({
    name: '',
    description: '',
    iconName: 'Award',
    pointsRequired: 0,
    borrowCountRequired: 0,
    otherCriteria: '',
    color: '#3b82f6'
  });

  // Classes State
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classesLoading, setClassesLoading] = useState(true);
  const [isClassModalOpen, setIsClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [classForm, setClassForm] = useState({ name: '', grade: '' });

  // Logs State
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);

  // Announcements State
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementsLoading, setAnnouncementsLoading] = useState(true);
  const [isAnnModalOpen, setIsAnnModalOpen] = useState(false);
  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [annForm, setAnnForm] = useState({ 
    title: '', 
    message: '', 
    type: 'info' as Announcement['type'],
    active: true 
  });

  // Book Reports State
  const [bookReports, setBookReports] = useState<BookReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);

  // Reports State
  const [books, setBooks] = useState<Book[]>([]);
  const [borrows, setBorrows] = useState<Borrowing[]>([]);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (adminProfile?.role !== 'admin' && adminProfile?.role !== 'superadmin' && adminProfile?.role !== 'teacher') return;

    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      let data = snap.docs.map(doc => ({ ...doc.data() as UserProfile, uid: doc.id }));
      if (adminProfile?.role === 'teacher') {
        data = data.filter(u => u.classId === adminProfile.classId);
      }
      setUsers(data);
      setUsersLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'users');
    });

    const unsubClasses = onSnapshot(collection(db, 'classes'), (snap) => {
      let data = snap.docs.map(doc => ({ ...doc.data() as SchoolClass, id: doc.id }));
      if (adminProfile?.role === 'teacher') {
        data = data.filter(c => c.name === adminProfile.classId);
      }
      setClasses(data);
      setClassesLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'classes');
    });

    const logsQuery = query(collection(db, 'logs'), orderBy('timestamp', 'desc'), limit(100));
    const unsubLogs = onSnapshot(logsQuery, (snap) => {
      let data = snap.docs.map(doc => ({ ...doc.data() as ActivityLog, id: doc.id }));
      if (adminProfile?.role === 'teacher') {
        // Teachers only see logs related to their class or themselves
        const myClass = adminProfile.classId;
        data = data.filter(log => {
          if (log.userId === adminProfile.uid) return true;
          return users.some(u => u.displayName === log.userName && u.classId === myClass);
        });
      }
      setLogs(data);
      setLogsLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'logs');
    });

    const annQuery = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'));
    const unsubAnn = onSnapshot(annQuery, (snap) => {
      setAnnouncements(snap.docs.map(doc => ({ ...doc.data() as Announcement, id: doc.id })));
      setAnnouncementsLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'announcements');
    });

    const unsubBooks = onSnapshot(collection(db, 'books'), (snap) => {
      setBooks(snap.docs.map(doc => ({ ...doc.data() as Book, id: doc.id })));
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'books');
    });

    const unsubBorrows = onSnapshot(collection(db, 'borrowings'), (snap) => {
      setBorrows(snap.docs.map(doc => ({ ...doc.data() as Borrowing, id: doc.id })));
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'borrowings');
    });

    const unsubReports = onSnapshot(query(collection(db, 'bookReports'), orderBy('createdAt', 'desc')), (snap) => {
      setBookReports(snap.docs.map(doc => ({ ...doc.data() as BookReport, id: doc.id })));
      setReportsLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'bookReports');
    });

    const unsubBadges = onSnapshot(query(collection(db, 'badges'), orderBy('createdAt', 'desc')), (snap) => {
      setBadges(snap.docs.map(doc => ({ ...doc.data() as Badge, id: doc.id })));
      setBadgesLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'badges');
    });

    return () => {
      unsubUsers();
      unsubClasses();
      unsubLogs();
      unsubAnn();
      unsubBooks();
      unsubBorrows();
      unsubReports();
      unsubBadges();
    };
  }, [adminProfile?.role]);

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
      toast('Bạn không có quyền thay đổi role của Super Admin!', 'error');
      return;
    }

    if (newRole === 'superadmin' && adminProfile?.role !== 'superadmin') {
      toast('Chỉ Super Admin mới có thể thiết lập quyền Super Admin!', 'error');
      return;
    }

    if (adminProfile?.role === 'teacher' && newRole !== 'student') {
      toast('Giáo viên chỉ có thể quản lý vai trò học sinh!', 'error');
      return;
    }

    setUpdatingId(uid);
    try {
      await updateDoc(doc(db, 'users', uid), { role: newRole });
      toast('Cập nhật quyền hạn thành công.', 'success');
      await logActivity({
        userId: adminProfile.uid,
        userName: adminProfile.displayName,
        action: 'Cập nhật quyền',
        details: `Thay đổi quyền của user ${uid} thành ${newRole}`,
        type: 'admin'
      });
    } catch (err) {
      console.error(err);
      toast('Không thể cập nhật quyền hạn.', 'error');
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

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingClass) {
        await updateDoc(doc(db, 'classes', editingClass.id), classForm);
      } else {
        await addDoc(collection(db, 'classes'), classForm);
      }
      setIsClassModalOpen(false);
      setEditingClass(null);
      setClassForm({ name: '', grade: '' });
    } catch (err) {
      console.error(err);
      toast('Không thể lưu thông tin lớp học.', 'error');
    }
  };

  const handleDeleteClass = async (id: string) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa lớp học này? Dữ liệu thống kê của lớp cũng sẽ bị ảnh hưởng.')) {
      try {
        await deleteDoc(doc(db, 'classes', id));
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingAnn) {
        await updateDoc(doc(db, 'announcements', editingAnn.id), {
          ...annForm,
          updatedAt: new Date().toISOString()
        });
      } else {
        await addDoc(collection(db, 'announcements'), {
          ...annForm,
          createdAt: new Date().toISOString()
        });
      }
      setIsAnnModalOpen(false);
      setEditingAnn(null);
      setAnnForm({ title: '', message: '', type: 'info', active: true });
    } catch (err) {
      console.error(err);
      toast('Không thể lưu thông báo.', 'error');
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa thông báo này?')) {
      try {
        await deleteDoc(doc(db, 'announcements', id));
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleUpdateReportStatus = async (reportId: string, newStatus: 'resolved' | 'dismissed') => {
    try {
      await updateDoc(doc(db, 'bookReports', reportId), { status: newStatus });
    } catch (err) {
      console.error(err);
      toast('Không thể cập nhật trạng thái báo cáo.', 'error');
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (window.confirm('Xóa báo cáo này khỏi hệ thống?')) {
      try {
        await deleteDoc(doc(db, 'bookReports', reportId));
      } catch (err) {
        console.error(err);
        toast('Không thể xóa báo cáo.', 'error');
      }
    }
  };

  const handleSaveBadge = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingBadge) {
        await updateDoc(doc(db, 'badges', editingBadge.id), {
          ...badgeForm,
          updatedAt: new Date().toISOString()
        });
        toast('Cập nhật huy hiệu thành công.', 'success');
      } else {
        await addDoc(collection(db, 'badges'), {
          ...badgeForm,
          createdAt: new Date().toISOString()
        });
        toast('Thêm huy hiệu mới thành công.', 'success');
      }
      setIsBadgeModalOpen(false);
      setEditingBadge(null);
      setBadgeForm({ name: '', description: '', iconName: 'Award', pointsRequired: 0, borrowCountRequired: 0, otherCriteria: '', color: '#3b82f6' });
    } catch (err) {
      console.error(err);
      toast('Không thể lưu huy hiệu.', 'error');
    }
  };

  const handleDeleteBadge = async (id: string) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa huy hiệu này?')) {
      try {
        await deleteDoc(doc(db, 'badges', id));
        toast('Đã xóa huy hiệu.', 'success');
      } catch (err) {
        console.error(err);
      }
    }
  };

  const toggleAnnouncementActive = async (ann: Announcement) => {
    try {
      await updateDoc(doc(db, 'announcements', ann.id), { active: !ann.active });
    } catch (err) {
      console.error(err);
    }
  };

  const exportToCSV = (filename: string, rows: any[]) => {
    if (!rows || !rows.length) {
        toast('Không có dữ liệu để xuất.', 'info');
        return;
    }
    const separator = ',';
    const keys = Object.keys(rows[0]);
    // UTF-8 BOM to support Unicode in Excel
    const csvContent = "\ufeff" +
      keys.join(separator) +
      '\n' +
      rows.map(row => {
        return keys.map(k => {
          let cell = row[k] === null || row[k] === undefined ? '' : row[k];
          cell = cell.toString().replace(/"/g, '""');
          if (cell.search(/("|,|\n)/g) >= 0) cell = `"${cell}"`;
          return cell;
        }).join(separator);
      }).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `${filename}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const generateUserActivityReport = () => {
    const data = logs.map(log => ({
      'Thời gian': new Date(log.timestamp).toLocaleString('vi-VN'),
      'Người thực hiện': log.userName,
      'Hành động': log.action,
      'Chi tiết': log.details,
      'Loại': log.type
    }));
    exportToCSV('Bao_cao_nhat_ky_hoat_dong', data);
  };

  const generateLendingReport = () => {
    const data = borrows.map(borrow => ({
      'Mã mượn': borrow.id,
      'Tên sách': borrow.bookTitle,
      'Người mượn': borrow.userName,
      'Ngày mượn': new Date(borrow.borrowDate).toLocaleDateString('vi-VN'),
      'Hạn trả': new Date(borrow.dueDate).toLocaleDateString('vi-VN'),
      'Ngày trả thực tế': borrow.returnDate ? new Date(borrow.returnDate).toLocaleDateString('vi-VN') : 'Chưa trả',
      'Trạng thái': borrow.status === 'borrowed' ? 'Đang mượn' : 
                   borrow.status === 'returned' ? 'Đã trả' : 
                   borrow.status === 'overdue' ? 'Quá hạn' : 
                   borrow.status === 'requested' ? 'Đang yêu cầu' : 'Mất',
      'Ghi chú': borrow.notes || ''
    }));
    exportToCSV('Bao_cao_muon_tra_sach', data);
  };

  const generatePopularBooksReport = () => {
    const borrowCounts = borrows.reduce((acc, b) => {
        acc[b.bookId] = (acc[b.bookId] || 0) + 1;
        return acc;
    }, {} as Record<string, number>);

    const data = books
        .map(book => ({
            'Tên sách': book.title,
            'Tác giả': book.author,
            'Thể loại': book.category,
            'Độ tuổi': book.ageGroup || 'Tất cả',
            'Số lượt mượn': borrowCounts[book.id] || 0,
            'Số lượng hiện có': book.available,
            'Tổng số lượng': book.quantity
        }))
        .sort((a, b) => b['Số lượt mượn'] - a['Số lượt mượn']);

    exportToCSV('Bao_cao_sach_pho_bien', data);
  };

  return (
    <div className="space-y-8 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black text-blue-950 tracking-tight">Trung Tâm Quản Trị</h2>
          <p className="text-slate-500 font-medium">Quản lý người dùng, lớp học và hệ thống.</p>
        </div>
        
        <div className="bg-white p-1 rounded-2xl border border-slate-200 flex gap-1 shadow-sm overflow-x-auto scrollbar-hide">
          {[
            { id: 'users', label: 'Người dùng', icon: Users, roles: ['superadmin', 'admin', 'teacher'] },
            { id: 'classes', label: 'Lớp học', icon: GraduationCap, roles: ['superadmin', 'admin', 'teacher'] },
            { id: 'book-reports', label: 'Báo lỗi sách', icon: AlertTriangle, roles: ['superadmin', 'admin'] },
            { id: 'announcements', label: 'Thông báo', icon: Bell, roles: ['superadmin', 'admin'] },
            { id: 'badges', label: 'Huy hiệu', icon: Award, roles: ['superadmin', 'admin', 'teacher'] },
            { id: 'reports', label: 'Báo cáo', icon: FileSpreadsheet, roles: ['superadmin', 'admin'] },
            { id: 'logs', label: 'Nhật ký', icon: Activity, roles: ['superadmin', 'admin', 'teacher'] },
          ].filter(tab => tab.roles.includes(adminProfile?.role as string)).map(tab => {
            const pendingCount = tab.id === 'book-reports' ? bookReports.filter(r => r.status === 'pending').length : 0;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id as any)}
                className={cn(
                  "flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold transition-all whitespace-nowrap",
                  activeSubTab === tab.id ? "bg-blue-600 text-white shadow-lg shadow-blue-100" : "text-slate-500 hover:bg-slate-50"
                )}
              >
                <tab.icon className="w-4 h-4" /> 
                {tab.label}
                {pendingCount > 0 && (
                  <span className={cn(
                    "ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-black",
                    activeSubTab === tab.id ? "bg-white text-blue-600" : "bg-red-500 text-white"
                  )}>
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="p-4 bg-blue-50 text-blue-600 rounded-2xl">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Tổng người dùng</p>
            <p className="text-2xl font-black text-slate-900">{users.length}</p>
          </div>
        </div>
        <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="p-4 bg-purple-50 text-purple-600 rounded-2xl">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Tổng số lớp</p>
            <p className="text-2xl font-black text-slate-900">{classes.length}</p>
          </div>
        </div>
        <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="p-4 bg-green-50 text-green-600 rounded-2xl">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Vai trò GV/Admin</p>
            <p className="text-2xl font-black text-slate-900">{users.filter(u => u.role !== 'student').length}</p>
          </div>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {activeSubTab === 'users' ? (
          <motion.section 
            key="users"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden"
          >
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
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    setUserPage(1);
                  }}
                />
              </div>
            </div>

            <div className="overflow-x-auto font-sans">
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
                  {usersLoading ? (
                    <tr>
                      <td colSpan={4} className="py-20 text-center">
                        <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-4" />
                        <p className="text-slate-500 font-medium">Đang tải danh sách người dùng...</p>
                      </td>
                    </tr>
                  ) : (
                    (() => {
                      const filteredUsers = users.filter(u => 
                        u.displayName.toLowerCase().includes(userSearch.toLowerCase()) ||
                        u.email.toLowerCase().includes(userSearch.toLowerCase())
                      );
                      const totalPages = Math.ceil(filteredUsers.length / usersPerPage);
                      const paginatedUsers = filteredUsers.slice((userPage - 1) * usersPerPage, userPage * usersPerPage);

                      if (filteredUsers.length === 0) {
                        return (
                          <tr>
                            <td colSpan={4} className="py-20 text-center text-slate-400 italic">
                                Không tìm thấy người dùng nào phù hợp.
                            </td>
                          </tr>
                        );
                      }

                      return paginatedUsers.map((user) => (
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
                      ));
                    })()
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-6 border-t border-slate-50 flex items-center justify-between">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">
                Trang {userPage} / {Math.ceil(users.filter(u => 
                  u.displayName.toLowerCase().includes(userSearch.toLowerCase()) ||
                  u.email.toLowerCase().includes(userSearch.toLowerCase())
                ).length / usersPerPage) || 1}
              </p>
              <div className="flex gap-2">
                <button
                  disabled={userPage === 1}
                  onClick={() => setUserPage(p => p - 1)}
                  className="p-2 bg-slate-50 text-slate-400 rounded-xl hover:bg-slate-100 disabled:opacity-30 transition-all border border-slate-100"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  disabled={userPage >= Math.ceil(users.filter(u => 
                    u.displayName.toLowerCase().includes(userSearch.toLowerCase()) ||
                    u.email.toLowerCase().includes(userSearch.toLowerCase())
                  ).length / usersPerPage)}
                  onClick={() => setUserPage(p => p + 1)}
                  className="p-2 bg-slate-50 text-slate-400 rounded-xl hover:bg-slate-100 disabled:opacity-30 transition-all border border-slate-100"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          </motion.section>
        ) : activeSubTab === 'classes' ? (
          <motion.section 
            key="classes"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden"
          >
            <div className="p-8 border-b border-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-blue-600 text-white rounded-2xl">
                  <LayoutGrid className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 tracking-tight">Danh Sách Lớp Học</h3>
              </div>
              {adminProfile?.role !== 'teacher' && (
                <button
                  onClick={() => {
                    setEditingClass(null);
                    setClassForm({ name: '', grade: '' });
                    setIsClassModalOpen(true);
                  }}
                  className="flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-xl text-sm font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all font-sans"
                >
                  <Plus className="w-4 h-4" /> Thêm lớp mới
                </button>
              )}
            </div>

            <div className="overflow-x-auto font-sans">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    <th className="px-8 py-4 text-xs font-black text-slate-400 uppercase tracking-widest">Tên Lớp</th>
                    <th className="px-8 py-4 text-xs font-black text-slate-400 uppercase tracking-widest">Khối</th>
                    <th className="px-8 py-4 text-xs font-black text-slate-400 uppercase tracking-widest text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {classesLoading ? (
                    <tr>
                      <td colSpan={3} className="py-20 text-center">
                        <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-4" />
                        <p className="text-slate-500 font-medium">Đang tải danh sách lớp học...</p>
                      </td>
                    </tr>
                  ) : (
                    classes.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-8 py-4">
                          <p className="font-bold text-slate-900">Lớp {c.name}</p>
                        </td>
                        <td className="px-8 py-4">
                          <span className="px-3 py-1 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold">
                            Khối {c.grade}
                          </span>
                        </td>
                        <td className="px-8 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {adminProfile?.role !== 'teacher' && (
                              <>
                                <button
                                  onClick={() => {
                                    setEditingClass(c);
                                    setClassForm({ name: c.name, grade: c.grade });
                                    setIsClassModalOpen(true);
                                  }}
                                  className="p-2.5 bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-600 rounded-xl transition-all"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleDeleteClass(c.id)}
                                  className="p-2.5 bg-slate-100 text-slate-500 hover:bg-red-50 hover:text-red-600 rounded-xl transition-all"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </motion.section>
        ) : activeSubTab === 'book-reports' ? (
          <motion.section 
            key="book-reports"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden"
          >
            <div className="p-8 border-b border-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-red-500 text-white rounded-2xl">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 tracking-tight">Danh Sách Báo Lỗi Sách</h3>
              </div>
              <div className="flex items-center gap-2 px-4 py-2 bg-slate-50 rounded-xl text-xs font-bold text-slate-500">
                {bookReports.filter(r => r.status === 'pending').length} báo cáo mới
              </div>
            </div>
            
            <div className="p-8 space-y-4">
               {reportsLoading ? (
                 <div className="py-20 text-center">
                    <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
                 </div>
               ) : bookReports.length === 0 ? (
                 <div className="py-20 text-center text-slate-400 italic">
                    Chưa có báo cáo nào được gửi.
                 </div>
               ) : (
                 bookReports.map((report) => (
                   <div key={report.id} className="p-6 bg-slate-50 rounded-3xl border border-slate-100 flex flex-col md:flex-row gap-6 relative group">
                      <div className="flex-1 space-y-3">
                        <div className="flex items-center gap-2">
                           <span className={cn(
                             "px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider",
                             report.status === 'pending' ? "bg-amber-100 text-amber-600" :
                             report.status === 'resolved' ? "bg-emerald-100 text-emerald-600" : "bg-slate-200 text-slate-500"
                           )}>
                             {report.status}
                           </span>
                           <span className="text-[10px] font-bold text-slate-400 capitalize">
                             {new Date(report.createdAt).toLocaleString('vi-VN')}
                           </span>
                        </div>
                        <h4 className="text-lg font-black text-slate-900">Sách: {report.bookTitle}</h4>
                        <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
                           <Users className="w-3 h-3" /> Báo cáo bởi: {report.userName}
                        </div>
                        <div className="p-4 bg-white rounded-2xl border border-slate-200">
                           <p className="text-[10px] font-black text-red-400 uppercase tracking-widest mb-1">Vấn đề: {report.reason}</p>
                           <p className="text-sm text-slate-600 font-medium">{report.details || 'Không có mô tả chi tiết.'}</p>
                        </div>
                      </div>
                      <div className="flex flex-row md:flex-col gap-2 justify-end">
                         {report.status === 'pending' && (
                           <>
                             <button 
                               onClick={() => handleUpdateReportStatus(report.id, 'resolved')}
                               className="p-3 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-all flex items-center justify-center gap-2 text-xs font-black"
                             >
                                <Check className="w-4 h-4" /> Đã xử lý
                             </button>
                             <button 
                               onClick={() => handleUpdateReportStatus(report.id, 'dismissed')}
                               className="p-3 bg-slate-200 text-slate-600 rounded-xl hover:bg-slate-300 transition-all flex items-center justify-center gap-2 text-xs font-black"
                             >
                                <X className="w-4 h-4" /> Bỏ qua
                             </button>
                           </>
                         )}
                         <button 
                           onClick={() => handleDeleteReport(report.id)}
                           className="p-3 bg-red-50 text-red-600 rounded-xl hover:bg-red-600 hover:text-white transition-all flex items-center justify-center gap-2 text-xs font-black"
                         >
                            <Trash2 className="w-4 h-4" /> Xóa
                         </button>
                      </div>
                   </div>
                 ))
               )}
            </div>
          </motion.section>
        ) : activeSubTab === 'announcements' ? (
          <motion.section 
            key="announcements"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden"
          >
            <div className="p-8 border-b border-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-amber-500 text-white rounded-2xl">
                  <Bell className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 tracking-tight">Quản Lý Thông Báo Hệ Thống</h3>
              </div>
              <button
                onClick={() => {
                  setEditingAnn(null);
                  setAnnForm({ title: '', message: '', type: 'info', active: true });
                  setIsAnnModalOpen(true);
                }}
                className="flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-xl text-sm font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all font-sans"
              >
                <Plus className="w-4 h-4" /> Đăng thông báo mới
              </button>
            </div>

            <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-6">
              {announcementsLoading ? (
                <div className="col-span-full py-20 text-center">
                  <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-4" />
                  <p className="text-slate-500 font-medium">Đang tải thông báo...</p>
                </div>
              ) : announcements.length === 0 ? (
                  <div className="col-span-full py-20 text-center text-slate-400 italic">
                      Chưa có thông báo nào được tạo.
                  </div>
              ) : (
                announcements.map((ann) => (
                  <div key={ann.id} className="bg-slate-50 rounded-3xl p-6 border border-slate-100 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <span className={cn(
                          "px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider",
                          ann.type === 'info' ? "bg-blue-100 text-blue-600" :
                          ann.type === 'warning' ? "bg-amber-100 text-amber-600" :
                          ann.type === 'success' ? "bg-emerald-100 text-emerald-600" : "bg-red-100 text-red-600"
                        )}>
                          {ann.type}
                        </span>
                        <button 
                          onClick={() => toggleAnnouncementActive(ann)}
                          className={cn(
                              "text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full transition-all",
                              ann.active ? "bg-emerald-50 text-emerald-600" : "bg-slate-200 text-slate-400"
                          )}
                        >
                          {ann.active ? 'Đang bật' : 'Đang tắt'}
                        </button>
                      </div>
                      <h4 className="text-lg font-black text-slate-900 mb-2 truncate">{ann.title}</h4>
                      <p className="text-sm text-slate-500 font-medium line-clamp-2 mb-4 leading-relaxed">{ann.message}</p>
                    </div>
                    <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                      <span className="text-[10px] font-bold text-slate-400">{new Date(ann.createdAt).toLocaleDateString('vi-VN')}</span>
                      <div className="flex items-center gap-2">
                         <button 
                           onClick={() => {
                              setEditingAnn(ann);
                              setAnnForm({ title: ann.title, message: ann.message, type: ann.type, active: ann.active });
                              setIsAnnModalOpen(true);
                           }}
                           className="p-2 transition-colors text-slate-400 hover:text-blue-600"
                         >
                           <Pencil className="w-4 h-4" />
                         </button>
                         <button 
                           onClick={() => handleDeleteAnnouncement(ann.id)}
                           className="p-2 transition-colors text-slate-400 hover:text-red-600"
                         >
                           <Trash2 className="w-4 h-4" />
                         </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.section>
        ) : activeSubTab === 'badges' ? (
          <motion.section 
            key="badges"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden"
          >
            <div className="p-8 border-b border-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-blue-600 text-white rounded-2xl">
                  <Award className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 tracking-tight">Quản Lý Huy Hiệu Thành Tích</h3>
              </div>
              <button
                onClick={() => {
                  setEditingBadge(null);
                  setBadgeForm({ name: '', description: '', iconName: 'Award', pointsRequired: 0, borrowCountRequired: 0, otherCriteria: '', color: '#3b82f6' });
                  setIsBadgeModalOpen(true);
                }}
                className="flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-xl text-sm font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all font-sans"
              >
                <Plus className="w-4 h-4" /> Tạo huy hiệu mới
              </button>
            </div>

            <div className="p-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {badgesLoading ? (
                <div className="col-span-full py-20 text-center">
                  <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-4" />
                  <p className="text-slate-500 font-medium">Đang tải huy hiệu...</p>
                </div>
              ) : badges.length === 0 ? (
                <div className="col-span-full py-20 text-center text-slate-400 italic">
                  Chưa có huy hiệu nào được tạo.
                </div>
              ) : (
                badges.map((badge) => (
                  <div key={badge.id} className="bg-slate-50 rounded-3xl p-6 border border-slate-100 flex flex-col justify-between group hover:bg-white hover:shadow-xl transition-all duration-300">
                    <div>
                      <div className="flex items-center gap-4 mb-4">
                        <div 
                          className="w-16 h-16 rounded-2xl flex items-center justify-center text-white shadow-lg shrink-0"
                          style={{ backgroundColor: badge.color || '#3b82f6' }}
                        >
                          <Award className="w-8 h-8" />
                        </div>
                        <div>
                          <h4 className="text-lg font-black text-slate-900 leading-tight">{badge.name}</h4>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {badge.pointsRequired ? (
                              <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-[9px] font-bold">
                                {badge.pointsRequired} Điểm
                              </span>
                            ) : null}
                            {badge.borrowCountRequired ? (
                              <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded text-[9px] font-bold">
                                {badge.borrowCountRequired} Lượt mượn
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <p className="text-sm text-slate-500 font-medium mb-4 line-clamp-2">{badge.description}</p>
                      {badge.otherCriteria && (
                        <div className="p-3 bg-white/50 rounded-xl border border-slate-200/50 mb-4">
                          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1 font-sans">Tiêu chí khác</p>
                          <p className="text-[11px] font-bold text-slate-600">{badge.otherCriteria}</p>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
                      <button 
                        onClick={() => {
                          setEditingBadge(badge);
                          setBadgeForm({ 
                            name: badge.name, 
                            description: badge.description, 
                            iconName: badge.iconName,
                            pointsRequired: badge.pointsRequired || 0,
                            borrowCountRequired: badge.borrowCountRequired || 0,
                            otherCriteria: badge.otherCriteria || '',
                            color: badge.color || '#3b82f6'
                          });
                          setIsBadgeModalOpen(true);
                        }}
                        className="p-2 transition-colors text-slate-400 hover:text-blue-600"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={() => handleDeleteBadge(badge.id)}
                        className="p-2 transition-colors text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.section>
        ) : activeSubTab === 'reports' ? (
          <motion.section 
            key="reports"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="space-y-6"
          >
            <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden p-8">
              <div className="flex items-center gap-3 mb-8">
                <div className="p-3 bg-emerald-500 text-white rounded-2xl">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-900 tracking-tight">Xuất Báo Cáo Hệ Thống</h3>
                  <p className="text-sm text-slate-500 font-medium">Tải xuống các báo cáo thống kê dưới dạng tệp CSV.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                 {/* User Activity Report */}
                <div className="bg-slate-50 rounded-[32px] p-6 border border-slate-100 flex flex-col items-center text-center group hover:bg-white hover:shadow-xl hover:shadow-slate-200/50 transition-all duration-500">
                  <div className="w-16 h-16 bg-blue-100 text-blue-600 rounded-2xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                    <Activity className="w-8 h-8" />
                  </div>
                  <h4 className="text-lg font-black text-slate-900 mb-2">Hoạt động Người dùng</h4>
                  <p className="text-xs text-slate-500 font-medium mb-6 leading-relaxed">Xuất nhật ký các hành động của người dùng trên toàn hệ thống.</p>
                  <button 
                    onClick={generateUserActivityReport}
                    className="w-full py-4 bg-white border-2 border-blue-600 text-blue-600 rounded-2xl font-black text-xs hover:bg-blue-600 hover:text-white transition-all flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" /> Tải về CSV
                  </button>
                </div>

                {/* Lending Statistics Report */}
                <div className="bg-slate-50 rounded-[32px] p-6 border border-slate-100 flex flex-col items-center text-center group hover:bg-white hover:shadow-xl hover:shadow-slate-200/50 transition-all duration-500">
                  <div className="w-16 h-16 bg-purple-100 text-purple-600 rounded-2xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                    <BarChart3 className="w-8 h-8" />
                  </div>
                  <h4 className="text-lg font-black text-slate-900 mb-2">Thống kê Mượn/Trả</h4>
                  <p className="text-xs text-slate-500 font-medium mb-6 leading-relaxed">Chi tiết các lượt mượn sách, trạng thái quá hạn và lịch sử trả sách.</p>
                  <button 
                    onClick={generateLendingReport}
                    className="w-full py-4 bg-white border-2 border-purple-600 text-purple-600 rounded-2xl font-black text-xs hover:bg-purple-600 hover:text-white transition-all flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" /> Tải về CSV
                  </button>
                </div>

                {/* Popular Books Report */}
                <div className="bg-slate-50 rounded-[32px] p-6 border border-slate-100 flex flex-col items-center text-center group hover:bg-white hover:shadow-xl hover:shadow-slate-200/50 transition-all duration-500">
                  <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                    <TrendingUp className="w-8 h-8" />
                  </div>
                  <h4 className="text-lg font-black text-slate-900 mb-2">Sách Phổ Biến</h4>
                  <p className="text-xs text-slate-500 font-medium mb-6 leading-relaxed">Xếp hạng các đầu sách dựa trên lượt mượn và tỷ lệ sử dụng kho.</p>
                  <button 
                    onClick={generatePopularBooksReport}
                    className="w-full py-4 bg-white border-2 border-amber-600 text-amber-600 rounded-2xl font-black text-xs hover:bg-amber-600 hover:text-white transition-all flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" /> Tải về CSV
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-blue-600 rounded-[40px] p-10 text-white relative overflow-hidden">
               <div className="absolute top-0 right-0 p-10 opacity-10">
                 <PieChart className="w-64 h-64 rotate-12" />
               </div>
               <div className="relative z-10 max-w-2xl">
                 <h3 className="text-2xl font-black mb-4">Ghi chú về Dữ liệu Báo cáo</h3>
                 <div className="space-y-4">
                   <div className="flex gap-4">
                     <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
                       <FileText className="w-5 h-5" />
                     </div>
                     <p className="text-sm font-medium text-blue-100">Báo cáo CSV được định dạng chuẩn quốc tế, có thể mở trực tiếp bằng Excel (hỗ trợ tiếng Việt có dấu qua UTF-8 BOM).</p>
                   </div>
                   <div className="flex gap-4">
                     <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
                       <ShieldAlert className="w-5 h-5" />
                     </div>
                     <p className="text-sm font-medium text-blue-100">Dữ liệu được cập nhật thời gian thực từ Firestore. Báo cáo "Sách phổ biến" phân tích dựa trên toàn bộ lịch sử mượn từ trước đến nay.</p>
                   </div>
                 </div>
               </div>
            </div>
          </motion.section>
        ) : (
          <motion.section 
            key="logs"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden"
          >
             <div className="p-8 border-b border-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-slate-100 text-slate-600 rounded-2xl">
                  <Activity className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 tracking-tight">Nhật Ký Hoạt Động Hệ Thống</h3>
              </div>
            </div>
            
            <div className="max-h-[600px] overflow-y-auto font-sans p-2">
               {logsLoading ? (
                  <div className="py-20 text-center">
                    <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
                  </div>
               ) : (
                 <div className="space-y-1">
                   {logs.map((log) => (
                     <div key={log.id} className="flex gap-4 p-4 hover:bg-slate-50 rounded-2xl transition-colors group">
                        <div className={cn(
                          "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-sm",
                          log.type === 'admin' ? "bg-red-50 text-red-500" :
                          log.type === 'auth' ? "bg-blue-50 text-blue-500" :
                          log.type === 'book' ? "bg-green-50 text-green-500" : "bg-purple-50 text-purple-500"
                        )}>
                           <Zap className="w-5 h-5" />
                        </div>
                        <div className="flex-1">
                           <div className="flex items-center justify-between mb-1">
                              <p className="font-bold text-slate-900">{log.action}</p>
                              <div className="flex items-center gap-1.5 text-slate-400 font-medium text-[10px]">
                                 <ClockIcon className="w-3 h-3" />
                                 {new Date(log.timestamp).toLocaleString('vi-VN')}
                              </div>
                           </div>
                           <p className="text-xs text-slate-500 mb-2">{log.details}</p>
                           <div className="flex items-center gap-2">
                              <div className="px-2 py-0.5 bg-slate-100 text-slate-500 rounded text-[9px] font-bold">
                                 {log.userName}
                              </div>
                              <div className="px-2 py-0.5 bg-slate-100 text-slate-500 rounded text-[9px] font-bold uppercase tracking-wider">
                                 {log.type}
                              </div>
                           </div>
                        </div>
                     </div>
                   ))}
                   {logs.length === 0 && (
                     <div className="py-20 text-center text-slate-400 font-medium italic">
                        Chưa có hoạt động nào được ghi lại.
                     </div>
                   )}
                 </div>
               )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <section className="bg-slate-900 rounded-[40px] p-10 text-white relative overflow-hidden">
        <div className="absolute top-0 right-0 p-10 opacity-10">
          <Database className="w-64 h-64 rotate-12" />
        </div>
        <div className="relative z-10 max-w-xl">
          <h3 className="text-3xl font-black mb-4">An Toàn & Bảo Mật</h3>
          <p className="text-slate-400 font-medium mb-8 leading-relaxed">
            Hệ thống tự động sao lưu tất cả nhật ký hoạt động (Logs) và dữ liệu người dùng. Bạn có thể khôi phục hoặc xuất dữ liệu báo cáo bất cứ lúc nào dưới dạng tệp tin JSON hoặc bảng tính chuyên nghiệp.
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <button 
                onClick={async () => {
                    const { seedData } = await import('../../lib/seed');
                    await seedData();
                    alert('Đã nạp dữ liệu mẫu thành công!');
                }}
                className="px-8 py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all flex items-center justify-center gap-2"
            >
                <Database className="w-5 h-5" /> Nạp dữ liệu mẫu
            </button>
            <button 
                onClick={() => {
                    const json = JSON.stringify({ users, classes, logs }, null, 2);
                    const blob = new Blob([json], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `library_full_backup_${new Date().toISOString().split('T')[0]}.json`;
                    a.click();
                }}
                className="px-8 py-4 bg-white/10 text-white rounded-2xl font-bold hover:bg-white/20 transition-colors flex items-center justify-center gap-2"
            >
                <Download className="w-5 h-5" /> Xuất bản sao hệ thống
            </button>
          </div>
        </div>
      </section>

      {/* Announcements Modal */}
      <AnimatePresence>
        {isAnnModalOpen && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAnnModalOpen(false)}
              className="absolute inset-0 bg-blue-950/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-white rounded-[40px] shadow-2xl max-w-lg w-full overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-8 border-b border-slate-50 flex items-center justify-between">
                <h3 className="text-2xl font-black text-blue-950">{editingAnn ? 'Sửa Thông Báo' : 'Đăng Thông Báo Mới'}</h3>
                <button onClick={() => setIsAnnModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-xl transition-colors">
                  <X className="w-6 h-6 text-slate-400" />
                </button>
              </div>
              <form onSubmit={handleSaveAnnouncement} className="p-8 space-y-6">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Tiêu đề thông báo</label>
                  <input
                    required
                    type="text"
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold"
                    value={annForm.title}
                    onChange={e => setAnnForm({ ...annForm, title: e.target.value })}
                    placeholder="Mượn trả sách dịp Tết..."
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Nội dung</label>
                  <textarea
                    required
                    rows={4}
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold resize-none"
                    value={annForm.message}
                    onChange={e => setAnnForm({ ...annForm, message: e.target.value })}
                    placeholder="Nhập nội dung thông báo chi tiết..."
                  />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Loại</label>
                        <select 
                            className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold appearance-none"
                            value={annForm.type}
                            onChange={e => setAnnForm({ ...annForm, type: e.target.value as any })}
                        >
                            <option value="info">Thông tin (Info)</option>
                            <option value="warning">Cảnh báo (Warning)</option>
                            <option value="success">Thành công (Success)</option>
                            <option value="error">Khẩn cấp (Error)</option>
                        </select>
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Trạng thái</label>
                        <div className="flex items-center h-[60px]">
                            <button
                                type="button"
                                onClick={() => setAnnForm({ ...annForm, active: !annForm.active })}
                                className={cn(
                                    "w-full h-full rounded-2xl font-bold transition-all",
                                    annForm.active ? "bg-emerald-50 text-emerald-600 ring-2 ring-emerald-500" : "bg-slate-100 text-slate-400"
                                )}
                            >
                                {annForm.active ? 'Đang hiển thị' : 'Đang ẩn'}
                            </button>
                        </div>
                    </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-5 bg-blue-600 text-white rounded-[24px] font-black text-lg shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all"
                >
                  {editingAnn ? 'Cập nhật thông báo' : 'Đăng thông báo ngay'}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Badge Modal */}
      <AnimatePresence>
        {isBadgeModalOpen && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsBadgeModalOpen(false)}
              className="absolute inset-0 bg-blue-950/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-white rounded-[40px] shadow-2xl max-w-lg w-full overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-8 border-b border-slate-50 flex items-center justify-between">
                <h3 className="text-2xl font-black text-blue-950">{editingBadge ? 'Sửa Huy Hiệu' : 'Tạo Huy Hiệu Mới'}</h3>
                <button onClick={() => setIsBadgeModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-xl transition-colors">
                  <X className="w-6 h-6 text-slate-400" />
                </button>
              </div>
              <form onSubmit={handleSaveBadge} className="p-8 space-y-6 max-h-[70vh] overflow-y-auto">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Tên huy hiệu</label>
                  <input
                    required
                    type="text"
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold"
                    value={badgeForm.name}
                    onChange={e => setBadgeForm({ ...badgeForm, name: e.target.value })}
                    placeholder="Ví dụ: Vua Đọc Sách"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Mô tả</label>
                  <textarea
                    required
                    rows={2}
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold resize-none"
                    value={badgeForm.description}
                    onChange={e => setBadgeForm({ ...badgeForm, description: e.target.value })}
                    placeholder="Nhập mô tả về cách đạt được huy hiệu này..."
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Điểm yêu cầu</label>
                    <input
                      type="number"
                      className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold"
                      value={badgeForm.pointsRequired}
                      onChange={e => setBadgeForm({ ...badgeForm, pointsRequired: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Lượt mượn yêu cầu</label>
                    <input
                      type="number"
                      className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold"
                      value={badgeForm.borrowCountRequired}
                      onChange={e => setBadgeForm({ ...badgeForm, borrowCountRequired: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Tiêu chí khác</label>
                  <input
                    type="text"
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold"
                    value={badgeForm.otherCriteria}
                    onChange={e => setBadgeForm({ ...badgeForm, otherCriteria: e.target.value })}
                    placeholder="Ví dụ: Có 5 đánh giá 5 sao..."
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Màu sắc chủ đạo</label>
                  <div className="flex gap-3">
                    {['#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#64748b'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setBadgeForm({ ...badgeForm, color: c })}
                        className={cn(
                          "w-10 h-10 rounded-xl transition-all",
                          badgeForm.color === c ? "ring-4 ring-offset-2 ring-slate-200 scale-110" : ""
                        )}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <input
                      type="color"
                      className="w-10 h-10 rounded-xl border-none p-0 cursor-pointer overflow-hidden"
                      value={badgeForm.color}
                      onChange={e => setBadgeForm({ ...badgeForm, color: e.target.value })}
                    />
                   </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-5 bg-blue-600 text-white rounded-[24px] font-black text-lg shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all"
                >
                  {editingBadge ? 'Cập nhật huy hiệu' : 'Tạo huy hiệu ngay'}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Class Modal */}
      <AnimatePresence>
        {isClassModalOpen && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsClassModalOpen(false)}
              className="absolute inset-0 bg-blue-950/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-white rounded-[40px] shadow-2xl max-w-md w-full overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-8 border-b border-slate-50 flex items-center justify-between">
                <h3 className="text-2xl font-black text-blue-950">{editingClass ? 'Sửa Lớp Học' : 'Thêm Lớp Mới'}</h3>
                <button onClick={() => setIsClassModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-xl transition-colors">
                  <X className="w-6 h-6 text-slate-400" />
                </button>
              </div>
              <form onSubmit={handleSaveClass} className="p-8 space-y-6">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1 font-sans">Tên Lớp (Ví dụ: 5A1)</label>
                  <input
                    required
                    type="text"
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold"
                    value={classForm.name}
                    onChange={e => setClassForm({ ...classForm, name: e.target.value })}
                    placeholder="Tên lớp..."
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1 font-sans">Khối (Ví dụ: 5)</label>
                  <input
                    required
                    type="text"
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold"
                    value={classForm.grade}
                    onChange={e => setClassForm({ ...classForm, grade: e.target.value })}
                    placeholder="Khối..."
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-5 bg-blue-600 text-white rounded-[24px] font-black text-lg shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all font-sans"
                >
                  {editingClass ? 'Cập Nhật Lớp' : 'Thêm Lớp Mới'}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
