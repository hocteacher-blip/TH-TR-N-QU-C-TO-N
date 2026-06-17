import React, { useMemo, useState } from 'react';
import { useAuth } from '../../App';
import { useBorrowings, useBooks } from '../../hooks/useData';
import { Trophy, TrendingUp, Download, FileText, Users, School, Medal, Award, Loader2, Star, BarChart3, Filter, Calendar, ChevronDown, NotebookText, Crown } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../../lib/utils';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { collection, onSnapshot, query, where, updateDoc, doc, addDoc, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { UserProfile, ActivityLog, ReadingLog } from '../../types';
import { 
  startOfMonth, 
  endOfMonth, 
  subMonths, 
  isWithinInterval, 
  parseISO,
  format
} from 'date-fns';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell,
  LineChart,
  Line,
  AreaChart,
  Area,
  Legend
} from 'recharts';

export function ReadingCompetitionSection() {
  const { user: currentUser } = useAuth();
  const { borrowings, loading: borrowingsLoading } = useBorrowings();
  const { books, loading: booksLoading } = useBooks();
  const [users, setUsers] = React.useState<UserProfile[]>([]);
  const [logs, setLogs] = React.useState<ActivityLog[]>([]);
  const [usersLoading, setUsersLoading] = React.useState(true);
  const [logsLoading, setLogsLoading] = React.useState(true);
  const [readingLogs, setReadingLogs] = useState<ReadingLog[]>([]);
  const [readingLogsLoading, setReadingLogsLoading] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState<'leaderboard' | 'my-progress' | 'log-reading'>('leaderboard');
  
  const [timeRange, setTimeRange] = useState<'all' | 'this_month' | 'last_month' | 'selected_month' | 'custom'>('this_month');
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [viewMode, setViewMode] = useState<'rankings' | 'trends' | 'badges'>('rankings');
  const [badges, setBadges] = useState<any[]>([]);
  const [awardingBadge, setAwardingBadge] = useState<string | null>(null);

  const [progressFilter, setProgressFilter] = useState<'all' | 'high' | 'medium' | 'low' | 'none'>('all');
  const [minBooks, setMinBooks] = useState<number | ''>('');
  const [rankingSearch, setRankingSearch] = useState('');
  const [studentsLimit, setStudentsLimit] = useState(10);
  const [selectedClassDetail, setSelectedClassDetail] = useState<string | null>(null);
  const [expandedStudentDetail, setExpandedStudentDetail] = useState<string | null>(null);

  const isAdmin = useMemo(() => 
    currentUser?.role === 'admin' || currentUser?.role === 'superadmin',
    [currentUser]
  );

  const isPrivileged = useMemo(() => 
    isAdmin || currentUser?.role === 'teacher',
    [isAdmin, currentUser]
  );

  React.useEffect(() => {
    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      setUsers(snap.docs.map(doc => ({ ...doc.data() as UserProfile, uid: doc.id })));
      setUsersLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'users');
    });

    // Fetch logs for digital reading activities
    // We only fetch for the current year to keep it efficient
    const startOfYearStr = new Date(new Date().getFullYear(), 0, 1).toISOString();
    const unsubLogs = onSnapshot(query(collection(db, 'logs'), where('timestamp', '>=', startOfYearStr)), (snap) => {
      const data = snap.docs.map(doc => ({ ...doc.data() as ActivityLog, id: doc.id }));
      setLogs(data.filter(l => l.action === 'Mượn E-Book' || l.action === 'Xem E-Book'));
      setLogsLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'logs');
    });

    const unsubBadges = onSnapshot(collection(db, 'badges'), (snap) => {
      setBadges(snap.docs.map(doc => ({ ...doc.data(), id: doc.id })));
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'badges');
    });

    const unsubReadingLogs = onSnapshot(collection(db, 'readingLogs'), (snap) => {
      setReadingLogs(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as ReadingLog)));
      setReadingLogsLoading(false);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'readingLogs');
    });

    return () => {
      unsubUsers();
      unsubLogs();
      unsubBadges();
      unsubReadingLogs();
    };
  }, []);

  const rankings = useMemo(() => {
    if (!borrowings || !users) return { students: [], classes: [] };

    let filteredBorrowings = borrowings;
    let filteredLogs = logs;

    const now = new Date();
    let start: Date;
    let end: Date;

    if (timeRange === 'this_month') {
      start = startOfMonth(now);
      end = endOfMonth(now);
    } else if (timeRange === 'last_month') {
      const lastMonth = subMonths(now, 1);
      start = startOfMonth(lastMonth);
      end = endOfMonth(lastMonth);
    } else if (timeRange === 'selected_month') {
      start = new Date(selectedYear, selectedMonth - 1, 1);
      end = endOfMonth(start);
    } else if (timeRange === 'custom') {
      start = customStart ? parseISO(customStart) : new Date(0);
      end = customEnd ? endOfMonth(parseISO(customEnd)) : new Date();
    } else {
      // all
      start = new Date(0);
      end = new Date();
    }

    filteredBorrowings = borrowings.filter(b => {
      try {
        const date = parseISO(b.borrowDate);
        return isWithinInterval(date, { start, end });
      } catch (e) {
        return false;
      }
    });

    filteredLogs = logs.filter(l => {
      try {
        const date = parseISO(l.timestamp);
        return isWithinInterval(date, { start, end });
      } catch (e) {
        return false;
      }
    });

    // Student rankings
    const studentStats: Record<string, { 
      name: string; 
      count: number; 
      points: number; 
      classId?: string; 
      email: string; 
      badges?: string[]; 
      borderId?: string;
      lifetimeBorrowings: number;
      averageRating: number;
      isVIP: boolean;
    }> = {};
    
    // Initialize with all students
    users.filter(u => u.role === 'student').forEach(u => {
      // Calculate user's average rating across all books
      const userRatings: number[] = [];
      books.forEach(book => {
        const rating = book.ratings?.find(r => r.userId === u.uid);
        if (rating) userRatings.push(rating.rating);
      });
      const avgRating = userRatings.length > 0 
        ? userRatings.reduce((a, b) => a + b, 0) / userRatings.length 
        : 0;

      // Calculate lifetime borrowings
      const lifetimeBorrowings = borrowings.filter(b => 
        b.userId === u.uid && 
        (b.status === 'borrowed' || b.status === 'returned' || b.status === 'overdue')
      ).length;

      const isVIP = lifetimeBorrowings > 100 || avgRating >= 4.5;

      studentStats[u.uid] = {
        name: u.displayName || 'Học sinh',
        count: 0,
        points: 0,
        classId: u.classId || 'Chưa phân lớp',
        email: u.email || '',
        badges: u.badges || [],
        lifetimeBorrowings,
        averageRating: avgRating,
        isVIP
      };
    });

    // Process physical borrowings
    filteredBorrowings.forEach(b => {
      if (studentStats[b.userId]) {
        if (b.status === 'borrowed' || b.status === 'returned' || b.status === 'overdue') {
          studentStats[b.userId].count += 1;
          studentStats[b.userId].points += 10;
        }
      } else {
        const user = users.find(u => u.uid === b.userId);
        
        // Calculate user's average rating
        const userRatings: number[] = [];
        books.forEach(book => {
          const rating = book.ratings?.find(r => r.userId === b.userId);
          if (rating) userRatings.push(rating.rating);
        });
        const avgRating = userRatings.length > 0 ? userRatings.reduce((a, b) => a + b, 0) / userRatings.length : 0;
        const lifetimeBorrowings = borrowings.filter(bo => bo.userId === b.userId && (bo.status === 'borrowed' || bo.status === 'returned' || bo.status === 'overdue')).length;
        const isVIP = lifetimeBorrowings > 100 || avgRating >= 4.5;

        studentStats[b.userId] = { 
          name: b.userName || user?.displayName || 'N/A', 
          count: (b.status === 'borrowed' || b.status === 'returned' || b.status === 'overdue') ? 1 : 0, 
          points: (b.status === 'borrowed' || b.status === 'returned' || b.status === 'overdue') ? 10 : 0,
          classId: user?.classId || 'Chưa phân lớp', 
          email: user?.email || '',
          badges: user?.badges || [],
          lifetimeBorrowings,
          averageRating: avgRating,
          isVIP
        };
      }
    });

    // Process digital logs
    filteredLogs.forEach(l => {
      if (studentStats[l.userId]) {
        studentStats[l.userId].count += 1;
        studentStats[l.userId].points += 5;
      } else {
        const user = users.find(u => u.uid === l.userId);
        
        // Calculate user's average rating
        const userRatings: number[] = [];
        books.forEach(book => {
          const rating = book.ratings?.find(r => r.userId === l.userId);
          if (rating) userRatings.push(rating.rating);
        });
        const avgRating = userRatings.length > 0 ? userRatings.reduce((a, b) => a + b, 0) / userRatings.length : 0;
        const lifetimeBorrowings = borrowings.filter(bo => bo.userId === l.userId && (bo.status === 'borrowed' || bo.status === 'returned' || bo.status === 'overdue')).length;
        const isVIP = lifetimeBorrowings > 100 || avgRating >= 4.5;

        studentStats[l.userId] = {
          name: l.userName || user?.displayName || 'N/A',
          count: 1,
          points: 5,
          classId: user?.classId || 'Chưa phân lớp',
          borderId: user?.uid || '',
          email: user?.email || '',
          badges: user?.badges || [],
          lifetimeBorrowings,
          averageRating: avgRating,
          isVIP
        };
      }
    });

    // Process manual reading logs
    const filteredReadingLogs = readingLogs.filter(rl => {
      try {
        const date = parseISO(rl.timestamp);
        return isWithinInterval(date, { start, end });
      } catch (e) {
        return false;
      }
    });

    filteredReadingLogs.forEach(rl => {
      if (studentStats[rl.userId]) {
        studentStats[rl.userId].count += 1;
        // 5 points for a log + 1 point for every 50 pages (max 10 total for pages)
        const pagePoints = Math.min(10, Math.floor(rl.pagesRead / 50));
        studentStats[rl.userId].points += 5 + pagePoints;
      } else {
        const user = users.find(u => u.uid === rl.userId);
        const pagePoints = Math.min(10, Math.floor(rl.pagesRead / 50));
        
        // Calculate user's average rating
        const userRatings: number[] = [];
        books.forEach(book => {
          const rating = book.ratings?.find(r => r.userId === rl.userId);
          if (rating) userRatings.push(rating.rating);
        });
        const avgRating = userRatings.length > 0 ? userRatings.reduce((a, b) => a + b, 0) / userRatings.length : 0;
        const lifetimeBorrowings = borrowings.filter(bo => bo.userId === rl.userId && (bo.status === 'borrowed' || bo.status === 'returned' || bo.status === 'overdue')).length;
        const isVIP = lifetimeBorrowings > 100 || avgRating >= 4.5;

        studentStats[rl.userId] = {
          name: rl.userName || user?.displayName || 'N/A',
          count: 1,
          points: 5 + pagePoints,
          classId: user?.classId || 'Chưa phân lớp',
          email: user?.email || '',
          badges: user?.badges || [],
          lifetimeBorrowings,
          averageRating: avgRating,
          isVIP
        };
      }
    });

    const studentRankings = Object.entries(studentStats)
      .map(([id, stats]) => ({ id, ...stats }))
      .sort((a, b) => b.points - a.points);

    // Class rankings
    const classStats: Record<string, { name: string; count: number; points: number; studentCount: number }> = {};
    
    users.forEach(u => {
      const clsId = u.classId || 'Chưa phân lớp';
      if (!classStats[clsId]) {
        classStats[clsId] = { name: clsId, count: 0, points: 0, studentCount: 0 };
      }
      classStats[clsId].studentCount += 1;
      
      const userBooks = studentStats[u.uid]?.count || 0;
      const userPoints = studentStats[u.uid]?.points || 0;
      classStats[clsId].count += userBooks;
      classStats[clsId].points += userPoints;
    });

    const classRankings = Object.entries(classStats)
      .map(([id, stats]) => ({ id, ...stats }))
      .sort((a, b) => b.points - a.points);

    return { students: studentRankings, classes: classRankings };
  }, [borrowings, users, logs, timeRange, selectedMonth, selectedYear, customStart, customEnd]);

  const filteredStudentRankings = useMemo(() => {
    return rankings.students.filter(student => {
      // Progress filter
      const count = student.count;
      let matchesProgress = true;
      if (progressFilter === 'high') matchesProgress = count > 10;
      else if (progressFilter === 'medium') matchesProgress = count >= 5 && count <= 10;
      else if (progressFilter === 'low') matchesProgress = count >= 1 && count <= 4;
      else if (progressFilter === 'none') matchesProgress = count === 0;

      // Min books filter
      const matchesMinBooks = minBooks === '' || count >= Number(minBooks);

      // Search filter
      const matchesSearch = !rankingSearch || 
        student.name.toLowerCase().includes(rankingSearch.toLowerCase()) ||
        (student.classId && student.classId.toLowerCase().includes(rankingSearch.toLowerCase()));

      return matchesProgress && matchesMinBooks && matchesSearch;
    });
  }, [rankings.students, progressFilter, minBooks, rankingSearch]);

  const trends = useMemo(() => {
    if (!borrowings || !logs) return [];

    const now = new Date();
    const monthsData: Record<string, { month: string; monthNum: number; borrowCount: number; readCount: number; total: number }> = {};

    // Get last 6 months including this one
    for (let i = 5; i >= 0; i--) {
      const d = subMonths(now, i);
      const key = format(d, 'MM/yyyy');
      monthsData[key] = {
        month: key,
        monthNum: d.getMonth(),
        borrowCount: 0,
        readCount: 0,
        total: 0
      };
    }

    borrowings.forEach(b => {
      if (b.status === 'borrowed' || b.status === 'returned' || b.status === 'overdue') {
        const date = parseISO(b.borrowDate);
        const key = format(date, 'MM/yyyy');
        if (monthsData[key]) {
          monthsData[key].borrowCount += 1;
          monthsData[key].total += 1;
        }
      }
    });

    logs.forEach(l => {
      const date = parseISO(l.timestamp);
      const key = format(date, 'MM/yyyy');
      if (monthsData[key]) {
        monthsData[key].readCount += 1;
        monthsData[key].total += 1;
      }
    });

    return Object.values(monthsData).sort((a, b) => {
      const [mA, yA] = a.month.split('/').map(Number);
      const [mB, yB] = b.month.split('/').map(Number);
      return yA !== yB ? yA - yB : mA - mB;
    });
  }, [borrowings, logs]);

  const topStudentsChartData = useMemo(() => rankings.students.slice(0, 5), [rankings.students]);
  const topClassesChartData = useMemo(() => rankings.classes.slice(0, 5), [rankings.classes]);

  const CustomTooltip = ({ active, payload, label, type }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="bg-white p-4 rounded-2xl shadow-xl border border-slate-100 min-w-[160px]">
          <p className="font-bold text-slate-900 mb-3 text-sm">{label}</p>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-4">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Tổng điểm</span>
              <span className={cn("text-xs font-black", type === 'class' ? "text-purple-600" : "text-blue-600")}>{data.points}</span>
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-slate-50 pt-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Số sách</span>
              <span className="text-xs font-bold text-slate-600">{data.count}</span>
            </div>
            {type === 'class' && (
              <>
                <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-50">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Sỹ số</span>
                  <span className="text-xs font-black text-slate-700">{data.studentCount} HS</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Trung bình</span>
                  <span className="text-xs font-black text-purple-500">{(data.count / (data.studentCount || 1)).toFixed(1)}/HS</span>
                </div>
              </>
            )}
            {type === 'student' && (
              <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-50">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Lớp</span>
                <span className="text-xs font-black text-slate-700">{data.classId}</span>
              </div>
            )}
          </div>
        </div>
      );
    }
    return null;
  };

  const exportToExcel = () => {
    const wb = XLSX.utils.book_new();
    
    const studentData = rankings.students.map((s, i) => ({
      'Xếp hạng': i + 1,
      'Học sinh': s.name,
      'Lớp': s.classId,
      'Số sách mượn': s.count,
      'Email': s.email
    }));
    
    const classData = rankings.classes.map((c, i) => ({
      'Xếp hạng': i + 1,
      'Tên Lớp': c.name,
      'Số học sinh': c.studentCount,
      'Tổng lượt mượn': c.count,
      'Trung bình/HS': (c.count / (c.studentCount || 1)).toFixed(2)
    }));

    const wsStudents = XLSX.utils.json_to_sheet(studentData);
    const wsClasses = XLSX.utils.json_to_sheet(classData);

    XLSX.utils.book_append_sheet(wb, wsStudents, "Xếp hạng học sinh");
    XLSX.utils.book_append_sheet(wb, wsClasses, "Xếp hạng lớp");

    XLSX.writeFile(wb, `Bao_cao_thi_dua_doc_sach_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const exportToPDF = () => {
    const doc = new jsPDF();
    const dateStr = new Date().toLocaleDateString('vi-VN');
    const primaryColor = [37, 99, 235]; // Blue 600
    const secondaryColor = [147, 51, 234]; // Purple 600
    
    // Header
    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 210, 40, 'F');
    
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.setFont('helvetica', 'bold');
    doc.text("BAO CAO THI DUA DOC SACH", 14, 25);
    
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`Ngay xuat ban: ${dateStr} | Thu vien Thong minh`, 14, 33);

    // Summary Section
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text("1. Tong quan Top 5", 14, 55);

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    let yPos = 65;
    
    // Student Summary
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text("Top 5 Hoc sinh tieu bieu:", 14, yPos);
    topStudentsChartData.forEach((s, i) => {
      doc.setTextColor(100, 116, 139);
      doc.text(`${i + 1}. ${s.name} (${s.classId}): ${s.count} cuon`, 20, yPos + 7 + (i * 6));
    });

    // Class Summary
    doc.setTextColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
    doc.text("Top 5 Lop dan dau:", 110, yPos);
    topClassesChartData.forEach((c, i) => {
      doc.setTextColor(100, 116, 139);
      doc.text(`${i + 1}. Lop ${c.name}: ${c.count} luot`, 116, yPos + 7 + (i * 6));
    });

    // Detailed Data Section
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text("2. Bang vang chi tiet", 14, 115);

    doc.setFontSize(11);
    doc.text("Danh sach hoc sinh cham doc", 14, 125);
    (doc as any).autoTable({
      startY: 130,
      head: [['Hang', 'Hoc sinh', 'Lop', 'So sach']],
      body: rankings.students.slice(0, 50).map((s, i) => [i + 1, s.name, s.classId, s.count]),
      theme: 'grid',
      headStyles: { fillColor: primaryColor, textColor: 255 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      styles: { cellPadding: 3, fontSize: 9 }
    });

    const finalY = (doc as any).lastAutoTable.finalY || 130;
    const nextY = finalY > 230 ? 20 : finalY + 15;
    if (finalY > 230) doc.addPage();
    
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(11);
    doc.text("Xep hang thi dua tap the lop", 14, nextY);
    (doc as any).autoTable({
      startY: nextY + 5,
      head: [['Hang', 'Ten Lop', 'Si so', 'Tong muon', 'Trung binh/HS']],
      body: rankings.classes.map((c, i) => [
        i + 1, 
        c.name, 
        c.studentCount, 
        c.count,
        (c.count / (c.studentCount || 1)).toFixed(2)
      ]),
      theme: 'grid',
      headStyles: { fillColor: secondaryColor, textColor: 255 },
      alternateRowStyles: { fillColor: [250, 245, 255] },
      styles: { cellPadding: 3, fontSize: 9 }
    });

    doc.save(`Bao_cao_thi_dua_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  const toggleBadge = async (userId: string, badgeName: string) => {
    const user = users.find(u => u.uid === userId);
    if (!user) return;

    const currentBadges = user.badges || [];
    let newBadges;
    if (currentBadges.includes(badgeName)) {
      newBadges = currentBadges.filter(b => b !== badgeName);
    } else {
      newBadges = [...currentBadges, badgeName];
    }

    try {
      await updateDoc(doc(db, 'users', userId), { badges: newBadges });
      // Add log
      await addDoc(collection(db, 'logs'), {
        userId: currentUser?.uid,
        userName: currentUser?.displayName,
        action: currentBadges.includes(badgeName) ? 'Thu hồi huy hiệu' : 'Tặng huy hiệu',
        details: `${currentBadges.includes(badgeName) ? 'Thu hồi' : 'Tặng'} huy hiệu "${badgeName}" cho ${user.displayName}`,
        type: 'admin',
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'users');
    }
  };

  const handleAddBadge = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const badge = {
      name: formData.get('name') as string,
      description: formData.get('description') as string,
      iconName: formData.get('iconName') as string,
      pointsRequired: Number(formData.get('pointsRequired')),
      createdAt: new Date().toISOString()
    };

    try {
      await addDoc(collection(db, 'badges'), badge);
      (e.target as HTMLFormElement).reset();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'badges');
    }
  };

  const deleteBadge = async (id: string) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa huy hiệu này?')) return;
    try {
      await deleteDoc(doc(db, 'badges', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'badges');
    }
  };

  // Automatic badge awarding logic
  React.useEffect(() => {
    if (!currentUser || !rankings.students.length || !badges.length) return;

    const student = rankings.students.find(s => s.id === currentUser.uid);
    if (!student) return;

    const currentBadges = student.badges || [];
    let badgesToAward: string[] = [];

    badges.forEach(badge => {
      if (currentBadges.includes(badge.name)) return;

      let qualifies = false;
      if (badge.pointsRequired && student.points >= badge.pointsRequired) qualifies = true;
      if (badge.borrowCountRequired && student.lifetimeBorrowings >= badge.borrowCountRequired) qualifies = true;
      
      // VIP Reader is special
      if (badge.name === 'VIP Reader' && student.isVIP) qualifies = true;

      if (qualifies) {
        badgesToAward.push(badge.name);
      }
    });

    if (badgesToAward.length > 0) {
      const awardBadges = async () => {
        const newBadges = [...currentBadges, ...badgesToAward];
        try {
          await updateDoc(doc(db, 'users', currentUser.uid), { badges: newBadges });
          toast(`Chúc mừng! Bạn đã nhận được huy hiệu mới: ${badgesToAward.join(', ')}`, 'success');
        } catch (err) {
          console.error('Error awarding badges:', err);
        }
      };
      awardBadges();
    }
  }, [rankings.students, badges, currentUser]);

  const toast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    // Basic toast implementation if not available globally
    console.log(`[${type}] ${message}`);
    // You might want to use a real toast library here
  };

  if (borrowingsLoading || usersLoading || logsLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
        <p className="mt-4 text-slate-500 font-medium">Đang tính toán kết quả thi đua...</p>
      </div>
    );
  }

  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const years = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);

  return (
    <div className="space-y-8 pb-20 text-slate-900 font-sans">
      <AnimatePresence mode="wait">
        {selectedClassDetail ? (
          <motion.div
            key="class-detail"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="space-y-6"
          >
            <div className="flex items-center justify-between">
              <button 
                onClick={() => setSelectedClassDetail(null)}
                className="flex items-center gap-2 text-slate-500 hover:text-blue-600 font-bold transition-colors"
              >
                <ChevronDown className="w-5 h-5 rotate-90" />
                Quay lại bảng xếp hạng
              </button>
              <h3 className="text-2xl font-black text-slate-900">Chi tiết mượn sách: Lớp {selectedClassDetail}</h3>
            </div>

            <div className="grid grid-cols-1 gap-4">
              {users.filter(u => u.classId === selectedClassDetail).map(student => {
                const studentPhysicalBorrowings = borrowings.filter(b => b.userId === student.uid && (b.status === 'borrowed' || b.status === 'returned' || b.status === 'overdue'));
                const studentDigitalLogs = logs.filter(l => l.userId === student.uid);
                const totalCount = studentPhysicalBorrowings.length + studentDigitalLogs.length;

                return (
                  <div key={student.uid} className="bg-white rounded-[32px] border border-slate-100 shadow-sm overflow-hidden">
                    <button 
                      onClick={() => setExpandedStudentDetail(expandedStudentDetail === student.uid ? null : student.uid)}
                      className="w-full flex items-center justify-between p-6 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-black text-lg">
                          {student.displayName?.[0] || 'U'}
                        </div>
                        <div className="text-left">
                          <p className="font-bold text-slate-900 text-lg">{student.displayName}</p>
                          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">{student.studentId || 'Chưa có MSSV'}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-6">
                        <div className="text-right">
                          <p className="text-2xl font-black text-blue-600">{totalCount}</p>
                          <p className="text-[10px] text-slate-400 uppercase font-black">Tổng lượt</p>
                        </div>
                        <ChevronDown className={cn("w-5 h-5 text-slate-300 transition-transform", expandedStudentDetail === student.uid && "rotate-180")} />
                      </div>
                    </button>

                    <AnimatePresence>
                      {expandedStudentDetail === student.uid && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden bg-slate-50/50 border-t border-slate-50"
                        >
                          <div className="p-6 space-y-6">
                            {studentPhysicalBorrowings.length > 0 && (
                              <div>
                                <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 px-2">Sách giấy đã mượn</h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  {studentPhysicalBorrowings.map((b, idx) => (
                                    <div key={idx} className="bg-white p-3 rounded-2xl border border-slate-100 flex items-center gap-3">
                                      <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center">
                                        <FileText className="w-4 h-4 text-blue-500" />
                                      </div>
                                      <div className="flex-1 min-w-0">
                                        <p className="text-sm font-bold text-slate-700 truncate">{b.bookTitle}</p>
                                        <p className="text-[10px] text-slate-400 font-medium">Mượn ngày: {format(parseISO(b.borrowDate), 'dd/MM/yyyy')}</p>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {studentDigitalLogs.length > 0 && (
                              <div>
                                <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 px-2">Hoạt động sách điện tử</h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  {studentDigitalLogs.map((l, idx) => (
                                    <div key={idx} className="bg-white p-3 rounded-2xl border border-slate-100 flex items-center gap-3">
                                      <div className="w-8 h-8 rounded-lg bg-purple-50 flex items-center justify-center">
                                        <div className="w-4 h-4 text-purple-500 font-black text-[10px] flex items-center justify-center italic">E</div>
                                      </div>
                                      <div className="flex-1 min-w-0">
                                        <p className="text-sm font-bold text-slate-700 truncate">{l.details}</p>
                                        <p className="text-[10px] text-slate-400 font-medium">{l.action} - {format(parseISO(l.timestamp), 'dd/MM/yyyy')}</p>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {totalCount === 0 && (
                              <div className="py-8 text-center text-slate-400 font-medium italic">
                                Học sinh này chưa có lượt mượn sách nào trong hệ thống.
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="rankings-trends"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="space-y-8"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black text-blue-950 tracking-tight flex items-center gap-3">
            Thi Đua Đọc Sách <Medal className="w-8 h-8 text-yellow-500" />
          </h2>
          <p className="text-slate-500 font-medium">Bảng vinh danh những cá nhân và tập thể chăm chỉ nhất.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          {/* View Mode Toggle */}
          <div className="flex items-center gap-2 p-1.5 bg-slate-100 rounded-2xl border border-slate-200 mr-2">
            <button
              onClick={() => setViewMode('rankings')}
              className={cn(
                "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2",
                viewMode === 'rankings' 
                  ? "bg-white text-blue-600 shadow-sm ring-1 ring-slate-200" 
                  : "text-slate-500 hover:text-slate-700"
              )}
            >
              <Trophy className="w-3.5 h-3.5" /> Bảng xếp hạng
            </button>
            <button
              onClick={() => setViewMode('trends')}
              className={cn(
                "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2",
                viewMode === 'trends' 
                  ? "bg-white text-blue-600 shadow-sm ring-1 ring-slate-200" 
                  : "text-slate-500 hover:text-slate-700"
              )}
            >
              <BarChart3 className="w-3.5 h-3.5" /> Xu hướng
            </button>
            <button
              onClick={() => setViewMode('badges')}
              className={cn(
                "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2",
                viewMode === 'badges' 
                  ? "bg-white text-blue-600 shadow-sm ring-1 ring-slate-200" 
                  : "text-slate-500 hover:text-slate-700"
              )}
            >
              <Star className="w-3.5 h-3.5" /> Huy hiệu
            </button>
          </div>

          {/* Time Range Filter */}
          <div className="flex items-center gap-2 p-1.5 bg-slate-100 rounded-2xl border border-slate-200">
            {[
              { id: 'this_month', label: 'Tháng này' },
              { id: 'last_month', label: 'Tháng trước' },
              { id: 'selected_month', label: 'Theo tháng' },
              { id: 'custom', label: 'Tùy chọn' },
              { id: 'all', label: 'Tất cả' }
            ].map((range) => (
              <button
                key={range.id}
                onClick={() => setTimeRange(range.id as any)}
                className={cn(
                  "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                  timeRange === range.id 
                    ? "bg-white text-blue-600 shadow-sm ring-1 ring-slate-200" 
                    : "text-slate-500 hover:text-slate-700 hover:bg-white/50"
                )}
              >
                {range.label}
              </button>
            ))}
          </div>

          <div className="flex gap-3">
            <button 
              onClick={exportToExcel}
              className="px-6 py-3 bg-white border border-slate-200 text-slate-700 rounded-2xl font-bold flex items-center gap-2 hover:bg-slate-50 transition-all shadow-sm"
            >
              <Download className="w-4 h-4" /> Xuất Excel
            </button>
            <button 
              onClick={exportToPDF}
              className="px-6 py-3 bg-blue-600 text-white rounded-2xl font-bold flex items-center gap-2 shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all"
            >
              <FileText className="w-4 h-4" /> Xuất PDF
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {timeRange === 'selected_month' && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-slate-50 p-6 rounded-[32px] border border-slate-200 flex flex-wrap items-center gap-6">
              <div className="flex flex-col gap-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">Chọn tháng</label>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="px-6 py-3 bg-white border border-slate-200 rounded-2xl text-sm font-bold text-slate-700 focus:ring-4 focus:ring-blue-100 focus:border-blue-500 transition-all outline-none appearance-none cursor-pointer"
                >
                  {months.map(m => <option key={m} value={m}>Tháng {m}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">Chọn năm</label>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="px-6 py-3 bg-white border border-slate-200 rounded-2xl text-sm font-bold text-slate-700 focus:ring-4 focus:ring-blue-100 focus:border-blue-500 transition-all outline-none appearance-none cursor-pointer"
                >
                  {years.map(y => <option key={y} value={y}>Năm {y}</option>)}
                </select>
              </div>
            </div>
          </motion.div>
        )}

        {timeRange === 'custom' && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-slate-50 p-6 rounded-[32px] border border-slate-200 flex flex-wrap items-center gap-6">
              <div className="flex flex-col gap-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">Từ ngày</label>
                <div className="relative group">
                  <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-hover:text-blue-500 transition-colors" />
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="pl-12 pr-6 py-3 bg-white border border-slate-200 rounded-2xl text-sm font-bold text-slate-700 focus:ring-4 focus:ring-blue-100 focus:border-blue-500 transition-all outline-none"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">Đến ngày</label>
                <div className="relative group">
                  <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-hover:text-blue-500 transition-colors" />
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="pl-12 pr-6 py-3 bg-white border border-slate-200 rounded-2xl text-sm font-bold text-slate-700 focus:ring-4 focus:ring-blue-100 focus:border-blue-500 transition-all outline-none"
                  />
                </div>
              </div>
              <div className="flex items-end h-full pt-6">
                <button 
                  onClick={() => { setCustomStart(''); setCustomEnd(''); }}
                  className="px-6 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-red-500 transition-colors"
                >
                  Xóa bộ lọc
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {viewMode === 'badges' ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="space-y-8"
        >
          {isPrivileged && (
            <section className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm overflow-hidden relative">
              <div className="absolute top-0 right-0 w-32 h-32 bg-blue-50 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
              <div className="relative z-10">
                <div className="flex items-center gap-3 mb-8">
                  <div className="p-3 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-200">
                    <Star className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-slate-900 tracking-tight">Thêm Huy Hiệu Mới</h3>
                    <p className="text-sm text-slate-500 font-medium">Xác định các tiêu chí vinh danh để khuyến khích học sinh đọc sách.</p>
                  </div>
                </div>

                <form onSubmit={handleAddBadge} className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-3">Tên huy hiệu</label>
                    <input required name="name" placeholder="Vua Đọc Sách..." className="w-full px-5 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-3">Mô tả ngắn</label>
                    <input required name="description" placeholder="Dành cho HS đọc > 50 cuốn..." className="w-full px-5 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-3">Biểu tượng</label>
                    <select name="iconName" className="w-full px-5 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer">
                      <option value="Star">Ngôi sao</option>
                      <option value="Trophy">Cúp vàng</option>
                      <option value="Medal">Huy chương</option>
                      <option value="Award">Giải thưởng</option>
                      <option value="Crown">Vương miện</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-3">Điểm yêu cầu</label>
                    <input type="number" defaultValue="0" name="pointsRequired" className="w-full px-5 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none" />
                  </div>
                  <div className="flex items-end">
                    <button type="submit" className="w-full bg-blue-600 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-blue-700 transition-all shadow-xl shadow-blue-100 py-4 h-fit">
                      Thêm huy hiệu
                    </button>
                  </div>
                </form>
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {badges.map((badge) => {
              const myBadges = users.find(u => u.uid === currentUser?.uid)?.badges || [];
              const isEarned = myBadges.includes(badge.name);
              
              return (
                <div key={badge.id} className={cn(
                  "p-8 rounded-[40px] border transition-all duration-500 group relative overflow-hidden flex flex-col items-center text-center",
                  isEarned 
                    ? "bg-white border-white shadow-2xl shadow-blue-100/50" 
                    : "bg-slate-50/50 border-slate-100 opacity-70 hover:opacity-100"
                )}>
                  {isEarned && (
                    <div className="absolute top-0 right-0 px-4 py-1.5 bg-emerald-500 text-white text-[8px] font-black uppercase tracking-[0.2em] rounded-bl-2xl shadow-lg flex items-center gap-1.5 z-10">
                      <div className="w-1 h-1 bg-white rounded-full animate-pulse" /> Đã đạt được
                    </div>
                  )}
                  
                  <div 
                    className={cn(
                      "w-20 h-20 rounded-[28px] flex items-center justify-center mb-6 transition-all duration-500 group-hover:scale-110 group-hover:rotate-6 shadow-xl",
                      isEarned 
                        ? "bg-blue-600 text-white shadow-blue-200" 
                        : "bg-slate-200 text-slate-400"
                    )}
                    style={isEarned && badge.color ? { backgroundColor: badge.color } : {}}
                  >
                    {badge.iconName === 'Star' ? <Star className="w-10 h-10 fill-current" /> :
                     badge.iconName === 'Trophy' ? <Trophy className="w-10 h-10" /> :
                     badge.iconName === 'Medal' ? <Medal className="w-10 h-10" /> :
                     badge.iconName === 'Award' ? <Medal className="w-10 h-10" /> :
                     badge.iconName === 'Crown' ? <Crown className="w-10 h-10" /> :
                     <Award className="w-10 h-10" />}
                  </div>

                  <h4 className="text-xl font-black text-slate-900 mb-2 leading-tight">{badge.name}</h4>
                  <p className="text-xs text-slate-500 font-medium mb-6 line-clamp-2 px-2 leading-relaxed">
                    {badge.description}
                  </p>
                  
                  <div className="mt-auto w-full pt-4 border-t border-slate-100/50">
                    <div className="flex flex-wrap justify-center gap-2">
                       {badge.pointsRequired > 0 && (
                         <span className="px-3 py-1 bg-blue-50 text-blue-600 rounded-lg text-[9px] font-black uppercase tracking-wider">
                           {badge.pointsRequired} Điểm
                         </span>
                       )}
                       {badge.borrowCountRequired > 0 && (
                         <span className="px-3 py-1 bg-purple-50 text-purple-600 rounded-lg text-[9px] font-black uppercase tracking-wider">
                           {badge.borrowCountRequired} Lượt mượn
                         </span>
                       )}
                    </div>
                  </div>

                  {isPrivileged && (
                    <button 
                      onClick={() => deleteBadge(badge.id)}
                      className="mt-6 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
                    >
                      Xóa huy hiệu
                    </button>
                  )}
                </div>
              );
            })}
            {badges.length === 0 && (
              <div className="col-span-full py-32 text-center">
                <div className="w-20 h-20 bg-slate-100 rounded-[30px] flex items-center justify-center mx-auto mb-6 opacity-50">
                   <Award className="w-10 h-10 text-slate-300" />
                </div>
                <p className="text-slate-400 font-bold italic">Chưa có hệ thống huy hiệu nào được thiết lập.</p>
              </div>
            )}
          </div>
        </motion.div>
      ) : viewMode === 'trends' ? (
        <div className="space-y-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm"
          >
            <div className="flex items-center justify-between mb-8">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl">
                  <TrendingUp className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-900">Tiến Độ Đọc Sách Theo Tháng</h3>
                  <p className="text-sm text-slate-500">Thống kê tổng lượt mượn và lượt đọc e-book trong 6 tháng gần nhất</p>
                </div>
              </div>
            </div>

            <div className="h-[400px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trends} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.1}/>
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorRead" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#9333ea" stopOpacity={0.1}/>
                      <stop offset="95%" stopColor="#9333ea" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis 
                    dataKey="month" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fontSize: 11, fontWeight: 700, fill: '#64748b' }}
                    dy={10}
                  />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fontSize: 11, fontWeight: 700, fill: '#64748b' }}
                  />
                  <Tooltip 
                    contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                    itemStyle={{ fontSize: '12px', fontWeight: 'bold' }}
                  />
                  <Legend />
                  <Area 
                    type="monotone" 
                    dataKey="borrowCount" 
                    name="Mượn sách giấy"
                    stroke="#2563eb" 
                    strokeWidth={3}
                    fillOpacity={1} 
                    fill="url(#colorTotal)" 
                  />
                  <Area 
                    type="monotone" 
                    dataKey="readCount" 
                    name="Đọc E-Book"
                    stroke="#9333ea" 
                    strokeWidth={3}
                    fillOpacity={1} 
                    fill="url(#colorRead)" 
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-blue-600 p-6 rounded-[32px] text-white">
              <p className="text-[10px] font-black uppercase tracking-widest opacity-80 mb-1">Tháng Này</p>
              <h4 className="text-3xl font-black">{trends[trends.length - 1]?.total || 0}</h4>
              <p className="text-xs font-bold mt-2">Tổng lượt tiếp cận sách</p>
            </div>
            <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Trung Bình Tháng</p>
              <h4 className="text-3xl font-black text-slate-900">
                {(trends.reduce((acc, curr) => acc + curr.total, 0) / (trends.length || 1)).toFixed(1)}
              </h4>
              <p className="text-xs font-bold text-slate-500 mt-2">Lượt/tháng</p>
            </div>
            <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Tỷ Lệ Sách Số</p>
              <h4 className="text-3xl font-black text-purple-600">
                {((trends[trends.length - 1]?.readCount / (trends[trends.length - 1]?.total || 1)) * 100).toFixed(1)}%
              </h4>
              <p className="text-xs font-bold text-slate-500 mt-2">Xu hướng đọc E-Book</p>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Charts Section */}
          {currentUser?.role === 'student' && (
            <div className="space-y-6">
              <div className="flex items-center gap-2 p-1.5 bg-slate-100 rounded-2xl border border-slate-200 w-fit mb-4">
                <button
                  onClick={() => setActiveSubTab('leaderboard')}
                  className={cn(
                    "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                    activeSubTab === 'leaderboard' 
                      ? "bg-white text-blue-600 shadow-sm" 
                      : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  Bảng xếp hạng
                </button>
                <button
                  onClick={() => setActiveSubTab('my-progress')}
                  className={cn(
                    "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                    activeSubTab === 'my-progress' 
                      ? "bg-white text-blue-600 shadow-sm" 
                      : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  Cá nhân
                </button>
                <button
                  onClick={() => setActiveSubTab('log-reading')}
                  className={cn(
                    "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                    activeSubTab === 'log-reading' 
                      ? "bg-white text-blue-600 shadow-sm" 
                      : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  Ghi nhật ký
                </button>
              </div>

              {activeSubTab === 'my-progress' ? (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-6"
                >
                  <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-8 rounded-[40px] text-white shadow-xl shadow-blue-200 overflow-hidden relative">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl pointer-events-none" />
                    <div className="relative z-10">
                      <div className="flex items-center gap-3 mb-6">
                        <div className="p-3 bg-white/20 backdrop-blur-md rounded-2xl">
                          <Star className="w-6 h-6 text-yellow-300 fill-yellow-300" />
                        </div>
                        <h3 className="text-xl font-bold tracking-tight">Tiến Độ Đọc Của Tôi</h3>
                        {(() => {
                          const student = rankings.students.find(s => s.id === currentUser.uid);
                          if (student?.isVIP) {
                            return (
                              <div className="ml-auto flex items-center gap-2 px-4 py-2 bg-amber-400 text-amber-950 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-xl shadow-amber-900/20">
                                <Crown className="w-4 h-4 fill-amber-950" />
                                VIP Reader
                              </div>
                            );
                          }
                          return null;
                        })()}
                      </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
                        <div>
                          <p className="text-blue-100 text-[10px] font-black uppercase tracking-widest mb-1">Số sách đã đọc</p>
                          <div className="flex items-baseline gap-2">
                             <h4 className="text-5xl font-black">{rankings.students.find(s => s.id === currentUser.uid)?.count || 0}</h4>
                             <span className="text-blue-200 font-bold">cuốn</span>
                          </div>
                        </div>

                        <div>
                          <p className="text-blue-100 text-[10px] font-black uppercase tracking-widest mb-1">Điểm thi đua</p>
                          <div className="flex items-baseline gap-2">
                             <h4 className="text-5xl font-black text-yellow-300">{rankings.students.find(s => s.id === currentUser.uid)?.points || 0}</h4>
                             <span className="text-blue-200 font-bold">Điểm</span>
                          </div>
                        </div>

                        {(() => {
                          const student = rankings.students.find(s => s.id === currentUser.uid);
                          if (student?.isVIP) {
                            return (
                              <div className="flex flex-col justify-center">
                                <p className="text-amber-200 text-[10px] font-black uppercase tracking-widest mb-1 flex items-center gap-1">
                                  <Crown className="w-3 h-3" /> Đặc quyền VIP
                                </p>
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2 text-[10px] font-bold text-white/90">
                                    <div className="w-1 h-1 bg-amber-400 rounded-full" /> Ưu tiên duyệt mượn
                                  </div>
                                  <div className="flex items-center gap-2 text-[10px] font-bold text-white/90">
                                    <div className="w-1 h-1 bg-amber-400 rounded-full" /> Hạn mượn +7 ngày
                                  </div>
                                </div>
                              </div>
                            );
                          }
                          return (
                            <div className="flex flex-col justify-center">
                              <p className="text-blue-100 text-[10px] font-black uppercase tracking-widest mb-1">Tiến tới VIP</p>
                              <p className="text-[10px] font-bold text-blue-200/80 leading-relaxed translate-y-1">
                                Cần {Math.max(0, 101 - (student?.lifetimeBorrowings || 0))} lượt mượn nữa <br/>
                                hoặc TB đánh giá ≥ 4.5⭐
                              </p>
                            </div>
                          );
                        })()}
                        
                        {(() => {
                          const myClassId = users.find(u => u.uid === currentUser.uid)?.classId;
                          const classRanking = rankings.classes.find(c => c.id === myClassId);
                          const classAvg = classRanking ? (classRanking.points / (classRanking.studentCount || 1)) : 0;
                          const myPoints = rankings.students.find(s => s.id === currentUser.uid)?.points || 0;
                          const diff = myPoints - classAvg;

                          return (
                            <>
                              <div>
                                <p className="text-blue-100 text-[10px] font-black uppercase tracking-widest mb-1">TB Lớp ({myClassId})</p>
                                <div className="flex items-baseline gap-2">
                                  <h4 className="text-5xl font-black">{classAvg.toFixed(1)}</h4>
                                  <span className="text-blue-200 font-bold">điểm/HS</span>
                                </div>
                              </div>
                              <div className="flex flex-col justify-center">
                                <div className={cn(
                                  "px-4 py-2 rounded-2xl font-bold text-sm w-fit flex items-center gap-2",
                                  diff >= 0 ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-300"
                                )}>
                                  {diff >= 0 ? <TrendingUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                  {diff >= 0 ? 'Trên' : 'Dưới'} mức trung bình {Math.abs(diff).toFixed(1)} điểm
                                </div>
                              </div>
                            </>
                          );
                        })()}
                      </div>

                      {/* Earned Badges */}
                      <div className="mt-8 pt-8 border-t border-white/10">
                        <p className="text-blue-100 text-[10px] font-black uppercase tracking-widest mb-4">Huy hiệu đã đạt được</p>
                        <div className="flex flex-wrap gap-4">
                          {users.find(u => u.uid === currentUser.uid)?.badges?.map((badgeName, idx) => {
                            const badgeInfo = badges.find(b => b.name === badgeName);
                            return (
                              <div key={idx} className="flex flex-col items-center gap-2">
                                <div className="w-12 h-12 bg-white/20 backdrop-blur-md rounded-2xl flex items-center justify-center text-yellow-300">
                                  {badgeInfo?.iconName === 'Star' ? <Star className="w-6 h-6 fill-current" /> : <Trophy className="w-6 h-6" />}
                                </div>
                                <span className="text-[10px] font-black uppercase text-blue-100">{badgeName}</span>
                              </div>
                            );
                          })}
                          {(!users.find(u => u.uid === currentUser.uid)?.badges || users.find(u => u.uid === currentUser.uid)?.badges?.length === 0) && (
                            <p className="text-blue-200/60 text-sm font-medium italic">Tiếp tục đọc để nhận những huy hiệu đầu tiên nhé!</p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm">
                      <h4 className="text-lg font-black text-slate-900 mb-6">Nhật ký đọc gần đây</h4>
                      <div className="space-y-4">
                        {readingLogs.filter(rl => rl.userId === currentUser.uid).sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 5).map(rl => (
                          <div key={rl.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                            <div className="flex justify-between items-start mb-2">
                              <h5 className="font-bold text-slate-900">{rl.bookTitle}</h5>
                              <span className="text-[10px] font-black text-blue-600 bg-white px-2 py-1 rounded-lg border border-slate-100">
                                {rl.pagesRead} trang
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 line-clamp-2 italic mb-2">"{rl.review || 'Không có nhận xét'}"</p>
                            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                              {format(parseISO(rl.timestamp), 'dd/MM/yyyy HH:mm')}
                            </p>
                          </div>
                        ))}
                        {readingLogs.filter(rl => rl.userId === currentUser.uid).length === 0 && (
                          <div className="py-10 text-center text-slate-400 italic">
                            Bạn chưa có ghi chép đọc sách nào.
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm">
                      <h4 className="text-lg font-black text-slate-900 mb-6">Lịch sử mượn sách</h4>
                      <div className="space-y-4">
                        {borrowings.filter(b => b.userId === currentUser.uid).sort((a, b) => b.borrowDate.localeCompare(a.borrowDate)).slice(0, 5).map(b => (
                          <div key={b.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center gap-4">
                            <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-blue-500 border border-slate-100">
                               <FileText className="w-5 h-5" />
                            </div>
                            <div>
                              <h5 className="font-bold text-slate-900 text-sm">{b.bookTitle}</h5>
                              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                                Mượn: {format(parseISO(b.borrowDate), 'dd/MM/yyyy')}
                              </p>
                            </div>
                          </div>
                        ))}
                        {borrowings.filter(b => b.userId === currentUser.uid).length === 0 && (
                          <div className="py-10 text-center text-slate-400 italic">
                            Bạn chưa mượn cuốn sách nào từ thư viện.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
              ) : activeSubTab === 'log-reading' ? (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm max-w-2xl"
                >
                  <div className="flex items-center gap-3 mb-8">
                    <div className="p-3 bg-blue-600 text-white rounded-2xl">
                      <NotebookText className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-slate-900">Ghi Nhật Ký Đọc Sách</h3>
                      <p className="text-sm text-slate-500">Ghi lại những gì bạn đã đọc để tích lũy điểm thi đua</p>
                    </div>
                  </div>

                  <form 
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const formData = new FormData(e.currentTarget);
                      const logData = {
                        userId: currentUser.uid,
                        userName: currentUser.displayName || 'Học sinh',
                        bookTitle: formData.get('bookTitle') as string,
                        author: formData.get('author') as string,
                        pagesRead: Number(formData.get('pagesRead')),
                        timeSpent: Number(formData.get('timeSpent')),
                        review: formData.get('review') as string,
                        timestamp: new Date().toISOString(),
                        status: 'approved' // Automatically approve for now to show immediate impact
                      };

                      try {
                        await addDoc(collection(db, 'readingLogs'), logData);
                        await addDoc(collection(db, 'logs'), {
                          userId: currentUser.uid,
                          userName: currentUser.displayName,
                          action: 'Ghi nhật ký đọc sách',
                          details: `Học sinh đã ghi nhật ký đọc sách: ${logData.bookTitle}`,
                          type: 'book',
                          timestamp: new Date().toISOString()
                        });
                        setActiveSubTab('my-progress');
                      } catch (err) {
                        handleFirestoreError(err, OperationType.CREATE, 'readingLogs');
                      }
                    }}
                    className="space-y-6"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">Tên sách</label>
                        <input 
                          required 
                          name="bookTitle" 
                          placeholder="Ví dụ: Đắc Nhân Tâm..." 
                          className="w-full px-6 py-4 bg-slate-50 border-transparent rounded-[24px] text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none border border-slate-100" 
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">Tác giả</label>
                        <input 
                          name="author" 
                          placeholder="Dale Carnegie..." 
                          className="w-full px-6 py-4 bg-slate-50 border-transparent rounded-[24px] text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none border border-slate-100" 
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">Số trang đã đọc</label>
                        <input 
                          required 
                          type="number" 
                          name="pagesRead" 
                          min="1" 
                          placeholder="Số trang..." 
                          className="w-full px-6 py-4 bg-slate-50 border-transparent rounded-[24px] text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none border border-slate-100" 
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">Thời gian (phút)</label>
                        <input 
                          type="number" 
                          name="timeSpent" 
                          placeholder="Số phút..." 
                          className="w-full px-6 py-4 bg-slate-50 border-transparent rounded-[24px] text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none border border-slate-100" 
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-4">Nhận xét / Tóm tắt ngắn</label>
                      <textarea 
                        name="review" 
                        rows={3} 
                        placeholder="Bạn cảm thấy thế nào về phần vừa đọc?..." 
                        className="w-full px-6 py-4 bg-slate-50 border-transparent rounded-[24px] text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none border border-slate-100 resize-none" 
                      />
                    </div>

                    <div className="pt-4">
                      <button 
                        type="submit" 
                        className="w-full py-4 bg-blue-600 text-white rounded-[24px] font-black text-sm uppercase tracking-widest hover:bg-blue-700 transition-all shadow-xl shadow-blue-100"
                      >
                        Lưu Nhật Ký & Nhận Điểm
                      </button>
                    </div>
                  </form>
                </motion.div>
              ) : null}
            </div>
          )}

          {activeSubTab === 'leaderboard' && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <motion.div
               initial={{ opacity: 0, y: 20 }}
               animate={{ opacity: 1, y: 0 }}
               className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm"
            >
              <div className="flex items-center gap-2 mb-6">
                <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-slate-800">Top 5 Học sinh tiêu biểu</h3>
              </div>
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topStudentsChartData} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis 
                      dataKey="name" 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 10, fontWeight: 700, fill: '#64748b' }}
                      interval={0}
                    />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 700, fill: '#64748b' }} />
                    <Tooltip 
                      cursor={{ fill: '#f8fafc' }}
                      content={<CustomTooltip type="student" />}
                    />
                    <Bar dataKey="points" radius={[8, 8, 0, 0]} barSize={40}>
                      {topStudentsChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={index === 0 ? '#2563eb' : '#94a3b8'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </motion.div>

            <motion.div
               initial={{ opacity: 0, y: 20 }}
               animate={{ opacity: 1, y: 0 }}
               transition={{ delay: 0.1 }}
               className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm"
            >
              <div className="flex items-center gap-2 mb-6">
                <div className="p-2 bg-purple-50 text-purple-600 rounded-xl">
                  <School className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-slate-800">Top 5 Lớp dẫn đầu</h3>
              </div>
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topClassesChartData} margin={{ top: 20, right: 30, left: 0, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis 
                      dataKey="name" 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 10, fontWeight: 700, fill: '#64748b' }}
                      interval={0}
                    />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 700, fill: '#64748b' }} />
                    <Tooltip 
                      cursor={{ fill: '#f8fafc' }}
                      content={<CustomTooltip type="class" />}
                    />
                    <Bar dataKey="points" radius={[8, 8, 0, 0]} barSize={40}>
                      {topClassesChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={index === 0 ? '#9333ea' : '#cbd5e1'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </motion.div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Top Readers */}
            <section className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
              <div className="p-8 border-b border-slate-50 flex flex-col gap-6 bg-gradient-to-r from-blue-50 to-white">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-3 bg-blue-600 text-white rounded-2xl">
                      <Users className="w-6 h-6" />
                    </div>
                    <h3 className="text-xl font-bold text-blue-950 tracking-tight">Bảng Vàng Cá Nhân</h3>
                  </div>
                  <TrendingUp className="w-6 h-6 text-blue-400 opacity-50" />
                </div>

                <div className="flex flex-col md:flex-row gap-3">
                  <div className="relative flex-1 group">
                    <Filter className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-blue-600" />
                    <input 
                      type="text" 
                      placeholder="Tìm tên hoặc lớp..."
                      className="w-full pl-12 pr-4 py-3 bg-white border border-slate-100 rounded-2xl text-xs font-bold focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                      value={rankingSearch}
                      onChange={(e) => setRankingSearch(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <div className="relative group min-w-[120px]">
                      <BarChart3 className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-blue-600" />
                      <input 
                        type="number" 
                        min="0"
                        placeholder="Số sách tối thiểu..."
                        className="w-full pl-12 pr-4 py-3 bg-white border border-slate-100 rounded-2xl text-xs font-bold focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                        value={minBooks}
                        onChange={(e) => setMinBooks(e.target.value === '' ? '' : Number(e.target.value))}
                      />
                    </div>
                    <select 
                      value={progressFilter}
                      onChange={(e) => setProgressFilter(e.target.value as any)}
                      className="px-4 py-3 bg-white border border-slate-100 rounded-2xl text-xs font-bold text-slate-700 focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer pr-10"
                      style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 fill=%27none%27 viewBox=%270%27 stroke=%27%2394a3b8%27 stroke-width=%272%27%3E%3Cpath stroke-linecap=%27round%27 stroke-linejoin=%27round%27 d=%27M19 9l-7 7-7-7%27/%3E%3C/svg%3E")', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 1rem center', backgroundSize: '1em' }}
                    >
                      <option value="all">Tiến độ: Tất cả</option>
                      <option value="high">Cao (&gt;10 cuốn)</option>
                      <option value="medium">Trung bình (5-10 cuốn)</option>
                      <option value="low">Thấp (1-4 cuốn)</option>
                      <option value="none">Chưa đọc (0 cuốn)</option>
                    </select>
                  </div>
                </div>
              </div>
              
              <div className="p-6">
                <div className="space-y-4">
                  {filteredStudentRankings.slice(0, studentsLimit).map((student, i) => (
                    <motion.div
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.05 }}
                      key={student.id}
                      className={cn(
                        "flex items-center gap-4 p-4 rounded-3xl transition-all relative overflow-hidden",
                        student.isVIP ? "bg-amber-50 border border-amber-200 ring-2 ring-amber-100" :
                        i === 0 ? "bg-yellow-50 border border-yellow-100 ring-2 ring-yellow-200 ring-offset-2" : "hover:bg-slate-50"
                      )}
                    >
                      {student.isVIP && (
                        <div className="absolute top-0 right-0 px-3 py-1 bg-amber-500 text-white text-[8px] font-black uppercase tracking-[0.2em] rounded-bl-xl flex items-center gap-1.5 shadow-sm">
                          <Crown className="w-2.5 h-2.5" />
                          VIP Reader
                        </div>
                      )}
                      <div className={cn(
                        "w-10 h-10 rounded-2xl flex items-center justify-center font-black shrink-0",
                        i === 0 ? "bg-yellow-400 text-white" : i === 1 ? "bg-slate-300 text-white" : i === 2 ? "bg-orange-300 text-white" : "bg-slate-100 text-slate-500"
                      )}>
                        {i + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className={cn("font-bold text-slate-900 truncate", student.isVIP && "text-amber-900")}>
                            {student.name}
                          </p>
                          {i < 3 && <Star className="w-4 h-4 text-yellow-500 fill-yellow-500" />}
                          <div className="flex gap-1">
                            {student.badges?.map((b: string, idx: number) => (
                              <div key={idx} className="w-4 h-4 rounded-full bg-yellow-100 flex items-center justify-center" title={b}>
                                <Star className="w-2.5 h-2.5 text-yellow-600 fill-yellow-600" />
                              </div>
                            ))}
                          </div>
                        </div>
                        <p className={cn("text-[10px] font-bold uppercase tracking-widest", student.isVIP ? "text-amber-600/70" : "text-slate-400")}>
                          {student.classId}
                          {student.isVIP && (
                            <span className="ml-2 bg-amber-100 px-1.5 rounded text-[8px]">
                              {student.lifetimeBorrowings} lượt mượn • {student.averageRating.toFixed(1)}⭐
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-black text-blue-600 leading-none">{student.points}</p>
                        <p className="text-[10px] text-slate-400 uppercase font-bold">điểm</p>
                      </div>
                      {isPrivileged && (
                        <button
                          onClick={() => setAwardingBadge(student.id)}
                          className="p-2.5 bg-blue-50 text-blue-600 rounded-2xl hover:bg-blue-100 transition-all group"
                          title="Tặng huy hiệu"
                        >
                          <Star className="w-4 h-4 group-hover:scale-110 transition-transform" />
                        </button>
                      )}
                    </motion.div>
                  ))}
                  
                  {filteredStudentRankings.length > studentsLimit && (
                    <button 
                      onClick={() => setStudentsLimit(prev => prev + 10)}
                      className="w-full py-4 text-[10px] font-black uppercase tracking-widest text-blue-600 hover:bg-blue-50 rounded-2xl transition-all"
                    >
                      Xem thêm học sinh
                    </button>
                  )}

                  {filteredStudentRankings.length === 0 && (
                    <div className="py-20 text-center text-slate-400 italic">
                      {rankingSearch || progressFilter !== 'all' 
                        ? 'Không tìm thấy học sinh phù hợp với tiêu chí lọc' 
                        : 'Chưa có dữ liệu thi đua'
                      }
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Class Rankings */}
            <section className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
              <div className="p-8 border-b border-slate-50 flex items-center justify-between bg-gradient-to-r from-purple-50 to-white">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-purple-600 text-white rounded-2xl">
                    <School className="w-6 h-6" />
                  </div>
                  <h3 className="text-xl font-bold text-purple-950 tracking-tight">Thi Đua Tập Thể Lớp</h3>
                </div>
                <Trophy className="w-6 h-6 text-purple-400 opacity-50" />
              </div>

              <div className="p-6">
                <div className="space-y-4">
                  {rankings.classes.slice(0, 10).map((item, i) => (
                    <motion.div
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.05 }}
                      key={item.id}
                      className={cn(
                        "flex items-center gap-4 p-4 rounded-3xl transition-all border border-transparent",
                        i === 0 ? "bg-purple-50 border-purple-100" : "hover:bg-slate-50"
                      )}
                    >
                      <div className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center font-black">
                        {i + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <p className="font-bold text-slate-900 truncate">Lớp {item.name}</p>
                          <div className="flex items-center gap-1.5 px-2 py-0.5 bg-slate-100 text-slate-500 rounded-lg text-[9px] font-black uppercase tracking-wider border border-slate-200/50">
                            <Users className="w-2.5 h-2.5" />
                            <span>{item.studentCount} HS</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-600 rounded-lg text-[9px] font-black uppercase tracking-wider border border-blue-100 w-fit">
                          <TrendingUp className="w-3 h-3" /> {(item.count / (item.studentCount || 1)).toFixed(1)} / HS
                        </div>
                      </div>
                      <div className="text-right flex items-center gap-3">
                        <div className="flex flex-col items-end">
                          <p className="text-lg font-black text-purple-600 leading-none">{item.points}</p>
                          <p className="text-[10px] text-slate-400 uppercase font-bold">điểm thi đua</p>
                        </div>
                        {isPrivileged && (
                          <button
                            onClick={() => setSelectedClassDetail(item.id)}
                            className="p-2.5 bg-purple-100 text-purple-600 rounded-2xl hover:bg-purple-200 transition-all group"
                            title="Xem chi tiết lớp"
                          >
                            <TrendingUp className="w-4 h-4 group-hover:scale-110 transition-transform" />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  ))}
                  {rankings.classes.length === 0 && (
                    <div className="py-20 text-center text-slate-400 italic">Chưa có dữ liệu thi đua</div>
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </>
  )}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {awardingBadge && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAwardingBadge(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl overflow-hidden"
            >
              <div className="p-8 border-b border-slate-50 bg-gradient-to-r from-blue-50 to-white">
                <h3 className="text-xl font-bold text-slate-900">Tặng Huy Hiệu</h3>
                <p className="text-sm text-slate-500">
                  Chọn huy hiệu để tặng cho <strong>{users.find(u => u.uid === awardingBadge)?.displayName}</strong>
                </p>
              </div>

              <div className="p-8 max-h-[60vh] overflow-y-auto">
                {badges.length === 0 ? (
                  <div className="text-center py-10">
                    <p className="text-slate-400 italic">Chưa có huy hiệu nào được tạo.</p>
                    <button 
                      onClick={() => { setAwardingBadge(null); setViewMode('badges'); }}
                      className="mt-4 text-blue-600 font-bold hover:underline"
                    >
                      Đi tới Quản lý huy hiệu
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3">
                    {badges.map(badge => {
                      const hasBadge = users.find(u => u.uid === awardingBadge)?.badges?.includes(badge.name);
                      return (
                        <button
                          key={badge.id}
                          onClick={() => toggleBadge(awardingBadge, badge.name)}
                          className={cn(
                            "flex items-center gap-4 p-4 rounded-2xl border transition-all text-left group",
                            hasBadge 
                              ? "bg-emerald-50 border-emerald-200" 
                              : "bg-white border-slate-100 hover:border-blue-200 hover:bg-blue-50/30"
                          )}
                        >
                          <div className={cn(
                            "w-12 h-12 rounded-xl flex items-center justify-center transition-transform group-hover:scale-110",
                            hasBadge ? "bg-emerald-100 text-emerald-600" : "bg-slate-100 text-slate-400"
                          )}>
                            {badge.iconName === 'Star' && <Star className="w-6 h-6" />}
                            {badge.iconName === 'Trophy' && <Trophy className="w-6 h-6" />}
                            {badge.iconName === 'Medal' && <Medal className="w-6 h-6" />}
                            {badge.iconName === 'Award' && <Medal className="w-6 h-6" />}
                          </div>
                          <div className="flex-1">
                            <p className="font-bold text-slate-900">{badge.name}</p>
                            <p className="text-xs text-slate-500">{badge.description}</p>
                          </div>
                          <div className={cn(
                            "w-10 h-10 rounded-xl flex items-center justify-center",
                            hasBadge ? "bg-emerald-200 text-emerald-700" : "bg-slate-50 text-slate-300"
                          )}>
                            {hasBadge ? '✓' : '+'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="p-8 bg-slate-50 border-t border-slate-100">
                <button
                  onClick={() => setAwardingBadge(null)}
                  className="w-full py-4 bg-white border border-slate-200 text-slate-700 rounded-2xl font-bold hover:bg-slate-100 transition-all"
                >
                  Đóng
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
