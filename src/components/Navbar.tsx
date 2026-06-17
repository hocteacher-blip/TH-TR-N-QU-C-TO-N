import React from 'react';
import { motion } from 'motion/react';
import { useAuth } from '../App';
import { Book, LayoutDashboard, Library, NotebookText, Settings, LogOut, User, Trophy, Plus, FileSpreadsheet, FileText, FileStack, Users, AlertTriangle, FolderSearch, Globe } from 'lucide-react';
import { cn } from '../lib/utils';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenReport: () => void;
}

export function Navbar({ activeTab, setActiveTab, onOpenReport }: NavbarProps) {
  const { profile, logout } = useAuth();

  const navItems = [
    { id: 'home', label: 'Tổng quan', icon: LayoutDashboard, roles: ['superadmin', 'admin', 'teacher', 'student'] },
    { id: 'competition', label: 'Thi đua đọc sách', icon: Trophy, roles: ['superadmin', 'admin', 'teacher', 'student'] },
    { id: 'books', label: 'Kho sách', icon: Library, roles: ['superadmin', 'admin', 'teacher', 'student'] },
    { id: 'manage-books', label: 'Quản lý sách', icon: Settings, roles: ['superadmin', 'admin', 'teacher'] },
    { id: 'documents', label: 'Quản lý tài liệu', icon: FolderSearch, roles: ['superadmin', 'admin', 'teacher'] },
    { id: 'partner-management', label: 'Quản lý đối tác', icon: Globe, roles: ['superadmin', 'admin', 'teacher'] },
    { id: 'inventory', label: 'Warehouse Management', icon: FileSpreadsheet, roles: ['superadmin', 'admin', 'teacher'] },
    { id: 'templates', label: 'Mẫu biểu nghiệp vụ', icon: FileStack, roles: ['superadmin', 'admin', 'teacher'] },
    { id: 'education', label: 'Công văn giáo dục', icon: FileText, roles: ['superadmin', 'admin', 'teacher', 'student'] },
    { id: 'user-management', label: 'Quản lý người dùng', icon: Users, roles: ['superadmin', 'admin', 'teacher'] },
    { id: 'my-borrowings', label: 'Lịch sử mượn', icon: NotebookText, roles: ['superadmin', 'admin', 'teacher', 'student'] },
    { id: 'manage-borrowings', label: 'Quản lý mượn', icon: NotebookText, roles: ['superadmin', 'admin', 'teacher'] },
    { id: 'proposals', label: 'Đề xuất sách', icon: Plus, roles: ['superadmin', 'admin', 'teacher', 'student'] },
    { id: 'admin', label: 'Quản trị', icon: Settings, roles: ['superadmin', 'admin', 'teacher'] },
  ];

  const filteredItems = navItems.filter(item => profile && item.roles.includes(profile.role));

  return (
    <nav className="fixed left-0 top-0 h-screen w-64 bg-white border-r border-slate-100 flex flex-col p-4 shadow-xl shadow-slate-200/50 z-50">
      <div className="relative px-2 py-8 mb-6 overflow-hidden rounded-[32px] bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-lg shadow-blue-200">
        <div className="relative z-10 flex items-center gap-3">
          <motion.div 
            whileHover={{ rotate: 360 }}
            transition={{ duration: 0.5 }}
            className="bg-white/20 backdrop-blur p-2 rounded-2xl border border-white/20"
          >
            <Book className="text-white w-6 h-6" />
          </motion.div>
          <div>
            <h1 className="font-black text-sm leading-tight tracking-tight">Thư viện số</h1>
            <p className="text-[9px] text-blue-100 font-bold uppercase tracking-widest opacity-80">Trần Quốc Toản</p>
          </div>
        </div>
        {/* Decorative circle */}
        <div className="absolute -top-4 -right-4 w-16 h-16 bg-white/10 rounded-full blur-xl" />
      </div>

      <div className="flex-1 flex flex-col gap-2 overflow-y-auto pr-1 scrollbar-hide">
        {filteredItems.map((item) => (
          <motion.button
            key={item.id}
            whileHover={{ x: 5 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => setActiveTab(item.id)}
            className={cn(
              "flex items-center gap-4 px-5 py-3.5 rounded-[20px] transition-all duration-300 group text-sm font-bold",
              activeTab === item.id 
                ? "bg-blue-600 text-white shadow-lg shadow-blue-200 ring-4 ring-blue-50" 
                : "text-slate-600 hover:bg-slate-50 hover:text-blue-600"
            )}
          >
            <item.icon className={cn(
              "w-5 h-5 transition-transform group-hover:scale-110",
              activeTab === item.id ? "text-white" : "text-slate-400 group-hover:text-blue-500"
            )} />
            {item.label}
          </motion.button>
        ))}
      </div>

      <div className="mt-auto pt-6 border-t border-slate-100 flex flex-col gap-3">
        <button 
          onClick={onOpenReport}
          className="flex items-center gap-3 px-5 py-3.5 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-[24px] transition-all text-sm font-black uppercase tracking-widest border border-rose-100 shadow-sm shadow-rose-100/50"
        >
          <AlertTriangle className="w-5 h-5 shadow-sm" />
          Báo lỗi
        </button>

        <div className="flex items-center gap-3 px-4 py-3 bg-slate-50 rounded-[24px] border border-slate-100">
          <div className="relative">
            <img 
              src={profile?.photoURL || `https://ui-avatars.com/api/?name=${profile?.displayName}`} 
              alt={profile?.displayName} 
              className="w-10 h-10 rounded-2xl object-cover ring-2 ring-white shadow-sm"
            />
            <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-emerald-500 border-2 border-white rounded-full" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-slate-900 truncate">{profile?.displayName}</p>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
              {profile?.role === 'superadmin' ? 'T.Quản Trị' : profile?.role === 'admin' ? 'Quản trị' : profile?.role === 'teacher' ? 'Giáo viên' : 'Học sinh'}
            </p>
          </div>
        </div>
        <button 
          onClick={logout}
          className="flex items-center gap-3 px-5 py-3.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-[20px] transition-all text-sm font-bold"
        >
          <LogOut className="w-5 h-5" />
          Đăng xuất
        </button>
      </div>
    </nav>
  );
}
