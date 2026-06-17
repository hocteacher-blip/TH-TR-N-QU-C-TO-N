import React, { useState } from 'react';
import { useAuth } from '../../App';
import { useBooks, useBorrowings } from '../../hooks/useData';
import { Search, Plus, Filter, Camera, X, Loader2, Save, ScanLine, Trash2, FileSpreadsheet, Globe, GraduationCap, ChevronDown, Bookmark, QrCode, Star, AlertTriangle, Trophy, TrendingUp, Eye, Sparkles, HelpCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { BookCard } from '../../components/BookCard';
import { BookDetailModal } from '../../components/BookDetailModal';
import { addDoc, collection, doc, deleteDoc, writeBatch } from 'firebase/firestore';
import { db, logActivity } from '../../lib/firebase';
import { recognizeBookFromImage, searchBooksWithAi } from '../../lib/gemini';
import { cn } from '../../lib/utils';
import { Book } from '../../types';
import * as XLSX from 'xlsx';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { useToast } from '../../context/ToastContext';

export function BooksSection({ onOpenReport }: { onOpenReport?: (bookId?: string, bookTitle?: string) => void }) {
  const { profile } = useAuth();
  const { books, loading } = useBooks();
  const { borrowings } = useBorrowings();
  const { showToast } = useToast();
  
  // Filter values for years
  const publishYears = React.useMemo(() => {
    const years = Array.from(new Set(books.map(b => String(b.publishYear || '')).filter(Boolean))) as string[];
    return years.sort((a, b) => b.localeCompare(a));
  }, [books]);

  const borrowCounts = React.useMemo(() => {
    const counts: Record<string, number> = {};
    borrowings.forEach(b => {
      counts[b.bookId] = (counts[b.bookId] || 0) + 1;
    });
    return counts;
  }, [borrowings]);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterAgeGroup, setFilterAgeGroup] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterSubCategory, setFilterSubCategory] = useState('all');
  const [filterAvailability, setFilterAvailability] = useState('all');
  const [filterPublishYear, setFilterPublishYear] = useState('all');
  const [filterRating, setFilterRating] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterWishlist, setFilterWishlist] = useState(false);
  const [sortBy, setSortBy] = useState('newest');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [activeTab, setActiveTab] = useState<'manual' | 'ai' | 'excel' | 'search'>('manual');
  const [isScanning, setIsScanning] = useState(false);
  const [isBorrowScanning, setIsBorrowScanning] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [filterAuthor, setFilterAuthor] = useState('');
  const [filterISBN, setFilterISBN] = useState('');
  const [filterLocation, setFilterLocation] = useState('');
  const [viewMode, setViewMode] = useState<'library' | 'rankings'>('library');

  // AI Search and recommendation states
  const [isAiSearching, setIsAiSearching] = useState(false);
  const [aiSearchResult, setAiSearchResult] = useState<{ message: string; suggestions: any[] } | null>(null);
  const [showAiResultPane, setShowAiResultPane] = useState(false);

  const handleAiSearch = async () => {
    if (!searchTerm.trim()) {
      showToast('info', 'Thông báo', 'Vui lòng nhập chủ đề hoặc câu hỏi cần tìm bằng AI (ví dụ: "Sách kỹ năng giao tiếp lớp 8" hoặc "Sách lịch sử cách mạng")');
      return;
    }
    setIsAiSearching(true);
    setAiSearchResult(null);
    setShowAiResultPane(true);
    try {
      const summaryBooks = books.map(b => ({
        id: b.id,
        title: b.title,
        author: b.author,
        category: b.category,
        description: b.description || '',
        ageGroup: b.ageGroup || 'Tất cả'
      }));
      const results = await searchBooksWithAi(searchTerm, summaryBooks);
      setAiSearchResult(results);
      showToast('success', 'Đã hoàn tất tìm kiếm AI!', 'Thủ thư AI tìm thấy kết quả phù hợp cho bạn.');
    } catch (err) {
      console.error('AI search failed client side:', err);
      showToast('error', 'Cảnh báo', 'Cổng kết nối AI đang bận, vui lòng thử lại sau.');
    } finally {
      setIsAiSearching(false);
    }
  };

  const rankByBorrow = React.useMemo(() => {
    return [...books].sort((a, b) => (borrowCounts[b.id] || 0) - (borrowCounts[a.id] || 0));
  }, [books, borrowCounts]);

  const rankByRating = React.useMemo(() => {
    return [...books].sort((a, b) => (b.averageRating || 0) - (a.averageRating || 0));
  }, [books]);

  React.useEffect(() => {
    if (!loading && books.length > 0) {
      const params = new URLSearchParams(window.location.search);
      const bookId = params.get('bookId');
      if (bookId) {
        const book = books.find(b => b.id === bookId);
        if (book) {
          setSelectedBook(book);
          window.history.replaceState({}, '', window.location.pathname);
        }
      }
    }
  }, [loading, books]);

  const [formData, setFormData] = useState({
    title: '',
    author: '',
    category: 'Khác',
    isbn: '',
    quantity: 1,
    location: '',
    description: '',
    coverUrl: '',
    isDigital: false,
    digitalUrl: '',
    publisher: '',
    publishYear: '',
    registrationCodes: '',
    ageGroup: 'Tất cả' as any,
    type: 'paper' as any,
    subCategory: 'Tham khảo' as any,
    status: 'approved' as any,
  });

  const categoryPrefixes: Record<string, string> = {
    'Sách giáo khoa': 'SGK',
    'Sách tham khảo': 'STK',
    'Nghiệp vụ': 'NV',
    'Video bài giảng': 'VBG',
    'Truyện thiếu nhi': 'TTN',
    'Khác': 'K'
  };

  const handleExcelImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data);
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = XLSX.utils.sheet_to_json(worksheet) as any[];

      const batch = writeBatch(db);
      for (const item of jsonData) {
        const newBookRef = doc(collection(db, 'books'));
        const bookData: Omit<Book, 'id'> = {
          title: item.title || item['Tiêu đề'] || 'Sách không tên',
          author: item.author || item['Tác giả'] || 'Vô danh',
          category: item.category || item['Thể loại'] || 'Khác',
          isbn: String(item.isbn || ''),
          quantity: Number(item.quantity || item['Số lượng'] || 1),
          available: Number(item.quantity || item['Số lượng'] || 1),
          damagedCount: 0,
          lostCount: 0,
          location: item.location || item['Vị trí'] || 'Kệ trống',
          description: item.description || item['Mô tả'] || '',
          isDigital: Boolean(item.isDigital || item['Kỹ thuật số'] || false),
          digitalUrl: item.digitalUrl || item['Link đọc'] || '',
          ageGroup: (item.ageGroup || item['Lứa tuổi'] || 'Tất cả') as any,
          coverUrl: item.coverUrl || '',
          type: (item.isDigital || item['Kỹ thuật số'] || false) ? 'digital' : 'paper',
          subCategory: (item.category || item['Thể loại']) === 'SGK' ? 'SGK' : 'Tham khảo',
          status: 'approved',
          createdAt: new Date().toISOString(),
        };
        batch.set(newBookRef, bookData);
      }
      await batch.commit();
      
      await logActivity({
        userId: profile!.uid,
        userName: profile!.displayName,
        action: 'Nhập sách Excel',
        details: `Nhập hàng loạt ${jsonData.length} đầu sách từ file Excel`,
        type: 'book'
      });

      alert(`Đã nhập thành công ${jsonData.length} đầu sách!`);
    } catch (err) {
      console.error(err);
      alert('Lỗi khi nhập file Excel. Vui lòng kiểm tra định dạng file.');
    } finally {
      setIsImporting(false);
      if (e.target) e.target.value = '';
    }
  };

  const isValidISBN = (isbn: string) => {
    if (!isbn) return true; // Optional field
    const clean = isbn.replace(/[-\ ]/g, '');
    
    // ISBN-10 checksum validation
    if (clean.length === 10) {
      if (!/^\d{9}[\dXx]$/.test(clean)) return false;
      let sum = 0;
      for (let i = 0; i < 9; i++) {
        sum += (10 - i) * parseInt(clean[i]);
      }
      const last = clean[9].toLowerCase();
      sum += (last === 'x') ? 10 : parseInt(last);
      return sum % 11 === 0;
    }
    
    // ISBN-13 checksum validation
    if (clean.length === 13) {
      if (!/^\d{13}$/.test(clean)) return false;
      let sum = 0;
      for (let i = 0; i < 13; i++) {
        sum += (i % 2 === 0 ? 1 : 3) * parseInt(clean[i]);
      }
      return sum % 10 === 0;
    }
    
    return false;
  };

  const searchGoogleBooks = async (query: string) => {
    if (!query) return;
    setIsSearching(true);
    try {
      const response = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=5`);
      const data = await response.json();
      setSearchResults(data.items || []);
    } catch (error) {
      console.error("Search failed", error);
    } finally {
      setIsSearching(false);
    }
  };

  const fillFormFromGoogleBook = (item: any) => {
    const info = item.volumeInfo;
    setFormData({
      title: info.title || '',
      author: info.authors?.join(', ') || '',
      publisher: info.publisher || '',
      publishYear: info.publishedDate?.split('-')[0] || '',
      isbn: info.industryIdentifiers?.find((id: any) => id.type === 'ISBN_13')?.identifier || 
            info.industryIdentifiers?.find((id: any) => id.type === 'ISBN_10')?.identifier || '',
      category: 'Khác',
      quantity: 1,
      location: '',
      description: info.description || '',
      coverUrl: info.imageLinks?.thumbnail || '',
      isDigital: false,
      digitalUrl: '',
      ageGroup: 'Tất cả' as any,
      status: 'approved' as any,
    });
    setActiveTab('manual');
  };

  const startScanning = () => {
    setIsScanning(true);
    setTimeout(() => {
      const scanner = new Html5QrcodeScanner(
        "reader",
        { fps: 10, qrbox: { width: 250, height: 250 } },
        /* verbose= */ false
      );
      scanner.render((decodedText) => {
        setSearchQuery(decodedText);
        searchGoogleBooks(decodedText);
        scanner.clear();
        setIsScanning(false);
      }, (error) => {
        // console.warn(error);
      });
    }, 500);
  };

  const startBorrowScanning = () => {
    setIsBorrowScanning(true);
    setTimeout(() => {
      const scanner = new Html5QrcodeScanner(
        "borrow-reader",
        { fps: 10, qrbox: { width: 250, height: 250 } },
        /* verbose= */ false
      );
      
      scanner.render((decodedText) => {
        // Extract bookId from text if it's a URL or use direct ID
        let bookId = decodedText;
        if (decodedText.includes('bookId=')) {
          const urlParams = new URLSearchParams(decodedText.split('?')[1]);
          bookId = urlParams.get('bookId') || decodedText;
        }

        const book = books.find(b => b.id === bookId);
        if (book) {
          setSelectedBook(book);
          showToast('info', 'Đã quét mã QR thành công!', `Tìm thấy sách: ${book.title}`);
          scanner.clear();
          setIsBorrowScanning(false);
        } else {
          showToast('error', 'Không tìm thấy sách', 'Vui lòng quét lại mã QR chính xác của thư viện.');
        }
      }, (error) => {
        // console.warn(error);
      });
    }, 500);
  };

  const ageGroups = ['Tất cả', 'Mầm non', 'Tiểu học', 'Trung học cơ sở', 'Trung học phổ thông'];
  const subCategories = ['SGK', 'Tham khảo', 'Nghiệp vụ', 'Video bài giảng'];

  const filteredBooks = books.filter(book => {
    const matchesSearch = book.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
                         book.author.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         (book.isbn && book.isbn.includes(searchTerm));
    
    // Robust category matching for "Sách giáo khoa" / "SGK"
    const matchesCategory = filterCategory === 'all' || 
                           book.category === filterCategory || 
                           (filterCategory === 'Sách giáo khoa' && (book.subCategory === 'SGK' || book.category === 'SGK'));

    const matchesAgeGroup = filterAgeGroup === 'all' || book.ageGroup === filterAgeGroup;
    const matchesType = filterType === 'all' || (book.type || 'paper') === filterType;
    const matchesSubCategory = filterSubCategory === 'all' || (book.subCategory || 'Tham khảo') === filterSubCategory;
    const matchesAvailability = filterAvailability === 'all' || 
                               (filterAvailability === 'available' ? book.available > 0 : book.available === 0);
    
    const matchesPublishYear = filterPublishYear === 'all' || String(book.publishYear || '') === filterPublishYear;
    
    const matchesRating = filterRating === 'all' || (book.averageRating || 0) >= Number(filterRating);

    const userCanSeeAnyStatus = profile?.role !== 'student';
    const matchesStatus = (filterStatus === 'all')
      ? (book.status === 'approved' || (userCanSeeAnyStatus && book.status === 'pending'))
      : (book.status === filterStatus && (book.status === 'approved' || userCanSeeAnyStatus));

    const matchesWishlist = !filterWishlist || profile?.wishlist?.includes(book.id);

    const matchesAuthor = !filterAuthor || book.author.toLowerCase().includes(filterAuthor.toLowerCase());
    const matchesISBN = !filterISBN || (book.isbn && book.isbn.includes(filterISBN));
    const matchesLocation = !filterLocation || (book.location && book.location.toLowerCase().includes(filterLocation.toLowerCase()));

    return matchesSearch && matchesCategory && matchesAgeGroup && matchesType && matchesSubCategory && matchesAvailability && matchesPublishYear && matchesRating && matchesStatus && matchesAuthor && matchesISBN && matchesLocation && matchesWishlist;
  });

  const sortedBooks = React.useMemo(() => {
    return [...filteredBooks].sort((a, b) => {
      switch (sortBy) {
        case 'title':
          return a.title.localeCompare(b.title);
        case 'category':
          return a.category.localeCompare(b.category);
        case 'author':
          return a.author.localeCompare(b.author);
        case 'rating':
          return (b.averageRating || 0) - (a.averageRating || 0);
        case 'popularity':
          return (borrowCounts[b.id] || 0) - (borrowCounts[a.id] || 0);
        case 'available':
          return b.available - a.available;
        case 'oldest':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'newest':
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
  }, [filteredBooks, sortBy]);

  const categories = ['Sách giáo khoa', 'Sách tham khảo', 'Nghiệp vụ', 'Video bài giảng', 'Truyện thiếu nhi', 'Kỹ năng sống', 'Văn học', 'Ngoại ngữ', 'Khác'];

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsAiLoading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = (reader.result as string).split(',')[1];
      try {
        const data = await recognizeBookFromImage(base64);
        setFormData(prev => ({
          ...prev,
          title: data.title || prev.title,
          author: data.author || prev.author,
          category: data.category || prev.category,
          publisher: data.publisher || prev.publisher,
          publishYear: data.publishYear || prev.publishYear,
          description: data.description || prev.description,
          ageGroup: data.ageGroup || prev.ageGroup,
        }));
        if (data.title) {
          alert(`Đã nhận diện thành công: "${data.title}"`);
        } else {
          alert('Không thể nhận diện rõ thông tin sách. Vui lòng chụp ảnh rõ nét hơn hoặc nhập thủ công.');
        }
      } catch (err) {
        console.error("AI recognition failed", err);
      } finally {
        setIsAiLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.isbn && !isValidISBN(formData.isbn)) {
      alert('Mã ISBN không hợp lệ. Vui lòng kiểm tra lại (10 hoặc 13 chữ số).');
      return;
    }
    try {
      const manualCodes = formData.registrationCodes.split(',').map(c => c.trim()).filter(c => c !== '');
      let finalRegistrationCodes: string[] = [];

      if (manualCodes.length > 0) {
        finalRegistrationCodes = manualCodes;
      } else {
        // Generate registration codes automatically based on category
        const prefix = categoryPrefixes[formData.category] || 'BOOK';
        
        // Find current max index for this category across all books
        let maxIndex = 0;
        books.forEach(b => {
          if (b.registrationCodes) {
            b.registrationCodes.forEach(code => {
              if (code.startsWith(`${prefix}-`)) {
                const parts = code.split('-');
                if (parts.length === 2) {
                  const num = parseInt(parts[1]);
                  if (!isNaN(num) && num > maxIndex) {
                    maxIndex = num;
                  }
                }
              }
            });
          }
        });

        for (let i = 1; i <= formData.quantity; i++) {
          const nextNum = (maxIndex + i).toString().padStart(5, '0');
          finalRegistrationCodes.push(`${prefix}-${nextNum}`);
        }
      }

      await addDoc(collection(db, 'books'), {
        ...formData,
        registrationCodes: finalRegistrationCodes,
        available: formData.quantity,
        damagedCount: 0,
        lostCount: 0,
        createdAt: new Date().toISOString(),
      });

      await logActivity({
        userId: profile!.uid,
        userName: profile!.displayName,
        action: 'Thêm sách',
        details: `Thêm đầu sách mới: ${formData.title}`,
        type: 'book'
      });

      setIsModalOpen(false);
      setFormData({
        title: '',
        author: '',
        category: 'Khác',
        isbn: '',
        quantity: 1,
        location: '',
        description: '',
        coverUrl: '',
        isDigital: false,
        digitalUrl: '',
        publisher: '',
        publishYear: '',
        registrationCodes: '',
        ageGroup: 'Tất cả' as any,
        type: 'paper' as any,
        subCategory: 'Tham khảo' as any,
        status: 'approved' as any,
      });
    } catch (err) {
      console.error("Failed to save book", err);
    }
  };

  const handleDeleteBook = async (id: string) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa cuốn sách này?')) {
      await deleteDoc(doc(db, 'books', id));
    }
  };

  return (
    <div className="space-y-8 pb-20">
      {/* Mini Hero Section for Books */}
      <div className="relative h-44 md:h-64 rounded-[40px] overflow-hidden group shadow-lg">
        <img 
          src="https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&q=80&w=1600" 
          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
          alt="Library Books"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-blue-900/80 via-blue-900/40 to-transparent flex items-center p-8 md:p-12">
           <div className="max-w-md space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/20 backdrop-blur rounded-full text-[10px] font-black uppercase tracking-[0.2em] text-white border border-white/10">
                 <Bookmark className="w-3 h-3 text-yellow-400 fill-yellow-400" />
                 Thế giới tri thức
              </div>
              <h2 className="text-3xl md:text-4xl font-black text-white tracking-tight leading-tight">
                Kho Sách Thư Viện
              </h2>
              <p className="text-blue-100 text-sm font-medium leading-relaxed opacity-90">
                Gần 10,000 đầu sách đa dạng, phong phú từ văn học đến khoa học kỹ thuật dành cho mọi lứa tuổi.
              </p>
           </div>
        </div>
        {/* Decorative badge */}
        <div className="absolute top-6 right-6 hidden md:block">
           <div className="w-20 h-20 bg-white/10 backdrop-blur rounded-full border border-white/20 flex flex-col items-center justify-center text-white">
              <span className="text-lg font-black leading-none">24/7</span>
              <span className="text-[8px] font-bold uppercase tracking-widest mt-1">Học tập</span>
           </div>
        </div>
      </div>

      <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-[24px] self-start">
        <button
          onClick={() => setViewMode('library')}
          className={cn(
            "px-8 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2",
            viewMode === 'library' ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
          )}
        >
          <Bookmark className="w-4 h-4" />
          Kho sách
        </button>
        <button
          onClick={() => setViewMode('rankings')}
          className={cn(
            "px-8 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2",
            viewMode === 'rankings' ? "bg-white text-amber-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
          )}
        >
          <Trophy className="w-4 h-4" />
          BXH & Xu hướng
        </button>
      </div>

      <AnimatePresence mode="wait">
        {viewMode === 'library' ? (
          <motion.div
            key="library"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            className="space-y-8"
          >
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="flex-1">
          <h3 className="text-xl font-bold text-blue-950 tracking-tight flex items-center gap-2">
            <span className="w-2 h-8 bg-blue-600 rounded-full" />
            Tất cả danh mục công khai
          </h3>
          <p className="text-slate-500 font-medium ml-4">Tìm thấy {books.length} kết quả phù hợp cho bạn.</p>
        </div>
        
        <div className="flex flex-col sm:flex-row gap-3">
          {(profile?.role === 'admin' || profile?.role === 'superadmin') && (
            <>
              <label className={cn(
                "flex items-center gap-2 px-6 py-4 bg-emerald-50 text-emerald-700 rounded-2xl font-bold cursor-pointer hover:bg-emerald-100 transition-all shadow-sm border border-emerald-100 shrink-0",
                isImporting && "opacity-50 cursor-not-allowed"
              )}>
                {isImporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileSpreadsheet className="w-5 h-5" />}
                <span>{isImporting ? 'Đang xử lý...' : 'Nhập Excel'}</span>
                <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleExcelImport} disabled={isImporting} />
              </label>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  setIsModalOpen(true);
                  setTimeout(() => {
                    const input = document.getElementById('ai-camera-input');
                    if (input) input.click();
                  }, 300);
                }}
                className="flex items-center gap-2 px-6 py-4 bg-yellow-500 text-white rounded-2xl font-bold shadow-xl shadow-yellow-100 hover:bg-yellow-600 transition-all shrink-0"
              >
                <Camera className="w-5 h-5" /> Quét sách (AI)
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => setIsModalOpen(true)}
                className="flex items-center gap-2 px-6 py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all font-sans shrink-0"
              >
                <Plus className="w-5 h-5" /> Thêm sách mới
              </motion.button>
            </>
          )}

          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={startBorrowScanning}
            className="flex items-center gap-2 px-6 py-4 bg-indigo-600 text-white rounded-2xl font-bold shadow-xl shadow-indigo-100 hover:bg-indigo-700 transition-all shrink-0"
          >
            <QrCode className="w-5 h-5" /> Quét mã mượn sách
          </motion.button>
        </div>
      </div>

      <div className="space-y-6">
        <div className="bg-white p-6 md:p-8 rounded-[40px] border border-slate-100 shadow-sm space-y-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <h3 className="text-xl font-bold text-blue-950 tracking-tight flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-500 fill-indigo-100" />
                Bộ tìm kiếm & Gợi ý học liệu thông minh
              </h3>
              <p className="text-xs text-slate-400">Chọn nhanh bộ lọc, sắp xếp theo độ phổ biến hoặc đặt câu hỏi tự nhiên để Thủ thư AI hỗ trợ bạn!</p>
            </div>
            
            <button 
              onClick={() => {
                setFilterCategory('all');
                setFilterSubCategory('all');
                setFilterAvailability('all');
                setFilterPublishYear('all');
                setFilterType('all');
                setFilterAgeGroup('all');
                setFilterRating('all');
                setFilterAuthor('');
                setFilterISBN('');
                setFilterLocation('');
                setFilterStatus('all');
                setFilterWishlist(false);
                setSearchTerm('');
                setSortBy('newest');
                setAiSearchResult(null);
                setShowAiResultPane(false);
              }}
              className="text-[10px] font-black text-rose-500 hover:text-rose-600 uppercase tracking-widest px-4 py-2 bg-rose-50 hover:bg-rose-100 rounded-xl transition-all cursor-pointer"
            >
              Đặt lại bộ lọc
            </button>
          </div>

          {/* Core Search Bar Input */}
          <div className="flex flex-col lg:flex-row gap-3">
            <div className="flex-1 flex gap-2">
              <button 
                onClick={() => setFilterWishlist(!filterWishlist)}
                className={cn(
                  "p-4 rounded-2xl transition-all border shrink-0 cursor-pointer",
                  filterWishlist 
                    ? "bg-rose-500 text-white border-rose-400 shadow-lg shadow-rose-100" 
                    : "bg-slate-50 text-slate-400 border-slate-100 hover:bg-slate-100 hover:text-rose-500"
                )}
                title={filterWishlist ? "Đang xem danh mục theo dõi" : "Xem danh mục theo dõi"}
              >
                <Bookmark className={cn("w-5 h-5", filterWishlist && "fill-current")} />
              </button>

              <div className="flex-1 relative group">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-indigo-600 transition-colors" />
                <input 
                  type="text" 
                  placeholder="Nhập tên sách, tác giả, chủ đề nghiên cứu hoặc câu hỏi tự nhiên..."
                  className="w-full pl-12 pr-12 py-4 bg-slate-50 border-transparent rounded-2xl text-sm font-semibold focus:bg-white focus:ring-4 focus:ring-indigo-100/50 transition-all outline-none"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAiSearch();
                  }}
                />
                {searchTerm && (
                  <button 
                    onClick={() => setSearchTerm('')}
                    className="absolute right-4 top-1/2 -translate-y-1/2 p-1.5 hover:bg-slate-200 rounded-full transition-colors"
                  >
                    <X className="w-4 h-4 text-slate-400" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleAiSearch}
                disabled={isAiSearching}
                className="flex-1 lg:flex-initial flex items-center justify-center gap-2 px-6 py-4 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-bold rounded-2xl shadow-md shadow-indigo-500/10 cursor-pointer transition-all disabled:opacity-50"
              >
                {isAiSearching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Đang phân tích...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-amber-200 fill-amber-200" />
                    Hỏi Thủ thư AI
                  </>
                )}
              </button>

              <button 
                onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
                className={cn(
                  "flex items-center justify-center gap-2 px-5 py-4 rounded-2xl text-xs font-bold transition-all cursor-pointer border",
                  isAdvancedOpen ? "bg-slate-800 text-white border-slate-800" : "bg-slate-50 text-slate-600 border-slate-200/80 hover:bg-slate-100"
                )}
              >
                <Filter className="w-4 h-4" />
                <span>Chi tiết</span>
                {isAdvancedOpen ? <ChevronDown className="w-4 h-4 rotate-180 transition-transform" /> : <ChevronDown className="w-4 h-4 transition-transform" />}
              </button>
            </div>
          </div>

          {/* Three pillars Filter Dashboard */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 pt-2">
            
            {/* Thể loại */}
            <div className="xl:col-span-5 space-y-2">
              <label className="block text-[11px] font-black text-slate-400 uppercase tracking-wider">
                📚 Lọc Theo Thể Loại:
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                {[
                  { id: 'all', label: 'Tất cả thể loại' },
                  ...categories.map(c => ({ id: c, label: c }))
                ].map((item) => {
                  const isActive = filterCategory === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setFilterCategory(item.id)}
                      className={cn(
                        "px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer",
                        isActive
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-500/10"
                          : "bg-slate-50 text-slate-600 border-slate-200/80 hover:bg-slate-100 hover:text-slate-800"
                      )}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Độ tuổi */}
            <div className="xl:col-span-4 space-y-2">
              <label className="block text-[11px] font-black text-slate-400 uppercase tracking-wider">
                🎯 Độ Tuổi Đọc Sách:
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'all', label: 'Mọi tuổi', color: 'indigo' },
                  { id: 'Mầm non', label: 'Mầm non', color: 'pink' },
                  { id: 'Tiểu học', label: 'Tiểu học', color: 'emerald' },
                  { id: 'Trung học cơ sở', label: 'THCS', color: 'cyan' },
                  { id: 'Trung học phổ thông', label: 'THPT', color: 'blue' }
                ].slice(0, 5).map((group) => {
                  const isActive = filterAgeGroup === group.id;
                  return (
                    <button
                      key={group.id}
                      onClick={() => setFilterAgeGroup(group.id)}
                      className={cn(
                        "px-2 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer whitespace-nowrap text-center",
                        isActive
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-500/10"
                          : "bg-slate-50 text-slate-600 border-slate-200/80 hover:bg-slate-100 hover:text-indigo-600"
                      )}
                    >
                      {group.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-1.5">
                {[
                  { id: 'Trung học cơ sở', label: 'Lứa THCS (Cấp 2)', color: 'cyan' },
                  { id: 'Trung học phổ thông', label: 'Lứa THPT (Cấp 3)', color: 'blue' }
                ].map((group) => {
                  const isActive = filterAgeGroup === group.id;
                  return (
                    <button
                      key={group.id}
                      onClick={() => setFilterAgeGroup(group.id)}
                      className={cn(
                        "flex-1 px-2 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer",
                        isActive
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-slate-50/50 text-slate-500 border-slate-200/50 hover:bg-slate-100"
                      )}
                    >
                      {group.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Độ phổ biến */}
            <div className="xl:col-span-3 space-y-2">
              <label className="block text-[11px] font-black text-slate-400 uppercase tracking-wider">
                🔥 Sắp xếp & Thứ hạng:
              </label>
              <div className="flex flex-col gap-1.5">
                {[
                  { id: 'popularity', label: '🔥 Lượt mượn nhiều (Phổ biến)', icon: TrendingUp },
                  { id: 'rating', label: '⭐ Đánh giá tốt nhất', icon: Star },
                  { id: 'newest', label: '🆕 Sách nhập kho mới', icon: Bookmark }
                ].map((opt) => {
                  const isActive = sortBy === opt.id;
                  const IconComp = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => setSortBy(opt.id)}
                      className={cn(
                        "w-full px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-between text-left",
                        isActive
                          ? "bg-blue-50 text-blue-700 border-blue-200 font-extrabold shadow-sm"
                          : "bg-slate-50 text-slate-600 border-slate-200/80 hover:bg-slate-100"
                      )}
                    >
                      <span>{opt.label}</span>
                      <IconComp className="w-3.5 h-3.5 opacity-70" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* AI intelligent response container */}
        <AnimatePresence>
          {showAiResultPane && (
            <motion.div
              initial={{ opacity: 0, y: -15, height: 0 }}
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0, y: -15, height: 0 }}
              className="bg-gradient-to-br from-indigo-950 to-slate-900 border border-indigo-900 text-white p-6 md:p-8 rounded-[36px] shadow-xl relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-44 h-44 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
              <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-5">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-indigo-500/25 rounded-2xl border border-indigo-400/20 text-indigo-300">
                    <Sparkles className="w-5 h-5 text-indigo-400 fill-indigo-400/20" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-white text-base tracking-tight">Kệ Sách Tư Vấn Học Tập - Thủ Thư AI</h4>
                    <p className="text-[11px] text-indigo-300 font-medium">Phân tích ngữ nghĩa thông minh theo từ khóa mượn đọc</p>
                  </div>
                </div>
                <button 
                  onClick={() => {
                    setShowAiResultPane(false);
                    setAiSearchResult(null);
                  }}
                  className="p-1.5 bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white rounded-full transition-all cursor-pointer border border-white/5"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isAiSearching ? (
                <div className="flex flex-col items-center justify-center py-12 gap-3">
                  <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
                  <p className="text-xs text-indigo-200 font-mono italic animate-pulse">
                    Cô thủ thư AI đang đọc qua hàng ngàn đầu sách học liệu để mang về đề xuất phù hợp nhất...
                  </p>
                </div>
              ) : aiSearchResult ? (
                <div className="space-y-6">
                  {aiSearchResult.message && (
                    <div className="p-4 bg-indigo-950/50 rounded-2xl border border-indigo-500/25 text-xs md:text-sm text-indigo-100 leading-relaxed italic relative">
                      <span className="absolute -top-3 left-4 px-2 py-0.5 bg-indigo-900 text-[9px] uppercase font-black tracking-widest text-indigo-300 rounded border border-indigo-800">
                        Lời nhắn từ cô thủ thư
                      </span>
                      "{aiSearchResult.message}"
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {aiSearchResult.suggestions && aiSearchResult.suggestions.length > 0 ? (
                      aiSearchResult.suggestions.map((item: any, idx: number) => {
                        const matchedBook = books?.find(
                          (b) => b.id === item.id || 
                                 b.title.toLowerCase() === item.title.toLowerCase() || 
                                 b.title.toLowerCase().includes(item.title.toLowerCase())
                        );

                        return (
                          <div 
                            key={idx} 
                            className="bg-white/5 border border-white/10 hover:border-indigo-400/30 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all hover:bg-white/[0.08]"
                          >
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex px-2 py-0.5 bg-indigo-500/20 text-indigo-300 text-[9px] font-black uppercase tracking-wider rounded border border-indigo-500/30">
                                  Hạng #{idx + 1}
                                </span>
                                {matchedBook ? (
                                  <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Sẵn sàng cho mượn
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-amber-400 font-bold">
                                    Gợi ý tham khảo
                                  </span>
                                )}
                              </div>
                              <h5 className="font-extrabold text-sm text-white line-clamp-1">{item.title}</h5>
                              <p className="text-[11px] text-indigo-200 font-medium font-mono">Tác giả: {item.author || 'Chưa cập nhật'}</p>
                              <p className="text-xs text-slate-300 leading-relaxed italic">"{item.explanation}"</p>
                            </div>

                            <div className="pt-3 border-t border-white/5 flex items-center justify-between">
                              {matchedBook ? (
                                <button
                                  onClick={() => setSelectedBook(matchedBook)}
                                  className="px-4 py-2 bg-white text-slate-950 font-black text-[10px] uppercase tracking-wider rounded-xl hover:bg-slate-100 transition-all cursor-pointer shadow-md shadow-black/10"
                                >
                                  Mở Chi Tiết Sách
                                </button>
                              ) : (
                                <button
                                  onClick={() => {
                                    alert(`Cuốn sách "${item.title}" hiện chưa được nhập về thư viện trường. Đề xuất mua đã được gửi lên hệ thống học liệu tự chọn!`);
                                  }}
                                  className="px-3 py-1.5 bg-indigo-950 border border-indigo-800 text-indigo-200 rounded-xl text-[9px] uppercase font-bold hover:bg-indigo-900 transition-all cursor-pointer"
                                >
                                  Đề xuất nhà trường mua thêm
                                </button>
                              )}

                              {matchedBook?.category && (
                                <span className="px-2 py-0.5 bg-indigo-500/10 text-indigo-300 text-[10px] font-bold rounded">
                                  {matchedBook.category}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="col-span-2 py-4 text-center text-xs text-slate-400">
                        Chưa tìm thấy sách tương quan tuyệt đối từ thư viện này. Hãy thử câu hỏi chung chung hơn nhé!
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 text-sm text-slate-400">
                  Lỗi nạp gợi ý từ AI. Hãy nhắn trực tiếp cho hệ thống nhé!
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Active Filters Display */}
        {(filterCategory !== 'all' || filterSubCategory !== 'all' || filterAvailability !== 'all' || filterPublishYear !== 'all' || filterType !== 'all' || filterAgeGroup !== 'all' || filterRating !== 'all' || filterAuthor || filterISBN || filterLocation || filterStatus !== 'all' || filterWishlist) && (
          <div className="flex flex-wrap items-center gap-2 px-2">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-2">Đang lọc:</span>
            
            {filterWishlist && (
              <FilterTag label="Đang theo dõi" onRemove={() => setFilterWishlist(false)} />
            )}
            {filterCategory !== 'all' && (
              <FilterTag label={`Thể loại: ${filterCategory}`} onRemove={() => setFilterCategory('all')} />
            )}
            {filterSubCategory !== 'all' && (
              <FilterTag label={`Nhóm: ${filterSubCategory}`} onRemove={() => setFilterSubCategory('all')} />
            )}
            {filterAvailability !== 'all' && (
              <FilterTag label={`Trạng thái: ${filterAvailability === 'available' ? 'Còn sách' : 'Hết sách'}`} onRemove={() => setFilterAvailability('all')} />
            )}
            {filterPublishYear !== 'all' && (
              <FilterTag label={`Năm: ${filterPublishYear}`} onRemove={() => setFilterPublishYear('all')} />
            )}
            {filterType !== 'all' && (
              <FilterTag label={`Dạng: ${filterType === 'paper' ? 'Sách giấy' : 'Sách số'}`} onRemove={() => setFilterType('all')} />
            )}
            {filterAgeGroup !== 'all' && (
              <FilterTag label={`Độ tuổi: ${filterAgeGroup}`} onRemove={() => setFilterAgeGroup('all')} />
            )}
            {filterRating !== 'all' && (
              <FilterTag label={`Đánh giá: ${filterRating}+ ⭐`} onRemove={() => setFilterRating('all')} />
            )}
            {filterAuthor && (
              <FilterTag label={`Tác giả: ${filterAuthor}`} onRemove={() => setFilterAuthor('')} />
            )}
            {filterISBN && (
              <FilterTag label={`ISBN: ${filterISBN}`} onRemove={() => setFilterISBN('')} />
            )}
            {filterLocation && (
              <FilterTag label={`Vị trí: ${filterLocation}`} onRemove={() => setFilterLocation('')} />
            )}
            {filterStatus !== 'all' && (
              <FilterTag label={`Trạng thái: ${filterStatus}`} onRemove={() => setFilterStatus('all')} />
            )}

            <button 
              onClick={() => {
                setFilterCategory('all');
                setFilterSubCategory('all');
                setFilterAvailability('all');
                setFilterPublishYear('all');
                setFilterType('all');
                setFilterAgeGroup('all');
                setFilterRating('all');
                setFilterAuthor('');
                setFilterISBN('');
                setFilterLocation('');
                setFilterStatus('all');
                setFilterWishlist(false);
                setSearchTerm('');
              }}
              className="text-[10px] font-black text-rose-500 hover:text-rose-600 uppercase tracking-widest px-3 py-1 bg-rose-50 rounded-full transition-colors"
            >
              Xóa tất cả
            </button>
          </div>
        )}
      </div>

      <AnimatePresence>
        {isAdvancedOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0, marginTop: 0 }}
            animate={{ height: 'auto', opacity: 1, marginTop: 0 }}
            exit={{ height: 0, opacity: 0, marginTop: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-xl shadow-blue-900/5 relative group mb-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
                <FilterSelect 
                  label="Thể loại chính" 
                  value={filterCategory} 
                  onChange={setFilterCategory} 
                  options={['all', ...categories]} 
                  icon={Bookmark}
                />
                
                <FilterSelect 
                  label="Nhóm sách" 
                  value={filterSubCategory} 
                  onChange={setFilterSubCategory} 
                  options={['all', ...subCategories]} 
                  icon={GraduationCap}
                />

                <FilterSelect 
                  label="Dạng sách" 
                  value={filterType} 
                  onChange={setFilterType} 
                  options={['all', 'paper', 'digital']} 
                  labels={{ 'all': 'Tất cả dạng', 'paper': 'Sách giấy', 'digital': 'E-Book / Số' }}
                  icon={Globe}
                />

                <FilterSelect 
                  label="Sẵn có" 
                  value={filterAvailability} 
                  onChange={setFilterAvailability} 
                  options={['all', 'available', 'unavailable']} 
                  labels={{ 'all': 'Trạng thái', 'available': 'Còn sách', 'unavailable': 'Hết sách' }}
                />

                <FilterSelect 
                  label="Năm xuất bản" 
                  value={filterPublishYear} 
                  onChange={setFilterPublishYear} 
                  options={['all', ...publishYears]} 
                />

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 flex items-center gap-1.5">
                    <Star className="w-3 h-3" /> Đánh giá tối thiểu
                  </label>
                  <div className="relative group">
                    <select
                      value={filterRating}
                      onChange={(e) => setFilterRating(e.target.value)}
                      className="w-full pl-6 pr-10 py-4 bg-slate-50 border-transparent rounded-[20px] text-sm font-bold focus:bg-white focus:ring-4 focus:ring-yellow-50 transition-all outline-none appearance-none cursor-pointer"
                    >
                      <option value="all">Mọi đánh giá</option>
                      <option value="5">⭐⭐⭐⭐⭐ (5.0)</option>
                      <option value="4">⭐⭐⭐⭐ (4.0+)</option>
                      <option value="3">⭐⭐⭐ (3.0+)</option>
                      <option value="2">⭐⭐ (2.0+)</option>
                      <option value="1">⭐ (1.0+)</option>
                    </select>
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Tác giả</label>
                  <input 
                    type="text"
                    value={filterAuthor}
                    onChange={(e) => setFilterAuthor(e.target.value)}
                    placeholder="Tên tác giả..."
                    className="w-full px-6 py-4 bg-slate-50 border-transparent rounded-[20px] text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-50 transition-all outline-none"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Mã ISBN</label>
                  <input 
                    type="text"
                    value={filterISBN}
                    onChange={(e) => setFilterISBN(e.target.value)}
                    placeholder="ISBN-10 hoặc 13..."
                    className="w-full px-6 py-4 bg-slate-50 border-transparent rounded-[20px] text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-50 transition-all outline-none"
                  />
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex flex-wrap items-center gap-3 bg-white p-4 rounded-[40px] border border-slate-100 shadow-sm overflow-x-auto no-scrollbar">
        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-4 border-r border-slate-100 mr-2 shrink-0">Độ tuổi:</span>
        {[
          { id: 'all', label: 'Tất cả', color: 'bg-slate-100 text-slate-600' },
          { id: 'Mầm non', label: 'Mầm non', color: 'bg-pink-100 text-pink-600' },
          { id: 'Tiểu học', label: 'Tiểu học', color: 'bg-emerald-100 text-emerald-600' },
          { id: 'Trung học cơ sở', label: 'THCS', color: 'bg-blue-100 text-blue-600' },
          { id: 'Trung học phổ thông', label: 'THPT', color: 'bg-indigo-100 text-indigo-600' },
        ].map(group => (
          <button
            key={group.id}
            onClick={() => setFilterAgeGroup(group.id)}
            className={cn(
              "px-6 py-2 rounded-2xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap",
              filterAgeGroup === group.id 
                ? `${group.color} ring-4 ring-offset-2 ring-opacity-20 ${group.id === 'all' ? 'ring-slate-400' : group.id === 'Mầm non' ? 'ring-pink-400' : group.id === 'Tiểu học' ? 'ring-emerald-400' : group.id === 'Trung học cơ sở' ? 'ring-blue-400' : 'ring-indigo-400'}`
                : "bg-slate-50 text-slate-400 hover:bg-slate-100"
            )}
          >
            {group.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {sortedBooks.map((book) => {
            const popularityRank = rankByBorrow.findIndex(b => b.id === book.id) + 1;
            const ratingRank = rankByRating.findIndex(b => b.id === book.id) + 1;
            const displayRank = sortBy === 'popularity' ? popularityRank : (sortBy === 'rating' ? ratingRank : undefined);
            
            return (
              <div key={book.id} className="relative group/card">
                <BookCard 
                  book={book} 
                  onClick={(book) => setSelectedBook(book)} 
                  borrowCount={borrowCounts[book.id] || 0}
                  rank={displayRank}
                />
                {(profile?.role === 'admin' || profile?.role === 'superadmin') && (
                  <button 
                    onClick={() => handleDeleteBook(book.id)}
                    className="absolute top-2 left-2 p-2 bg-red-500 text-white rounded-xl opacity-0 group-hover/card:opacity-100 transition-opacity shadow-lg hover:bg-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
          {sortedBooks.length === 0 && (
            <div className="col-span-full py-20 text-center bg-white border border-dashed border-slate-200 rounded-[40px]">
              <div className="w-20 h-20 bg-slate-50 rounded-3xl flex items-center justify-center mx-auto mb-6 text-slate-300">
                <Search className="w-10 h-10" />
              </div>
              <h4 className="text-xl font-bold text-slate-900 mb-2">Không tìm thấy sách nào</h4>
              <p className="text-slate-500 max-w-xs mx-auto font-medium leading-relaxed italic">Hãy thử đổi từ khóa tìm kiếm hoặc đăng ký thêm sách mới.</p>
            </div>
          )}
        </div>
      )}
    </motion.div>
  ) : (
          <motion.div
            key="rankings"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="space-y-12"
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
              <section>
                <div className="flex items-center gap-3 mb-8">
                  <div className="p-3 bg-blue-100 text-blue-600 rounded-2xl shadow-sm shadow-blue-100">
                    <TrendingUp className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-2xl font-black text-blue-950 uppercase tracking-tight">Thịnh hành nhất</h3>
                    <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">Dựa trên tổng lượt mượn thực tế</p>
                  </div>
                </div>
                <div className="space-y-4">
                  {rankByBorrow.slice(0, 5).map((book, idx) => (
                    <motion.div
                      key={book.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.1 }}
                      onClick={() => setSelectedBook(book)}
                      className="group flex items-center gap-6 p-4 bg-white border border-slate-100 rounded-[32px] hover:shadow-xl hover:shadow-blue-900/5 transition-all cursor-pointer overflow-hidden relative"
                    >
                      <div className={cn(
                        "w-12 h-12 flex items-center justify-center rounded-2xl font-black text-lg shadow-sm border shrink-0",
                        idx === 0 ? "bg-yellow-500 text-white border-yellow-400 shadow-yellow-100 rotate-3" : 
                        idx === 1 ? "bg-slate-100 text-slate-500 border-slate-200" :
                        idx === 2 ? "bg-amber-100 text-amber-700 border-amber-200" : "bg-slate-50 text-slate-400 border-slate-100"
                      )}>
                        #{idx + 1}
                      </div>
                      <img src={book.coverUrl || `https://ui-avatars.com/api/?name=${book.title}&background=random`} className="w-16 h-20 object-cover rounded-xl shadow-md group-hover:scale-105 transition-transform" />
                      <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-slate-800 line-clamp-1">{book.title}</h4>
                        <p className="text-xs text-slate-400 font-medium">{book.author}</p>
                        <div className="flex items-center gap-2 mt-2">
                           <span className="px-2 py-0.5 bg-blue-50 text-blue-600 rounded-lg text-[9px] font-black uppercase tracking-widest">
                             {borrowCounts[book.id] || 0} lượt mượn
                           </span>
                        </div>
                      </div>
                      <div className="absolute top-1/2 -translate-y-1/2 right-4 opacity-0 group-hover:opacity-100 group-hover:translate-x-0 translate-x-4 transition-all">
                        <div className="w-10 h-10 bg-blue-600 text-white rounded-full flex items-center justify-center shadow-lg shadow-blue-100">
                          <Eye className="w-5 h-5" />
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </section>

              <section>
                <div className="flex items-center gap-3 mb-8">
                  <div className="p-3 bg-amber-100 text-amber-600 rounded-2xl shadow-sm shadow-amber-100">
                    <Star className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-2xl font-black text-amber-950 uppercase tracking-tight">Được yêu thích nhất</h3>
                    <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">Dựa trên điểm cộng đồng đánh giá</p>
                  </div>
                </div>
                <div className="space-y-4">
                  {rankByRating.filter(b => b.totalRatings && b.totalRatings > 0).slice(0, 5).map((book, idx) => (
                    <motion.div
                      key={book.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.1 }}
                      onClick={() => setSelectedBook(book)}
                      className="group flex items-center gap-6 p-4 bg-white border border-slate-100 rounded-[32px] hover:shadow-xl hover:shadow-amber-900/5 transition-all cursor-pointer overflow-hidden relative"
                    >
                      <div className={cn(
                        "w-12 h-12 flex items-center justify-center rounded-2xl font-black text-lg shadow-sm border shrink-0",
                        idx === 0 ? "bg-amber-500 text-white border-amber-400 shadow-amber-100 rotate-[-3deg]" : 
                        idx === 1 ? "bg-slate-100 text-slate-500 border-slate-200" :
                        idx === 2 ? "bg-amber-100 text-amber-700 border-amber-200" : "bg-slate-50 text-slate-400 border-slate-100"
                      )}>
                        #{idx + 1}
                      </div>
                      <img src={book.coverUrl || `https://ui-avatars.com/api/?name=${book.title}&background=random`} className="w-16 h-20 object-cover rounded-xl shadow-md group-hover:scale-105 transition-transform" />
                      <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-slate-800 line-clamp-1">{book.title}</h4>
                        <p className="text-xs text-slate-400 font-medium">{book.author}</p>
                        <div className="flex items-center gap-2 mt-2">
                           <div className="flex items-center gap-1 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-100">
                             <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                             <span className="text-[10px] font-black text-amber-700">{book.averageRating?.toFixed(1)}</span>
                           </div>
                           <span className="text-[9px] font-bold text-slate-400">({book.totalRatings} lượt bầu chọn)</span>
                        </div>
                      </div>
                      <div className="absolute top-1/2 -translate-y-1/2 right-4 opacity-0 group-hover:opacity-100 group-hover:translate-x-0 translate-x-4 transition-all">
                        <div className="w-10 h-10 bg-amber-600 text-white rounded-full flex items-center justify-center shadow-lg shadow-amber-100">
                          <Eye className="w-5 h-5" />
                        </div>
                      </div>
                    </motion.div>
                  ))}
                  {rankByRating.filter(b => b.totalRatings && b.totalRatings > 0).length === 0 && (
                    <div className="p-12 text-center bg-slate-50 border border-dashed border-slate-200 rounded-[40px]">
                      <p className="text-slate-400 text-sm font-medium">Chưa có đánh giá nào từ cộng đồng.</p>
                    </div>
                  )}
                </div>
              </section>
            </div>
            
            <div className="bg-slate-900 rounded-[48px] p-10 relative overflow-hidden">
               <div className="absolute top-0 right-0 w-64 h-64 bg-blue-600/20 blur-[120px] rounded-full" />
               <div className="absolute bottom-0 left-0 w-64 h-64 bg-amber-600/10 blur-[120px] rounded-full" />
               
               <div className="relative z-10 flex flex-col md:flex-row items-center gap-8 justify-between">
                  <div className="max-w-xl">
                    <h3 className="text-3xl font-black text-white mb-4 tracking-tight leading-tight">Bạn đã sẵn sàng cùng thi đua đọc sách chưa?</h3>
                    <p className="text-slate-300 font-medium">Mỗi lượt mượn và đánh giá của bạn không chỉ giúp thư viện hoàn thiện hơn mà còn giúp những người bạn khác tìm thấy những cuốn sách hay!</p>
                  </div>
                  <motion.button 
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setViewMode('library')}
                    className="px-10 py-5 bg-white text-slate-900 rounded-[28px] font-black uppercase tracking-widest flex items-center gap-3 shadow-2xl hover:bg-blue-50 transition-all shrink-0"
                  >
                    Mượn ngay thôi <TrendingUp className="w-5 h-5 text-blue-600" />
                  </motion.button>
               </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal for book details */}
      <BookDetailModal 
        book={selectedBook} 
        onClose={() => setSelectedBook(null)} 
        profile={profile} 
        borrowCount={selectedBook ? (borrowCounts[selectedBook.id] || 0) : 0}
        rank={selectedBook ? (rankByBorrow.findIndex(b => b.id === selectedBook.id) + 1) : undefined}
      />

      {/* Modal for adding books */}
      <AnimatePresence>
        {isBorrowScanning && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsBorrowScanning(false)}
              className="absolute inset-0 bg-blue-950/40 backdrop-blur-sm" 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl p-8"
            >
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-2xl font-black text-blue-950 tracking-tight">Quét Mã QR Mượn Sách</h3>
                  <p className="text-slate-500 font-bold">Hướng camera về phía mã QR của sách</p>
                </div>
                <button 
                  onClick={() => setIsBorrowScanning(false)}
                  className="p-3 hover:bg-slate-100 rounded-2xl transition-colors"
                >
                  <X className="w-6 h-6 text-slate-400" />
                </button>
              </div>
              
              <div id="borrow-reader" className="w-full rounded-[32px] overflow-hidden border-4 border-indigo-100 bg-slate-50 min-h-[300px]"></div>
              
              <div className="mt-8 p-6 bg-indigo-50 rounded-3xl border border-indigo-100 flex items-start gap-4">
                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm shrink-0">
                  <QrCode className="w-5 h-5 text-indigo-600" />
                </div>
                <div className="text-sm font-bold text-indigo-950 leading-relaxed italic">
                  "Hệ thống sẽ tự động nhận diện sách và đưa bạn đến trang xác nhận mượn nhanh."
                </div>
              </div>
            </motion.div>
          </div>
        )}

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
              className="relative w-full max-w-3xl bg-white rounded-[40px] shadow-2xl overflow-hidden"
            >
              <div className="p-8 border-b border-slate-100 flex items-center justify-between bg-white sticky top-0 z-10">
                <div>
                  <h3 className="text-2xl font-black text-blue-950 tracking-tight">Thêm Sách Mới</h3>
                  <div className="flex items-center gap-4 mt-4 overflow-x-auto pb-2 no-scrollbar">
                    {(['manual', 'ai', 'excel', 'search'] as const).map(tab => (
                      <button 
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        className={cn(
                          "px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all",
                          activeTab === tab ? "bg-blue-600 text-white shadow-lg shadow-blue-100" : "bg-slate-50 text-slate-500 hover:bg-slate-100"
                        )}
                      >
                        {tab === 'manual' && 'Gõ tay'}
                        {tab === 'ai' && 'Quét AI'}
                        {tab === 'excel' && 'Nhập Excel'}
                        {tab === 'search' && 'Tìm Online / Barcode'}
                      </button>
                    ))}
                  </div>
                </div>
                <button 
                  onClick={() => setIsModalOpen(false)}
                  className="p-3 hover:bg-slate-100 rounded-2xl transition-colors text-slate-400 self-start"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="p-8 max-h-[80vh] overflow-y-auto scrollbar-hide">
                {activeTab === 'ai' && (
                  <div className="flex flex-col items-center gap-6 py-10 bg-yellow-50 rounded-[32px] border border-yellow-100 mb-8">
                    <div className="w-20 h-20 bg-yellow-400 text-white rounded-3xl flex items-center justify-center shadow-xl shadow-yellow-100">
                      <Camera className="w-10 h-10" />
                    </div>
                    <div className="text-center max-w-xs px-4">
                      <h4 className="font-bold text-yellow-800 text-lg">Nhận diện bằng AI</h4>
                      <p className="text-sm text-yellow-700/80 mt-2">Chụp ảnh bìa sách để AI tự động điền các trường chính.</p>
                    </div>
                    <label className="px-8 py-4 bg-yellow-500 text-white rounded-2xl font-bold cursor-pointer hover:bg-yellow-600 transition-all flex items-center gap-2 shadow-lg shadow-yellow-100">
                      {isAiLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Plus className="w-5 h-5" />}
                      <span>{isAiLoading ? 'Đang phân tích...' : 'Chọn hoặc Chụp ảnh'}</span>
                      <input 
                        type="file" 
                        className="hidden" 
                        accept="image/*" 
                        capture="environment"
                        onChange={(e) => {
                          handleFileUpload(e);
                          setActiveTab('manual');
                        }} 
                      />
                    </label>
                  </div>
                )}

                {activeTab === 'excel' && (
                  <div className="flex flex-col items-center gap-6 py-10 bg-emerald-50 rounded-[32px] border border-emerald-100 mb-8">
                    <div className="w-20 h-20 bg-emerald-500 text-white rounded-3xl flex items-center justify-center shadow-xl shadow-emerald-100">
                      <FileSpreadsheet className="w-10 h-10" />
                    </div>
                    <div className="text-center max-w-xs px-4">
                      <h4 className="font-bold text-emerald-800 text-lg">Nhập nhanh từ Excel</h4>
                      <p className="text-sm text-emerald-700/80 mt-2">Tải lên file Excel để nhập hàng loạt sách vào kho.</p>
                      <button 
                        onClick={() => {
                          const wb = XLSX.utils.book_new();
                          const ws = XLSX.utils.json_to_sheet([{
                            title: 'Tên sách',
                            author: 'Tác giả',
                            category: 'Thể loại',
                            isbn: 'ISBN',
                            quantity: 1,
                            location: 'Vị trí',
                            publisher: 'NXB',
                            publishYear: '2024',
                            ageGroup: 'Tất cả'
                          }]);
                          XLSX.utils.book_append_sheet(wb, ws, "Mẫu nhập sách");
                          XLSX.writeFile(wb, "Mau_nhap_sach_thu_vien.xlsx");
                        }}
                        className="text-xs font-bold text-emerald-600 hover:underline mt-4 inline-block"
                      >
                        Tải file mẫu tại đây
                      </button>
                    </div>
                    <label className="px-8 py-4 bg-emerald-600 text-white rounded-2xl font-bold cursor-pointer hover:bg-emerald-700 transition-all flex items-center gap-2 shadow-lg shadow-emerald-100">
                      {isImporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileSpreadsheet className="w-5 h-5" />}
                      <span>{isImporting ? 'Đang nhập...' : 'Chọn file Excel'}</span>
                      <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleExcelImport} />
                    </label>
                  </div>
                )}

                {activeTab === 'search' && (
                  <div className="space-y-6 mb-8">
                    <div className="flex gap-2">
                       <input 
                         type="text"
                         value={searchQuery}
                         onChange={(e) => setSearchQuery(e.target.value)}
                         placeholder="Nhập tên sách hoặc quét mã vạch..."
                         className="flex-1 px-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-800 focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                         onKeyDown={(e) => e.key === 'Enter' && searchGoogleBooks(searchQuery)}
                       />
                       <button 
                         onClick={() => searchGoogleBooks(searchQuery)}
                         disabled={isSearching}
                         className="px-6 bg-blue-600 text-white rounded-2xl font-bold hover:bg-blue-700 transition-all flex items-center justify-center"
                       >
                         {isSearching ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}
                       </button>
                       <button 
                         onClick={startScanning}
                         className="px-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                         title="Quét mã vạch"
                       >
                          <ScanLine className="w-5 h-5" />
                       </button>
                    </div>

                    {isScanning && (
                      <div className="bg-slate-900 rounded-[32px] overflow-hidden relative border-4 border-blue-500/30">
                         <div id="reader"></div>
                         <button 
                           onClick={() => {
                             setIsScanning(false);
                             // Need to clean up html5-qrcode instance if possible, but the clear() in callback handles it
                           }}
                           className="absolute top-4 right-4 bg-white/10 backdrop-blur text-white px-4 py-2 rounded-xl text-xs font-bold"
                         >
                            Hủy quét
                         </button>
                      </div>
                    )}

                    <div className="space-y-4">
                       {searchResults.map((item, i) => (
                         <div key={i} className="flex gap-4 p-4 bg-slate-50 rounded-3xl border border-slate-100 group hover:bg-white hover:shadow-xl hover:shadow-blue-900/5 transition-all">
                            <div className="w-16 h-24 bg-slate-200 rounded-lg overflow-hidden shrink-0 shadow-sm transition-transform group-hover:scale-105">
                               {item.volumeInfo.imageLinks?.thumbnail && (
                                 <img src={item.volumeInfo.imageLinks.thumbnail} className="w-full h-full object-cover" alt="" />
                               )}
                            </div>
                            <div className="flex-1 min-w-0">
                               <h5 className="font-bold text-slate-900 text-sm truncate">{item.volumeInfo.title}</h5>
                               <p className="text-xs text-slate-500 font-medium truncate">{item.volumeInfo.authors?.join(', ')}</p>
                               <p className="text-[10px] text-slate-400 mt-1 uppercase font-bold tracking-widest">{item.volumeInfo.publisher || 'N/A'}</p>
                               <button 
                                 onClick={() => fillFormFromGoogleBook(item)}
                                 className="mt-3 px-4 py-2 bg-blue-50 text-blue-600 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-600 hover:text-white transition-all flex items-center gap-1"
                               >
                                  Chọn cuốn này <Plus className="w-3 h-3" />
                               </button>
                            </div>
                         </div>
                       ))}
                       {searchResults.length === 0 && !isSearching && !isScanning && (
                         <div className="py-10 text-center text-slate-400 italic text-sm">
                           Nhập thông tin hoặc dùng mã vạch để tìm sách nhanh từ Google Books.
                         </div>
                       )}
                    </div>
                  </div>
                )}

                <form onSubmit={handleSaveBook} className={cn("space-y-6 font-medium", activeTab !== 'manual' && 'opacity-30 pointer-events-none')}>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Tên sách</label>
                      <input 
                        required
                        type="text" 
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                        value={formData.title}
                        onChange={e => setFormData({...formData, title: e.target.value})}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Tác giả</label>
                      <input 
                        type="text" 
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                        value={formData.author}
                        onChange={e => setFormData({...formData, author: e.target.value})}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Nhà xuất bản (NXB)</label>
                      <input 
                        type="text" 
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                        value={formData.publisher}
                        onChange={e => setFormData({...formData, publisher: e.target.value})}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Năm xuất bản</label>
                      <input 
                        type="text" 
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                        value={formData.publishYear}
                        onChange={e => setFormData({...formData, publishYear: e.target.value})}
                        placeholder="VD: 2024"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Thể loại</label>
                      <select 
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none"
                        value={formData.category}
                        onChange={e => setFormData({...formData, category: e.target.value as any})}
                      >
                        {categories.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Vị trí kệ</label>
                      <input 
                        type="text" 
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                        value={formData.location}
                        onChange={e => setFormData({...formData, location: e.target.value})}
                        placeholder="VD: Kệ A1-02"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Phân loại</label>
                        <select 
                          className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none"
                          value={formData.type}
                          onChange={e => setFormData({...formData, type: e.target.value as any})}
                        >
                          <option value="paper">Sách giấy</option>
                          <option value="digital">Sách số</option>
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Nhóm sách</label>
                        <select 
                          className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none"
                          value={formData.subCategory}
                          onChange={e => setFormData({...formData, subCategory: e.target.value as any})}
                        >
                          {subCategories.map(sc => (
                            <option key={sc} value={sc}>{sc === 'SGK' ? 'Sách giáo khoa' : sc === 'Tham khảo' ? 'Sách tham khảo' : sc}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Cấp học</label>
                        <select 
                          className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none"
                          value={formData.ageGroup}
                          onChange={e => setFormData({...formData, ageGroup: e.target.value as any})}
                        >
                          <option value="Tất cả">Tất cả</option>
                          <option value="Mầm non">Mầm non</option>
                          <option value="Tiểu học">Tiểu học</option>
                          <option value="Trung học cơ sở">Trung học cơ sở (THCS)</option>
                          <option value="Trung học phổ thông">Trung học phổ thông (THPT)</option>
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Số lượng</label>
                        <input 
                          type="number" 
                          min="1"
                          className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                          value={formData.quantity}
                          onChange={e => setFormData({...formData, quantity: parseInt(e.target.value) || 0})}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">ISBN</label>
                      <input 
                        type="text" 
                        className={cn(
                          "w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none",
                          formData.isbn && !isValidISBN(formData.isbn) && "border-red-300 focus:ring-red-100"
                        )}
                        value={formData.isbn}
                        onChange={e => setFormData({...formData, isbn: e.target.value})}
                        placeholder="10 hoặc 13 chữ số"
                      />
                      {formData.isbn && !isValidISBN(formData.isbn) && (
                        <p className="text-[10px] text-red-500 font-bold pl-1 italic">Định dạng ISBN không hợp lệ</p>
                      )}
                    </div>

                    <div className="space-y-2 md:col-span-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Mã đăng ký cá biệt (ĐKCB)</label>
                      <input 
                        type="text" 
                        placeholder="Nhập các mã cách nhau bằng dấu phẩy, hoặc để trống để tự sinh"
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                        value={formData.registrationCodes}
                        onChange={e => setFormData({...formData, registrationCodes: e.target.value})}
                      />
                      <p className="text-[10px] text-slate-400 font-medium italic pl-1">VD: TTN-00001, TTN-00002... (Bỏ trống để tự động sinh theo tiền tố thể loại)</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Mô tả sách</label>
                    <textarea 
                      rows={3}
                      className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none resize-none"
                      value={formData.description}
                      onChange={e => setFormData({...formData, description: e.target.value})}
                    />
                  </div>

                  <div className="pt-6 flex gap-4">
                    <button 
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-colors"
                    >
                      Hủy bỏ
                    </button>
                    <button 
                      type="submit"
                      className="flex-[2] py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-xl shadow-blue-100 flex items-center justify-center gap-2 hover:bg-blue-700 transition-all"
                    >
                      <Save className="w-5 h-5" /> Lưu cuốn sách
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Helper components for refactored filters
function FilterTag({ label, onRemove }: { label: string, onRemove: () => void }) {
  return (
    <motion.div 
      initial={{ scale: 0.8, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      className="flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-600 border border-blue-100 rounded-full text-[10px] font-black uppercase tracking-widest shadow-sm"
    >
      {label}
      <button onClick={onRemove} className="hover:text-amber-600 transition-colors">
        <X className="w-3 h-3" />
      </button>
    </motion.div>
  );
}

function FilterSelect({ label, value, onChange, options, labels, icon: Icon }: { 
  label: string, 
  value: string, 
  onChange: (val: string) => void, 
  options: (string | number)[],
  labels?: Record<string, string>,
  icon?: any
}) {
  return (
    <div className="space-y-2">
      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 flex items-center gap-1.5">
        {Icon && <Icon className="w-3 h-3" />}
        {label}
      </label>
      <div className="relative group">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full pl-6 pr-10 py-4 bg-slate-50 border-transparent rounded-[20px] text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-50 transition-all outline-none appearance-none cursor-pointer"
        >
          {options.map(opt => (
            <option key={opt.toString()} value={opt.toString()}>
              {opt === 'all' ? `Tất cả ${label.toLowerCase()}` : (labels?.[opt.toString()] || opt.toString())}
            </option>
          ))}
        </select>
        <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
          <ChevronDown className="w-4 h-4 text-slate-400" />
        </div>
      </div>
    </div>
  );
}

