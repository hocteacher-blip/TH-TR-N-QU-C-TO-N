import React, { useState } from 'react';
import { useAuth } from '../../App';
import { useToast } from '../../context/ToastContext';
import { useBooks, useBorrowings } from '../../hooks/useData';
import { Search, Plus, Filter, Trash2, Edit2, Loader2, ChevronDown, ListFilter, LayoutGrid, Eye, ScanLine, X, Camera, FileSpreadsheet, Library, QrCode, Download, GraduationCap, Calendar, ShieldAlert, Bookmark, Sparkles, CheckCircle2, Globe, Clock } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { BookDetailModal } from '../../components/BookDetailModal';
import { db, logActivity } from '../../lib/firebase';
import { doc, deleteDoc, addDoc, collection, updateDoc } from 'firebase/firestore';
import { cn, exportToCSV } from '../../lib/utils';
import { Book } from '../../types';
import { format } from 'date-fns';
import { vi } from 'date-fns/locale';
import { Html5QrcodeScanner } from 'html5-qrcode';
import * as XLSX from 'xlsx';
import { QRCodeCanvas } from 'qrcode.react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export function BookManagementSection() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const { books, loading: booksLoading } = useBooks();
  const { borrowings, loading: borrowingsLoading } = useBorrowings();
  const loading = booksLoading || borrowingsLoading;

  const borrowStats = React.useMemo(() => {
    const stats: Record<string, { count: number; lastDate: string | null }> = {};
    borrowings.forEach(b => {
      // Only count valid borrowings (at least approved/borrowed or already returned)
      if (['borrowed', 'returned', 'overdue', 'lost'].includes(b.status)) {
        if (!stats[b.bookId]) {
          stats[b.bookId] = { count: 0, lastDate: null };
        }
        stats[b.bookId].count++;
        if (!stats[b.bookId].lastDate || new Date(b.borrowDate) > new Date(stats[b.bookId].lastDate)) {
          stats[b.bookId].lastDate = b.borrowDate;
        }
      }
    });
    return stats;
  }, [borrowings]);

  const [searchTerm, setSearchTerm] = useState('');
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);
  const [filterAuthor, setFilterAuthor] = useState('');
  const [filterIsbn, setFilterIsbn] = useState('');
  const [filterLocation, setFilterLocation] = useState('');
  const [filterMinRating, setFilterMinRating] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterSubCategory, setFilterSubCategory] = useState('all');
  const [filterAgeGroup, setFilterAgeGroup] = useState('all');
  const [filterPublishYear, setFilterPublishYear] = useState('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'manual' | 'ai' | 'excel' | 'search'>('manual');
  const [isScanning, setIsScanning] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isGeneratingQR, setIsGeneratingQR] = useState(false);
  const [qrExportProgress, setQrExportProgress] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>({ key: 'borrowCount', direction: 'desc' });

  const qrCaptureRef = React.useRef<HTMLDivElement>(null);

  const [formData, setFormData] = useState({
    title: '',
    author: '',
    category: 'Khác',
    isbn: '',
    quantity: 1,
    location: '',
    description: '',
    coverUrl: '',
    publisher: '',
    publishYear: '',
    ageGroup: 'Tất cả' as any,
    type: 'paper' as any,
    subCategory: 'Tham khảo' as any,
    status: 'approved' as any,
    registrationCodes: '',
    digitalUrl: '',
    isDigital: false,
  });

  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [historyBook, setHistoryBook] = useState<Book | null>(null);

  const handleEditBook = (book: Book) => {
    setEditingBook(book);
    setFormData({
      title: book.title,
      author: book.author,
      category: book.category,
      isbn: book.isbn || '',
      quantity: book.quantity,
      location: book.location || '',
      description: book.description || '',
      coverUrl: book.coverUrl || '',
      publisher: book.publisher || '',
      publishYear: book.publishYear || '',
      ageGroup: (book.ageGroup as any) || 'Tất cả',
      type: (book.type as any) || 'paper',
      subCategory: (book.subCategory as any) || 'Tham khảo',
      status: book.status || 'approved',
      registrationCodes: book.registrationCodes?.join(', ') || '',
      digitalUrl: book.digitalUrl || '',
      isDigital: book.isDigital || false,
    });
    setActiveTab('manual');
    setIsModalOpen(true);
  };

  const [isDragging, setIsDragging] = useState(false);

  const handleFile = (file: File) => {
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData(prev => ({ ...prev, coverUrl: reader.result as string }));
        if (activeTab === 'ai') {
          handleAIScan(reader.result as string);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleAIScan = async (base64Image: string) => {
    setIsAnalyzing(true);
    try {
      const base64Data = base64Image.split(',')[1];
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: "image/jpeg",
                data: base64Data
              }
            },
            {
              text: "Hãy phân tích ảnh bìa sách này và trích xuất các thông tin sau dưới dạng JSON: title (tên sách), author (tác giả), publisher (nhà xuất bản), publishYear (năm xuất bản - chỉ lấy số), description (tóm tắt ngắn gọn 1-2 câu), category (chọn 1 trong: Sách giáo khoa, Sách tham khảo, Nghiệp vụ, Video bài giảng, Truyện thiếu nhi, Kỹ năng sống, Văn học, Ngoại ngữ, Khác), ageGroup (chọn 1 trong: Tất cả, Mầm non, Tiểu học, Trung học cơ sở, Trung học phổ thông)."
            }
          ]
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              author: { type: Type.STRING },
              publisher: { type: Type.STRING },
              publishYear: { type: Type.STRING },
              description: { type: Type.STRING },
              category: { type: Type.STRING },
              ageGroup: { type: Type.STRING }
            },
            required: ["title", "author"]
          }
        }
      });

      const result = JSON.parse(response.text);
      setFormData(prev => ({
        ...prev,
        title: result.title || prev.title,
        author: result.author || prev.author,
        publisher: result.publisher || prev.publisher,
        publishYear: result.publishYear || prev.publishYear,
        description: result.description || prev.description,
        category: categories.includes(result.category) ? result.category : prev.category,
        ageGroup: ageGroups.includes(result.ageGroup) ? result.ageGroup : prev.ageGroup,
        coverUrl: base64Image
      }));
      setActiveTab('manual');
    } catch (error) {
      console.error("AI scanning failed:", error);
      toast("Không thể nhận diện sách qua ảnh. Vui lòng thử lại hoặc nhập tay.", 'error');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFile(file);
    }
  };

  const isAdmin = profile?.role === 'admin' || profile?.role === 'superadmin' || profile?.role === 'teacher';

  if (!isAdmin) {
    return (
      <div className="py-20 text-center">
        <h2 className="text-2xl font-black text-slate-900">Truy cập bị từ chối</h2>
        <p className="text-slate-500">Bạn không có quyền truy cập trang quản lý sách.</p>
      </div>
    );
  }

  const categories = ['Sách giáo khoa', 'Sách tham khảo', 'Nghiệp vụ', 'Video bài giảng', 'Truyện thiếu nhi', 'Kỹ năng sống', 'Văn học', 'Ngoại ngữ', 'Khác'];
  const subCategories = ['SGK', 'Tham khảo', 'Nghiệp vụ', 'Video bài giảng'];
  const ageGroups = ['Tất cả', 'Mầm non', 'Tiểu học', 'Trung học cơ sở', 'Trung học phổ thông'];

  const filteredBooks = books.filter(book => {
    const searchTerms = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
    const normalize = (s: string) => s.replace(/[\s-]/g, '').toLowerCase();
    
    const matchesSearch = searchTerms.length === 0 || searchTerms.every(term => {
      const normalizedTerm = normalize(term);
      return book.title.toLowerCase().includes(term) || 
             book.author.toLowerCase().includes(term) ||
             (book.isbn && normalize(book.isbn).includes(normalizedTerm)) ||
             (book.location && book.location.toLowerCase().includes(term)) ||
             (book.publisher && book.publisher.toLowerCase().includes(term)) ||
             (book.registrationCodes && book.registrationCodes.some(code => code.toLowerCase().includes(term)));
    });
    
    const matchesAuthor = !filterAuthor || book.author.toLowerCase().includes(filterAuthor.toLowerCase());
    const matchesIsbn = !filterIsbn || (book.isbn && normalize(book.isbn).includes(normalize(filterIsbn)));
    const matchesLocation = !filterLocation || (book.location && book.location.toLowerCase().includes(filterLocation.toLowerCase()));
    const matchesRating = filterMinRating === 'all' || (book.averageRating || 0) >= parseInt(filterMinRating);
    
    const matchesCategory = filterCategory === 'all' || book.category === filterCategory;
    const matchesSubCategory = filterSubCategory === 'all' || book.subCategory === filterSubCategory;
    const matchesAgeGroup = filterAgeGroup === 'all' || book.ageGroup === filterAgeGroup;
    const matchesPublishYear = filterPublishYear === 'all' || book.publishYear === filterPublishYear;
    const matchesStatus = filterStatus === 'all' || book.status === filterStatus;
    
    return matchesSearch && matchesAuthor && matchesIsbn && matchesLocation && matchesRating && 
           matchesCategory && matchesAgeGroup && matchesSubCategory && 
           matchesPublishYear && matchesStatus;
  }).sort((a, b) => {
    if (!sortConfig) return 0;
    
    let aVal: any = a[sortConfig.key as keyof Book];
    let bVal: any = b[sortConfig.key as keyof Book];
    
    if (sortConfig.key === 'borrowCount') {
      aVal = borrowStats[a.id]?.count || 0;
      bVal = borrowStats[b.id]?.count || 0;
    }

    if (sortConfig.key === 'registrationCodes') {
      aVal = a.registrationCodes && a.registrationCodes.length > 0 ? a.registrationCodes[0] : '';
      bVal = b.registrationCodes && b.registrationCodes.length > 0 ? b.registrationCodes[0] : '';
    }

    if (sortConfig.key === 'lastBorrowHistory') {
      aVal = borrowStats[a.id]?.lastDate || '';
      bVal = borrowStats[b.id]?.lastDate || '';
    }

    if (sortConfig.key === 'rating') {
      aVal = a.averageRating || 0;
      bVal = b.averageRating || 0;
    }

    if (sortConfig.key === 'createdAt') {
      aVal = new Date(a.createdAt).getTime();
      bVal = new Date(b.createdAt).getTime();
    }

    if (aVal === bVal) return 0;
    const modifier = sortConfig.direction === 'asc' ? 1 : -1;
    return aVal > bVal ? 1 * modifier : -1 * modifier;
  });

  const requestSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const handleUpdateBookStatus = async (id: string, title: string, status: 'approved' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'books', id), { 
        status,
        updatedAt: new Date().toISOString()
      });
      await logActivity({
        userId: profile!.uid,
        userName: profile!.displayName,
        action: status === 'approved' ? 'Duyệt sách' : 'Từ chối sách',
        details: `${status === 'approved' ? 'Phê duyệt' : 'Từ chối'} cuốn sách: ${title}`,
        type: 'book'
      });
    } catch (err) {
      console.error("Status update failed", err);
    }
  };

  const handleDeleteBook = async (id: string, title: string) => {
    if (window.confirm(`Bạn có chắc chắn muốn xóa cuốn sách "${title}"?`)) {
      try {
        await deleteDoc(doc(db, 'books', id));
        await logActivity({
          userId: profile!.uid,
          userName: profile!.displayName,
          action: 'Xóa sách',
          details: `Xóa cuốn sách: ${title}`,
          type: 'book'
        });
      } catch (err) {
        console.error("Delete failed", err);
      }
    }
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
      ageGroup: 'Tất cả' as any,
      type: 'paper' as any,
      subCategory: 'Tham khảo' as any,
      status: 'approved',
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

  const categoryPrefixes: Record<string, string> = {
    'Sách giáo khoa': 'SGK',
    'Sách tham khảo': 'STK',
    'Nghiệp vụ': 'NV',
    'Video bài giảng': 'VBG',
    'Truyện thiếu nhi': 'TTN',
    'Khác': 'K'
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingBook) {
        // Calculate difference in quantity to update available stock
        const quantityDiff = formData.quantity - editingBook.quantity;
        
        const parsedCodes = formData.registrationCodes
          ? formData.registrationCodes.split(',').map(c => c.trim()).filter(c => c !== '')
          : [];
          
        await updateDoc(doc(db, 'books', editingBook.id), {
          ...formData,
          type: formData.isDigital ? 'digital' : 'paper',
          registrationCodes: parsedCodes,
          available: editingBook.available + quantityDiff,
          updatedAt: new Date().toISOString(),
        });

        toast(`Cập nhật sách "${formData.title}" thành công!`, 'success');

        await logActivity({
          userId: profile!.uid,
          userName: profile!.displayName,
          action: 'Sửa sách',
          details: `Chỉnh sửa cuốn sách: ${formData.title}`,
          type: 'book'
        });
      } else {
        const manualCodes = formData.registrationCodes
          ? formData.registrationCodes.split(',').map(c => c.trim()).filter(c => c !== '')
          : [];

        let finalCodes: string[] = [];

        if (manualCodes.length > 0) {
          finalCodes = manualCodes;
        } else {
          // Generate registration codes
          const prefix = categoryPrefixes[formData.category] || 'BOOK';
          
          // Find current max index for this category across all books
          let maxIndex = 0;
          books.forEach(b => {
            if (b.registrationCodes) {
              b.registrationCodes.forEach(code => {
                if (code.startsWith(`${prefix}-`)) {
                  const num = parseInt(code.split('-')[1]);
                  if (!isNaN(num) && num > maxIndex) {
                    maxIndex = num;
                  }
                }
              });
            }
          });

          for (let i = 1; i <= formData.quantity; i++) {
            const nextNum = (maxIndex + i).toString().padStart(5, '0');
            finalCodes.push(`${prefix}-${nextNum}`);
          }
        }

        await addDoc(collection(db, 'books'), {
          ...formData,
          type: formData.isDigital ? 'digital' : 'paper',
          registrationCodes: finalCodes,
          available: formData.quantity,
          damagedCount: 0,
          lostCount: 0,
          createdAt: new Date().toISOString(),
        });

        toast(`Thêm sách "${formData.title}" thành công!`, 'success');

        await logActivity({
          userId: profile!.uid,
          userName: profile!.displayName,
          action: 'Thêm sách',
          details: `Thêm đầu sách mới: ${formData.title}`,
          type: 'book'
        });
      }

      setIsModalOpen(false);
      setEditingBook(null);
      setFormData({
        title: '',
        author: '',
        category: 'Khác',
        isbn: '',
        quantity: 1,
        location: '',
        description: '',
        coverUrl: '',
        publisher: '',
        publishYear: '',
        ageGroup: 'Tất cả' as any,
        type: 'paper' as any,
        subCategory: 'Tham khảo' as any,
        status: 'approved' as any,
        digitalUrl: '',
      });
    } catch (err) {
      console.error("Failed to save book", err);
      toast("Không thể lưu sách. Vui lòng kiểm tra lại thông tin.", 'error');
    }
  };

  const handleExportAllQR = async () => {
    if (books.length === 0) {
      toast("Không có sách để xuất mã QR.", 'info');
      return;
    }
    
    // For large libraries, we might want to warn the user
    if (books.length > 100) {
      if (!confirm(`Bạn sắp tạo mã QR cho ${books.length} cuốn sách. Việc này có thể làm chậm trình duyệt một chút. Tiếp tục?`)) {
        return;
      }
    }

    setIsGeneratingQR(true);
    setQrExportProgress(0);
    
    // We'll create a new window for printing
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast("Vui lòng cho phép trình duyệt mở tab mới để in mã QR.", 'warning');
      setIsGeneratingQR(false);
      return;
    }

    const qrCodesHtml = books.map(book => `
      <div style="width: 180px; height: 260px; padding: 15px; border: 1px solid #e2e8f0; border-radius: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; break-inside: avoid; margin: 10px; font-family: sans-serif; float: left; background: white;">
        <div id="qr-${book.id}" style="width: 140px; height: 140px; background: white; padding: 8px; border: 1px solid #f1f5f9; border-radius: 8px;"></div>
        <div style="margin-top: 12px; width: 100%;">
          <div style="font-size: 14px; font-weight: bold; color: #1e293b; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; margin-bottom: 4px;">${book.title}</div>
          <div style="font-size: 11px; color: #64748b; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;">${book.author}</div>
          <div style="margin-top: 8px; font-size: 10px; font-weight: 800; color: #2563eb; letter-spacing: 0.05em; text-transform: uppercase;">${book.category}</div>
          <div style="font-size: 10px; color: #94a3b8; font-weight: bold; margin-top: 2px;">${book.location || ''}</div>
        </div>
      </div>
    `).join('');

    printWindow.document.write(`
      <html>
        <head>
          <title>In mã QR Thư viện</title>
          <style>
            @media print {
              @page { margin: 1cm; }
              body { background: white; }
            }
            body { 
              background: #f8fafc; 
              padding: 20px; 
              display: flex; 
              flex-wrap: wrap; 
              justify-content: center; 
            }
          </style>
        </head>
        <body>
          ${qrCodesHtml}
          <script src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js"></script>
          <script>
            window.onload = function() {
              const books = ${JSON.stringify(books.map(b => ({ id: b.id, title: b.title })))};
              books.forEach(book => {
                const qr = qrcode(0, 'H');
                const url = "${window.location.origin}${window.location.pathname}?bookId=" + book.id;
                qr.addData(url);
                qr.make();
                const container = document.getElementById('qr-' + book.id);
                if (container) {
                  container.innerHTML = qr.createSvgTag(5, 0);
                  const svg = container.querySelector('svg');
                  if (svg) {
                    svg.style.width = '100%';
                    svg.style.height = '100%';
                  }
                }
              });
              setTimeout(() => {
                window.print();
                // window.close();
              }, 1000);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
    setIsGeneratingQR(false);
  };

  const handleExportCSV = () => {
    const headers = [
      { key: 'id', label: 'ID' },
      { key: 'title', label: 'Title' },
      { key: 'author', label: 'Author' },
      { key: 'category', label: 'Category' },
      { key: 'subCategory', label: 'Sub-Category' },
      { key: 'isbn', label: 'ISBN' },
      { key: 'registrationCodes', label: 'Registration Codes' },
      { key: 'quantity', label: 'Quantity' },
      { key: 'available', label: 'Available quantity' },
      { key: 'damagedCount', label: 'Damaged Count' },
      { key: 'lostCount', label: 'Lost Count' },
      { key: 'borrowCount', label: 'Borrow Count' },
      { key: 'lastBorrowDate', label: 'Last Borrow Date' },
      { key: 'location', label: 'Location' },
      { key: 'publisher', label: 'Publisher' },
      { key: 'publishYear', label: 'Publish Year' },
      { key: 'coverUrl', label: 'Cover URL' }
    ];

    const dataWithBorrowCounts = filteredBooks.map(book => ({
      ...book,
      borrowCount: borrowStats[book.id]?.count || 0,
      lastBorrowDate: borrowStats[book.id]?.lastDate ? format(new Date(borrowStats[book.id]!.lastDate!), 'dd/MM/yyyy HH:mm') : 'N/A'
    }));

    exportToCSV(dataWithBorrowCounts, `danh-sach-sach-${new Date().toISOString().split('T')[0]}`, headers);
  };

  const pendingCount = React.useMemo(() => books.filter(b => b.status === 'pending').length, [books]);

  return (
    <div className="space-y-8 pb-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black text-blue-950 tracking-tight">Quản Lý Sách</h2>
          <p className="text-slate-500 font-medium">Chỉnh sửa, cập nhật và quản lý danh mục sách thư viện.</p>
        </div>
        
        <div className="flex items-center gap-3">
          {pendingCount > 0 && (
            <button
              onClick={() => setFilterStatus(filterStatus === 'pending' ? 'all' : 'pending')}
              className={cn(
                "flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all border",
                filterStatus === 'pending'
                  ? "bg-amber-100 text-amber-700 border-amber-200 shadow-sm"
                  : "bg-amber-50 text-amber-600 border-amber-100 hover:bg-amber-100"
              )}
            >
              <Loader2 className={cn("w-4 h-4", filterStatus === 'pending' ? "animate-spin" : "")} />
              Chờ duyệt ({pendingCount})
            </button>
          )}

          <button 
            disabled={isGeneratingQR}
            onClick={handleExportAllQR}
            className="flex items-center gap-2 px-6 py-3 bg-indigo-50 text-indigo-700 rounded-xl text-sm font-bold shadow-sm hover:bg-indigo-100 transition-all disabled:opacity-50"
          >
            {isGeneratingQR ? <Loader2 className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />}
            {isGeneratingQR ? `Đang tạo (${qrExportProgress}%)` : 'Xuất QR tất cả'}
          </button>

          <button 
            onClick={handleExportCSV}
            className="flex items-center gap-2 px-6 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl text-sm font-bold shadow-sm hover:bg-slate-50 transition-all font-sans"
          >
            <FileSpreadsheet className="w-4 h-4" /> Xuất CSV
          </button>

          <button 
            onClick={() => {
              setEditingBook(null);
              setFormData({
                title: '',
                author: '',
                category: 'Khác',
                isbn: '',
                quantity: 1,
                location: '',
                description: '',
                coverUrl: '',
                publisher: '',
                publishYear: '',
                ageGroup: 'Tất cả' as any,
                type: 'paper' as any,
                subCategory: 'Tham khảo' as any,
                status: 'approved' as any,
                digitalUrl: '',
                registrationCodes: '',
                isDigital: false,
              });
              setActiveTab('manual');
              setIsModalOpen(true);
            }}
            className="flex items-center gap-2 px-6 py-3 bg-slate-100 text-slate-700 rounded-xl text-sm font-bold hover:bg-slate-200 transition-all font-sans"
          >
            <Plus className="w-4 h-4" /> Nhập tay
          </button>

          <button 
            onClick={() => {
              setEditingBook(null);
              setFormData({
                title: '',
                author: '',
                category: 'Khác',
                isbn: '',
                quantity: 1,
                location: '',
                description: '',
                coverUrl: '',
                publisher: '',
                publishYear: '',
                ageGroup: 'Tất cả' as any,
                type: 'paper' as any,
                subCategory: 'Tham khảo' as any,
                status: 'approved' as any,
                digitalUrl: '',
                registrationCodes: '',
                isDigital: false,
              });
              setActiveTab('search');
              setIsModalOpen(true);
            }}
            className="flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-xl text-sm font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all font-sans"
          >
            <Search className="w-4 h-4" /> Thêm sách mới
          </button>
          
          <div className="flex bg-slate-100 p-1.5 rounded-2xl shrink-0">
            <button 
              onClick={() => setViewMode('table')}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2",
                viewMode === 'table' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
              )}
            >
              <ListFilter className="w-4 h-4" /> Bảng
            </button>
            <button 
              onClick={() => setViewMode('grid')}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2",
                viewMode === 'grid' ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
              )}
            >
              <LayoutGrid className="w-4 h-4" /> Lưới
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm flex flex-col md:flex-row gap-4 items-center">
        <div className="relative flex-1 group w-full">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-blue-600 transition-colors" />
          <input 
            type="text" 
            placeholder="Tìm theo tên sách, tác giả, ISBN, vị trí..."
            className="w-full pl-12 pr-24 py-4 bg-slate-50 border-transparent rounded-2xl text-sm font-semibold focus:bg-white focus:ring-4 focus:ring-blue-100/50 transition-all outline-none"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-2">
            {searchTerm && (
              <button 
                onClick={() => setSearchTerm('')}
                className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400 hover:text-slate-600 transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={() => setShowAdvancedSearch(!showAdvancedSearch)}
              className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all",
                showAdvancedSearch 
                  ? "bg-blue-600 text-white shadow-lg shadow-blue-200" 
                  : "bg-slate-200 text-slate-600 hover:bg-slate-300"
              )}
            >
              <Sparkles className="w-3 h-3" />
              Nâng cao
            </button>
          </div>
        </div>
        
        <div className="relative group w-full md:w-36 shrink-0">
          <Filter className={cn(
            "absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors",
            filterCategory !== 'all' ? "text-blue-600" : "text-slate-400"
          )} />
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="w-full pl-10 pr-10 py-4 bg-slate-50 border-transparent rounded-2xl text-[10px] font-black uppercase tracking-widest focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer"
          >
            <option value="all">Thể loại</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>

        <div className="relative group w-full md:w-40 shrink-0">
          <ListFilter className={cn(
            "absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors",
            filterSubCategory !== 'all' ? "text-blue-600" : "text-slate-400"
          )} />
          <select
            value={filterSubCategory}
            onChange={(e) => setFilterSubCategory(e.target.value)}
            className="w-full pl-10 pr-10 py-4 bg-slate-50 border-transparent rounded-2xl text-[10px] font-black uppercase tracking-widest focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer"
          >
            <option value="all">Phân loại phụ</option>
            {subCategories.map(sc => (
               <option key={sc} value={sc}>{sc === 'SGK' ? 'Sách giáo khoa' : sc === 'Tham khảo' ? 'Sách tham khảo' : sc}</option>
            ))}
          </select>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>

        <div className="relative group w-full md:w-40 shrink-0">
          <GraduationCap className={cn(
            "absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors",
            filterAgeGroup !== 'all' ? "text-blue-600" : "text-slate-400"
          )} />
          <select
            value={filterAgeGroup}
            onChange={(e) => setFilterAgeGroup(e.target.value)}
            className="w-full pl-10 pr-10 py-4 bg-slate-50 border-transparent rounded-2xl text-[10px] font-black uppercase tracking-widest focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer"
          >
            <option value="all">Cấp học</option>
            {ageGroups.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>

        <div className="relative group w-full md:w-40 shrink-0">
          <ShieldAlert className={cn(
            "absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors",
            filterStatus !== 'all' ? "text-blue-600" : "text-slate-400"
          )} />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as any)}
            className="w-full pl-10 pr-10 py-4 bg-slate-50 border-transparent rounded-2xl text-[10px] font-black uppercase tracking-widest focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer"
          >
            <option value="all">Trạng thái</option>
            <option value="pending">Đang chờ</option>
            <option value="approved">Đã duyệt</option>
            <option value="rejected">Từ chối</option>
          </select>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>

        <div className="relative group w-full md:w-32 shrink-0">
          <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <select
            value={filterPublishYear}
            onChange={(e) => setFilterPublishYear(e.target.value)}
            className="w-full pl-10 pr-10 py-4 bg-slate-50 border-transparent rounded-2xl text-[10px] font-black uppercase tracking-widest focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer"
          >
            <option value="all">Năm XB</option>
            {[...new Set(books.map(b => b.publishYear).filter(Boolean) as string[])].sort((a, b) => b.localeCompare(a)).map(year => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>

        <div className="relative group w-full md:w-44 shrink-0">
          <ListFilter className={cn(
            "absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 transition-colors",
            sortConfig ? "text-blue-600" : "text-slate-400"
          )} />
          <select
            value={sortConfig?.key || 'createdAt'}
            onChange={(e) => {
              const key = e.target.value;
              setSortConfig({ key, direction: sortConfig?.key === key ? (sortConfig.direction === 'asc' ? 'desc' : 'asc') : 'desc' });
            }}
            className="w-full pl-10 pr-10 py-4 bg-slate-50 border-transparent rounded-2xl text-[10px] font-black uppercase tracking-widest focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none cursor-pointer"
          >
            <option value="createdAt">Ngày thêm</option>
            <option value="title">Tiêu đề (A-Z)</option>
            <option value="author">Tác giả (A-Z)</option>
            <option value="rating">Đánh giá cao</option>
            <option value="available">Tồn kho</option>
            <option value="borrowCount">Lượt mượn</option>
          </select>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showAdvancedSearch && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1, marginBottom: 24 }}
            exit={{ height: 0, opacity: 0, marginBottom: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-white p-6 rounded-[32px] border border-blue-50 shadow-sm grid grid-cols-1 md:grid-cols-5 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Tác giả</label>
                <input 
                  type="text"
                  placeholder="Tên tác giả..."
                  value={filterAuthor}
                  onChange={(e) => setFilterAuthor(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border-transparent rounded-xl text-sm font-semibold focus:bg-white focus:ring-4 focus:ring-blue-50 transition-all outline-none"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">ISBN</label>
                <input 
                  type="text"
                  placeholder="Mã ISBN..."
                  value={filterIsbn}
                  onChange={(e) => setFilterIsbn(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border-transparent rounded-xl text-sm font-semibold focus:bg-white focus:ring-4 focus:ring-blue-50 transition-all outline-none"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Vị trí</label>
                <input 
                  type="text"
                  placeholder="Vị trí kệ..."
                  value={filterLocation}
                  onChange={(e) => setFilterLocation(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border-transparent rounded-xl text-sm font-semibold focus:bg-white focus:ring-4 focus:ring-blue-50 transition-all outline-none"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Đánh giá tối thiểu</label>
                <select
                  value={filterMinRating}
                  onChange={(e) => setFilterMinRating(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border-transparent rounded-xl text-sm font-semibold focus:bg-white focus:ring-4 focus:ring-blue-50 transition-all outline-none appearance-none"
                >
                  <option value="all">Tất cả đánh giá</option>
                  <option value="5">5 sao</option>
                  <option value="4">Từ 4 sao</option>
                  <option value="3">Từ 3 sao</option>
                  <option value="2">Từ 2 sao</option>
                  <option value="1">Từ 1 sao</option>
                </select>
              </div>
              <div className="flex items-end">
                <button 
                  onClick={() => {
                    setFilterAuthor('');
                    setFilterIsbn('');
                    setFilterLocation('');
                    setFilterMinRating('all');
                    setFilterCategory('all');
                    setFilterSubCategory('all');
                    setFilterAgeGroup('all');
                    setFilterPublishYear('all');
                    setFilterStatus('all');
                    setSearchTerm('');
                  }}
                  className="w-full px-4 py-3 bg-slate-100 text-slate-600 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-slate-200 transition-all"
                >
                  Xóa bộ lọc
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50">
                  <th 
                    className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest cursor-pointer hover:text-blue-600 transition-colors"
                    onClick={(e) => { e.stopPropagation(); requestSort('title'); }}
                  >
                    <div className={cn(
                      "flex items-center gap-1",
                      sortConfig?.key === 'title' ? "text-blue-600 font-black" : "text-slate-400"
                    )}>
                      Sách
                      {sortConfig?.key === 'title' && (sortConfig.direction === 'asc' ? <ChevronDown className="w-3 h-3 rotate-180" /> : <ChevronDown className="w-3 h-3" />)}
                    </div>
                  </th>
                  <th 
                    className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest cursor-pointer hover:text-blue-600 transition-colors"
                    onClick={(e) => { e.stopPropagation(); requestSort('author'); }}
                  >
                    <div className={cn(
                      "flex items-center gap-1",
                      sortConfig?.key === 'author' ? "text-blue-600 font-black" : "text-slate-400"
                    )}>
                      Tác giả
                      {sortConfig?.key === 'author' && (sortConfig.direction === 'asc' ? <ChevronDown className="w-3 h-3 rotate-180" /> : <ChevronDown className="w-3 h-3" />)}
                    </div>
                  </th>
                  <th 
                    className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest cursor-pointer hover:text-blue-600 transition-colors"
                    onClick={(e) => { e.stopPropagation(); requestSort('isbn'); }}
                  >
                    <div className={cn(
                      "flex items-center gap-1",
                      sortConfig?.key === 'isbn' ? "text-blue-600 font-black" : "text-slate-400"
                    )}>
                      ISBN
                      {sortConfig?.key === 'isbn' && (sortConfig.direction === 'asc' ? <ChevronDown className="w-3 h-3 rotate-180" /> : <ChevronDown className="w-3 h-3" />)}
                    </div>
                  </th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Danh sách mã</th>
                  <th 
                    className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center cursor-pointer hover:text-blue-600 transition-colors"
                    onClick={(e) => { e.stopPropagation(); requestSort('registrationCodes'); }}
                  >
                    <div className={cn(
                      "flex items-center justify-center gap-1",
                      sortConfig?.key === 'registrationCodes' ? "text-blue-600 font-black" : "text-slate-400"
                    )}>
                      Mã ĐKCB
                      {sortConfig?.key === 'registrationCodes' && (sortConfig.direction === 'asc' ? <ChevronDown className="w-3 h-3 rotate-180" /> : <ChevronDown className="w-3 h-3" />)}
                    </div>
                  </th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Thể loại</th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Cấp học</th>
                  <th 
                    className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center cursor-pointer hover:text-blue-600 transition-colors"
                    onClick={(e) => { e.stopPropagation(); requestSort('borrowCount'); }}
                    title="Tổng số lượt mượn tính từ collection borrowings"
                  >
                    <div className={cn(
                      "flex items-center justify-center gap-1",
                      sortConfig?.key === 'borrowCount' ? "text-blue-600 font-black" : "text-slate-400"
                    )}>
                      Số lượt mượn
                      {sortConfig?.key === 'borrowCount' && (sortConfig.direction === 'asc' ? <ChevronDown className="w-3 h-3 rotate-180" /> : <ChevronDown className="w-3 h-3" />)}
                    </div>
                  </th>
                  <th 
                    className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center cursor-pointer hover:text-blue-600 transition-colors"
                    onClick={(e) => { e.stopPropagation(); requestSort('createdAt'); }}
                  >
                    <div className={cn(
                      "flex items-center justify-center gap-1",
                      sortConfig?.key === 'createdAt' ? "text-blue-600 font-black" : "text-slate-400"
                    )}>
                      Ngày thêm
                      {sortConfig?.key === 'createdAt' && (sortConfig.direction === 'asc' ? <ChevronDown className="w-3 h-3 rotate-180" /> : <ChevronDown className="w-3 h-3" />)}
                    </div>
                  </th>
                  <th 
                    className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center cursor-pointer hover:text-blue-600 transition-colors"
                    onClick={(e) => { e.stopPropagation(); requestSort('lastBorrowHistory'); }}
                  >
                    <div className={cn(
                      "flex items-center justify-center gap-1",
                      sortConfig?.key === 'lastBorrowHistory' ? "text-blue-600 font-black" : "text-slate-400"
                    )}>
                      Ngày mượn
                      {sortConfig?.key === 'lastBorrowHistory' && (sortConfig.direction === 'asc' ? <ChevronDown className="w-3 h-3 rotate-180" /> : <ChevronDown className="w-3 h-3" />)}
                    </div>
                  </th>
                  <th 
                    className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center cursor-pointer hover:text-blue-600 transition-colors"
                    onClick={(e) => { e.stopPropagation(); requestSort('status'); }}
                  >
                    <div className={cn(
                      "flex items-center justify-center gap-1",
                      sortConfig?.key === 'status' ? "text-blue-600 font-black" : "text-slate-400"
                    )}>
                      Trạng thái
                      {sortConfig?.key === 'status' && (sortConfig.direction === 'asc' ? <ChevronDown className="w-3 h-3 rotate-180" /> : <ChevronDown className="w-3 h-3" />)}
                    </div>
                  </th>
                  <th 
                    className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center cursor-pointer hover:text-blue-600 transition-colors"
                    onClick={(e) => { e.stopPropagation(); requestSort('available'); }}
                  >
                    <div className={cn(
                      "flex items-center justify-center gap-1",
                      sortConfig?.key === 'available' ? "text-blue-600 font-black" : "text-slate-400"
                    )}>
                      Tồn kho
                      {sortConfig?.key === 'available' && (sortConfig.direction === 'asc' ? <ChevronDown className="w-3 h-3 rotate-180" /> : <ChevronDown className="w-3 h-3" />)}
                    </div>
                  </th>
                  <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredBooks.map((book) => (
                  <tr 
                    key={book.id} 
                    className="hover:bg-slate-50/50 transition-colors group cursor-pointer"
                    onClick={() => setSelectedBook(book)}
                  >
                    <td className="px-8 py-5">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-14 bg-slate-100 rounded-lg overflow-hidden shrink-0 shadow-sm">
                          {book.coverUrl && <img src={book.coverUrl} className="w-full h-full object-cover" alt="" />}
                        </div>
                        <div>
                          <p className="text-sm font-black text-slate-900 line-clamp-1">{book.title}</p>
                          <p className="text-[10px] text-slate-400 font-mono">ISBN: {book.isbn || 'N/A'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-8 py-5">
                      <p className="text-xs font-bold text-slate-700">{book.author}</p>
                    </td>
                    <td className="px-8 py-5">
                      <p className="text-xs font-mono text-slate-500">{book.isbn || 'N/A'}</p>
                    </td>
                    <td className="px-8 py-5">
                      <p className="text-[10px] font-mono text-slate-500 break-all max-w-[250px]">
                        {book.registrationCodes?.join(', ') || 'N/A'}
                      </p>
                    </td>
                    <td className="px-8 py-5 text-center">
                      {book.registrationCodes && book.registrationCodes.length > 0 ? (
                        <div className="flex flex-wrap justify-center gap-1 max-w-[150px] mx-auto">
                          {book.registrationCodes.slice(0, 3).map((code) => (
                            <span key={code} className="text-[9px] font-mono font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 uppercase">
                              {code}
                            </span>
                          ))}
                          {book.registrationCodes.length > 3 && (
                            <span className="text-[9px] text-slate-400 font-black flex items-center">
                              +{book.registrationCodes.length - 3}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs font-bold text-slate-300">N/A</span>
                      )}
                    </td>
                    <td className="px-8 py-5">
                      <span className="px-2.5 py-1 bg-blue-50 text-blue-600 rounded-lg text-[10px] font-black uppercase tracking-wider">
                        {book.category}
                      </span>
                    </td>
                    <td className="px-8 py-5">
                      <span className="px-2.5 py-1 bg-indigo-50 text-indigo-600 rounded-lg text-[10px] font-black uppercase tracking-wider">
                        {book.ageGroup || 'Tất cả'}
                      </span>
                    </td>
                    <td className="px-8 py-5 text-center">
                      <div className="flex items-center justify-center gap-1.5 group/count">
                        <Bookmark className="w-3.5 h-3.5 text-blue-500 group-hover/count:scale-110 transition-transform" />
                        <span className="text-sm font-black text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg">
                          {borrowStats[book.id]?.count || 0}
                        </span>
                      </div>
                    </td>
                    <td className="px-8 py-5 text-center">
                      <div className="flex flex-col items-center justify-center gap-0.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-[10px] font-bold text-slate-600">
                          {book.createdAt ? format(new Date(book.createdAt), 'dd/MM/yyyy', { locale: vi }) : 'N/A'}
                        </span>
                      </div>
                    </td>
                    <td className="px-8 py-5 text-center">
                      <div className="flex flex-col items-center justify-center gap-0.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-[10px] font-bold text-slate-600">
                          {borrowStats[book.id]?.lastDate ? format(new Date(borrowStats[book.id]!.lastDate!), 'dd/MM/yyyy', { locale: vi }) : 'N/A'}
                        </span>
                        {borrowStats[book.id]?.lastDate && (
                          <span className="text-[9px] text-slate-400 font-medium lowercase">
                            {format(new Date(borrowStats[book.id]!.lastDate!), 'HH:mm')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-8 py-5 text-center">
                      <span className={cn(
                        "px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-widest",
                        book.status === 'pending' ? "bg-amber-100 text-amber-700" :
                        book.status === 'approved' ? "bg-emerald-100 text-emerald-700" :
                        "bg-red-100 text-red-700"
                      )}>
                        {book.status === 'pending' ? 'Hàng chờ' : 
                         book.status === 'approved' ? 'Đã duyệt' : 'Từ chối'}
                      </span>
                    </td>
                    <td className="px-8 py-5 text-center">
                      <div className="flex flex-col items-center">
                        <p className={cn(
                          "text-sm font-black",
                          (book.available / book.quantity) >= 0.5 ? "text-emerald-600" :
                          (book.available / book.quantity) >= 0.2 ? "text-amber-600" : "text-red-600"
                        )}>
                          {book.available}/{book.quantity}
                        </p>
                        <div className="w-16 h-1.5 bg-slate-100 rounded-full mt-1.5 overflow-hidden ring-1 ring-slate-200">
                          <div 
                            className={cn(
                              "h-full rounded-full transition-all duration-1000 ease-out",
                              (book.available / book.quantity) >= 0.5 ? "bg-emerald-500" :
                              (book.available / book.quantity) >= 0.2 ? "bg-amber-500" : "bg-red-500"
                            )}
                            style={{ width: `${Math.min(100, Math.max(0, (book.available / book.quantity) * 100))}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-8 py-5 text-right">
                      <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                        {book.status === 'pending' && (
                          <>
                            <button 
                              onClick={() => handleUpdateBookStatus(book.id, book.title, 'approved')}
                              className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-emerald-700 transition-all shadow-sm"
                            >
                              Duyệt
                            </button>
                            <button 
                              onClick={() => handleUpdateBookStatus(book.id, book.title, 'rejected')}
                              className="px-3 py-1.5 bg-red-500 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-red-600 transition-all shadow-sm"
                            >
                              Từ chối
                            </button>
                          </>
                        )}
                        <button 
                          onClick={() => setHistoryBook(book)}
                          className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl transition-all"
                          title="Lịch sử mượn trả"
                        >
                          <Clock className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setSelectedBook(book)}
                          className="px-3 py-1.5 bg-blue-50 text-blue-600 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-blue-600 hover:text-white transition-all flex items-center gap-1.5 shadow-sm"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Chi tiết
                        </button>
                        <button 
                          onClick={() => handleEditBook(book)}
                          className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all"
                          title="Chỉnh sửa"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => handleDeleteBook(book.id, book.title)}
                          className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                          title="Xóa sách"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredBooks.length === 0 && (
                  <tr>
                    <td colSpan={12} className="px-8 py-20 text-center">
                      <div className="flex flex-col items-center gap-4">
                         <div className="p-6 bg-slate-50 rounded-full text-slate-300">
                           <Library className="w-12 h-12" />
                         </div>
                         <div className="space-y-1">
                           <p className="text-slate-500 font-bold">Chưa có đầu sách nào trong kho của bạn.</p>
                           <p className="text-slate-400 text-sm">Hãy bắt đầu bằng việc thêm những cuốn sách đầu tiên.</p>
                         </div>
                         <button 
                           onClick={() => {
                             setActiveTab('manual');
                             setIsModalOpen(true);
                           }}
                           className="flex items-center gap-2 px-8 py-3 bg-blue-600 text-white rounded-2xl text-sm font-black uppercase tracking-wider shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all font-sans mt-2"
                         >
                           <Plus className="w-4 h-4" /> Thêm sách ngay
                         </button>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6">
          {filteredBooks.map((book) => (
            <motion.div 
              key={book.id}
              layout
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              onClick={() => setSelectedBook(book)}
              className="bg-white rounded-[32px] p-4 border border-slate-100 shadow-sm hover:shadow-xl hover:shadow-blue-900/5 transition-all group relative overflow-hidden cursor-pointer"
            >
              <div className="aspect-[3/4] rounded-2xl bg-slate-50 mb-4 overflow-hidden relative shadow-inner">
                {book.coverUrl ? (
                  <img src={book.coverUrl} className="w-full h-full object-cover transition-transform group-hover:scale-110 duration-500" alt={book.title} />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Library className="w-12 h-12 text-slate-200" />
                  </div>
                )}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                  <button 
                    onClick={() => setSelectedBook(book)}
                    className="p-3 bg-white text-blue-600 rounded-2xl shadow-xl hover:scale-110 active:scale-95 transition-all"
                  >
                    <Eye className="w-6 h-6" />
                  </button>
                </div>
              </div>
              <h4 className="font-black text-slate-900 text-sm line-clamp-1 mb-1">{book.title}</h4>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mb-1">{book.author}</p>
              <p className="text-[9px] text-slate-400 font-mono mb-2">ISBN: {book.isbn || 'N/A'}</p>
              
              <div className="flex flex-wrap gap-1 mb-3">
                <span className={cn(
                  "px-2 py-0.5 rounded-lg text-[8px] font-black uppercase tracking-widest",
                  book.status === 'pending' ? "bg-amber-100 text-amber-700" :
                  book.status === 'approved' ? "bg-emerald-100 text-emerald-700" :
                  "bg-red-100 text-red-700"
                )}>
                  {book.status === 'pending' ? 'Đang chờ' : 
                   book.status === 'approved' ? 'Đã duyệt' : 'Từ chối'}
                </span>
                <span className="px-2 py-0.5 rounded-lg text-[8px] font-black uppercase tracking-widest bg-indigo-50 text-indigo-700">
                  {book.ageGroup || 'Tất cả'}
                </span>
              </div>

              {book.status === 'pending' && (
                <div className="flex gap-2 mb-3" onClick={(e) => e.stopPropagation()}>
                  <button 
                    onClick={() => handleUpdateBookStatus(book.id, book.title, 'approved')}
                    className="flex-1 py-1.5 bg-emerald-600 text-white rounded-lg text-[9px] font-black uppercase tracking-wider hover:bg-emerald-700 transition-all shadow-sm"
                  >
                    Duyệt
                  </button>
                  <button 
                    onClick={() => handleUpdateBookStatus(book.id, book.title, 'rejected')}
                    className="flex-1 py-1.5 bg-red-500 text-white rounded-lg text-[9px] font-black uppercase tracking-wider hover:bg-red-600 transition-all shadow-sm"
                  >
                    Từ chối
                  </button>
                </div>
              )}
              
              <div className="flex items-center justify-between">
                <div className="flex flex-col w-full pr-4">
                  <div className="flex items-center justify-between mb-1">
                    <span className={cn(
                      "text-[10px] font-black px-2 py-0.5 rounded-lg",
                      (book.available / book.quantity) >= 0.5 ? "text-emerald-700 bg-emerald-50" :
                      (book.available / book.quantity) >= 0.2 ? "text-amber-700 bg-amber-50" : "text-red-700 bg-red-50"
                    )}>
                      Sẵn có: {book.available}/{book.quantity}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-2 ring-1 ring-slate-100">
                    <div 
                      className={cn(
                        "h-full rounded-full transition-all duration-1000 ease-out",
                        (book.available / book.quantity) >= 0.5 ? "bg-emerald-500" :
                        (book.available / book.quantity) >= 0.2 ? "bg-amber-500" : "bg-red-500"
                      )}
                      style={{ width: `${Math.min(100, Math.max(0, (book.available / book.quantity) * 100))}%` }}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[9px] font-bold text-slate-400 pl-1">
                      ĐKCB: {book.registrationCodes && book.registrationCodes.length > 0 
                        ? (book.registrationCodes.length === 1 
                            ? book.registrationCodes[0] 
                            : `${book.registrationCodes[0]} (+${book.registrationCodes.length - 1})`)
                        : '0'}
                    </span>
                    <span className="text-[9px] font-black text-indigo-600 flex items-center gap-1">
                      <Bookmark className="w-2.5 h-2.5" />
                      {borrowStats[book.id]?.count || 0}
                    </span>
                  </div>
                </div>
                <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                  <button 
                    onClick={() => setHistoryBook(book)}
                    className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-slate-50 rounded-lg transition-all"
                    title="Lịch sử"
                  >
                    <Clock className="w-3.5 h-3.5" />
                  </button>
                  <button 
                    onClick={() => handleEditBook(book)}
                    className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-slate-50 rounded-lg transition-all"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button 
                    onClick={() => handleDeleteBook(book.id, book.title)}
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
          {filteredBooks.length === 0 && (
            <div className="col-span-full py-20 bg-white rounded-[40px] border border-slate-100 flex flex-col items-center gap-4">
              <div className="p-6 bg-slate-50 rounded-full text-slate-300">
                <Library className="w-12 h-12" />
              </div>
              <p className="text-slate-500 font-bold text-center">Không tìm thấy sách nào phù hợp.<br/><span className="text-slate-400 text-sm font-normal">Thêm sách mới hoặc điều chỉnh bộ lọc của bạn.</span></p>
              <button 
                onClick={() => {
                  setActiveTab('manual');
                  setIsModalOpen(true);
                }}
                className="flex items-center gap-2 px-8 py-3 bg-blue-600 text-white rounded-2xl text-sm font-black uppercase tracking-wider shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all font-sans mt-2"
              >
                <Plus className="w-4 h-4" /> Thêm sách mới
              </button>
            </div>
          )}
        </div>
      )}

      <BookDetailModal 
        book={selectedBook} 
        onClose={() => setSelectedBook(null)} 
        profile={profile}
        borrowCount={selectedBook ? (borrowStats[selectedBook.id]?.count || 0) : 0}
      />

      <AnimatePresence>
        {historyBook && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setHistoryBook(null)}
              className="absolute inset-0 bg-blue-950/60 backdrop-blur-md" 
            />
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-4xl bg-white rounded-[40px] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="p-8 border-b border-slate-100 flex items-center justify-between bg-white sticky top-0 z-10 shrink-0">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-16 bg-slate-100 rounded-xl overflow-hidden shadow-sm">
                    {historyBook.coverUrl && <img src={historyBook.coverUrl} className="w-full h-full object-cover" alt="" />}
                  </div>
                  <div>
                    <h3 className="text-2xl font-black text-blue-950 tracking-tight line-clamp-1">{historyBook.title}</h3>
                    <p className="text-slate-500 font-bold flex items-center gap-2">
                       <Clock className="w-4 h-4" /> Lịch sử mượn trả
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setHistoryBook(null)}
                  className="p-3 hover:bg-slate-100 rounded-2xl transition-colors text-slate-400"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-8 no-scrollbar">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                   <div className="p-6 bg-blue-50 rounded-3xl border border-blue-100">
                     <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-1">Tổng lượt mượn</p>
                     <p className="text-3xl font-black text-blue-600">{borrowStats[historyBook.id]?.count || 0}</p>
                   </div>
                   <div className="p-6 bg-emerald-50 rounded-3xl border border-emerald-100">
                     <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest mb-1">Hiện đang mượn</p>
                     <p className="text-3xl font-black text-emerald-600">
                       {borrowings.filter(b => b.bookId === historyBook.id && ['borrowed', 'overdue'].includes(b.status)).length}
                     </p>
                   </div>
                   <div className="p-6 bg-amber-50 rounded-3xl border border-amber-100">
                     <p className="text-[10px] font-black text-amber-400 uppercase tracking-widest mb-1">Lần cuối</p>
                     <p className="text-lg font-black text-amber-600">
                       {borrowStats[historyBook.id]?.lastDate 
                         ? format(new Date(borrowStats[historyBook.id]!.lastDate!), 'dd/MM/yyyy', { locale: vi })
                         : 'Chưa có dữ liệu'}
                     </p>
                   </div>
                </div>

                <div className="bg-slate-50 rounded-[32px] p-2 border border-slate-100">
                  <table className="w-full text-left">
                    <thead>
                      <tr>
                        <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Người mượn</th>
                        <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Ngày mượn</th>
                        <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Hạn trả</th>
                        <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Ngày trả</th>
                        <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white">
                      {borrowings.filter(b => b.bookId === historyBook.id)
                        .sort((a, b) => new Date(b.borrowDate).getTime() - new Date(a.borrowDate).getTime())
                        .map((b) => (
                          <tr key={b.id} className="group hover:bg-white transition-all rounded-xl">
                            <td className="px-6 py-4">
                              <div className="flex flex-col">
                                <span className="text-sm font-black text-slate-900">{b.userName}</span>
                                <span className="text-[10px] text-slate-400 font-mono">{b.userId}</span>
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <span className="text-xs font-bold text-slate-600">
                                {format(new Date(b.borrowDate), 'dd/MM/yyyy')}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <span className="text-xs font-bold text-slate-600">
                                {b.dueDate ? format(new Date(b.dueDate), 'dd/MM/yyyy') : 'N/A'}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <span className="text-xs font-bold text-slate-600">
                                {b.returnDate ? format(new Date(b.returnDate), 'dd/MM/yyyy') : '-'}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <span className={cn(
                                "px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest inline-block",
                                b.status === 'requested' ? "bg-amber-100 text-amber-700" :
                                b.status === 'borrowed' ? "bg-blue-100 text-blue-700" :
                                b.status === 'returned' ? "bg-emerald-100 text-emerald-700" :
                                b.status === 'overdue' ? "bg-red-100 text-red-700" :
                                "bg-slate-100 text-slate-700"
                              )}>
                                {b.status === 'requested' ? 'Chờ phê duyệt' : 
                                 b.status === 'borrowed' ? 'Đang mượn' :
                                 b.status === 'returned' ? 'Đã trả' :
                                 b.status === 'overdue' ? 'Quá hạn' : b.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      {borrowings.filter(b => b.bookId === historyBook.id).length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-6 py-12 text-center text-slate-400 italic">
                            Chưa có lịch sử mượn trả nào cho cuốn sách này.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              
              <div className="p-8 bg-slate-50 border-t border-slate-100 flex justify-between shrink-0">
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                   <div className="w-2 h-2 rounded-full bg-blue-600"></div>
                   Dữ liệu được cập nhật thời gian thực
                </div>
                <button 
                  onClick={() => setHistoryBook(null)}
                  className="px-8 py-3 bg-white text-slate-700 border border-slate-200 rounded-2xl text-sm font-black uppercase tracking-wider hover:bg-slate-100 transition-all shadow-sm"
                >
                  Đóng lại
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setIsModalOpen(false);
                setEditingBook(null);
              }}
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
                  <h3 className="text-2xl font-black text-blue-950 tracking-tight">
                    {editingBook ? 'Chỉnh sửa sách' : 'Thêm Sách Mới'}
                  </h3>
                  <div className="flex items-center gap-4 mt-4 overflow-x-auto pb-2 no-scrollbar">
                    {(['manual', 'search', 'ai'] as const).map(tab => (
                      <button 
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        className={cn(
                          "px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-2",
                          activeTab === tab ? "bg-blue-600 text-white shadow-lg shadow-blue-100" : "bg-slate-50 text-slate-500 hover:bg-slate-100"
                        )}
                      >
                        {tab === 'manual' && (
                          <>
                            <Edit2 className="w-3 h-3" />
                            Gõ tay
                          </>
                        )}
                        {tab === 'search' && (
                          <>
                            <Search className="w-3 h-3" />
                            Tìm Online / Barcode
                          </>
                        )}
                        {tab === 'ai' && (
                          <>
                            <Sparkles className="w-3 h-3" />
                            AI Scan (Chụp bìa)
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
                <button 
                  onClick={() => {
                    setIsModalOpen(false);
                    setEditingBook(null);
                  }}
                  className="p-3 hover:bg-slate-100 rounded-2xl transition-colors text-slate-400 self-start"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="p-8 max-h-[80vh] overflow-y-auto scrollbar-hide">
                {activeTab === 'ai' && (
                  <div className="space-y-8 mb-8">
                    <div className="text-center space-y-4">
                      <div className="w-20 h-20 bg-indigo-50 rounded-[32px] flex items-center justify-center mx-auto text-indigo-600 ring-8 ring-indigo-50/50">
                        <Camera className="w-10 h-10" />
                      </div>
                      <h4 className="text-xl font-black text-slate-900">Nhận diện sách bằng AI</h4>
                      <p className="text-sm text-slate-500 max-w-sm mx-auto">
                        Tải lên hoặc chụp ảnh bìa sách, Gemini AI sẽ tự động phân tích và điền thông tin cho bạn.
                      </p>
                    </div>

                    <label className={cn(
                      "flex flex-col items-center justify-center gap-4 w-full py-16 border-4 border-dashed rounded-[40px] transition-all cursor-pointer group",
                      isAnalyzing ? "border-indigo-200 bg-indigo-50/30 opacity-60 pointer-events-none" : "border-slate-100 bg-slate-50 hover:border-indigo-300 hover:bg-white hover:shadow-2xl hover:shadow-indigo-900/5"
                    )}>
                      {isAnalyzing ? (
                        <div className="flex flex-col items-center gap-4">
                          <Loader2 className="w-12 h-12 text-indigo-600 animate-spin" />
                          <p className="text-sm font-black text-indigo-600 uppercase tracking-widest animate-pulse">Đang phân tích bìa sách...</p>
                        </div>
                      ) : (
                        <>
                          <div className="p-6 bg-white rounded-[32px] shadow-lg group-hover:scale-110 transition-transform">
                            <Plus className="w-8 h-8 text-indigo-600" />
                          </div>
                          <p className="text-sm font-bold text-slate-400">Tải lên hoặc kéo thả ảnh bìa sách vào đây</p>
                        </>
                      )}
                      <input 
                        type="file" 
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFile(file);
                        }}
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-4 bg-blue-50 rounded-2xl flex items-start gap-4">
                        <div className="p-2 bg-white rounded-lg text-blue-600 shadow-sm">
                          <CheckCircle2 className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-[10px] font-black text-blue-900 uppercase tracking-widest mb-1">Độ chính xác cao</p>
                          <p className="text-[11px] text-blue-700 leading-tight">Nhận diện được hầu hết các loại sách phổ biến.</p>
                        </div>
                      </div>
                      <div className="p-4 bg-amber-50 rounded-2xl flex items-start gap-4">
                        <div className="p-2 bg-white rounded-lg text-amber-600 shadow-sm">
                          <Sparkles className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-[10px] font-black text-amber-900 uppercase tracking-widest mb-1">Tự động điền</p>
                          <p className="text-[11px] text-amber-700 leading-tight">Tác giả, tiêu đề, nhà xuất bản sẽ được tự động nhập.</p>
                        </div>
                      </div>
                    </div>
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
                           onClick={() => setIsScanning(false)}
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
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">ISBN</label>
                      <input 
                        type="text" 
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                        value={formData.isbn}
                        onChange={e => setFormData({...formData, isbn: e.target.value})}
                      />
                    </div>
                    <div className="space-y-2 col-span-1 md:col-span-2">
                       <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100 transition-all hover:bg-slate-100/50">
                         <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-blue-600 shadow-sm">
                           <Globe className="w-5 h-5" />
                         </div>
                         <div className="flex-1">
                           <h5 className="text-sm font-bold text-slate-900">Tính năng sách số / Tài liệu số</h5>
                           <p className="text-[10px] text-slate-500 font-medium tracking-tight">Kích hoạt nếu sách có phiên bản PDF hoặc tài liệu trực tiếp</p>
                         </div>
                         <button 
                           type="button"
                           onClick={() => setFormData({...formData, isDigital: !formData.isDigital})}
                           className={cn(
                             "w-12 h-6 rounded-full transition-all relative flex items-center px-1",
                             formData.isDigital ? "bg-blue-600" : "bg-slate-300"
                           )}
                         >
                           <motion.div 
                             animate={{ x: formData.isDigital ? 24 : 0 }}
                             className="w-4 h-4 bg-white rounded-full shadow-sm"
                           />
                         </button>
                       </div>
                    </div>

                    {formData.isDigital && (
                      <div className="space-y-2 col-span-1 md:col-span-2">
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Link truy cập tài liệu số (URL)</label>
                        <div className="relative group">
                          <Globe className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-blue-600" />
                          <input 
                            type="url" 
                            placeholder="https://example.com/ebook-link-or-pdf"
                            className="w-full pl-12 pr-4 py-4 bg-blue-50/30 border border-blue-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none font-bold"
                            value={formData.digitalUrl}
                            onChange={e => setFormData({...formData, digitalUrl: e.target.value})}
                          />
                        </div>
                      </div>
                    )}

                    <div className="space-y-2 col-span-1 md:col-span-2">
                       <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Ảnh bìa sách</label>
                       <div className="flex flex-col md:flex-row gap-4 items-start">
                          <div 
                            onDragOver={onDragOver}
                            onDragLeave={onDragLeave}
                            onDrop={onDrop}
                            className={cn(
                              "w-24 h-36 border-2 border-dashed rounded-2xl flex items-center justify-center overflow-hidden shrink-0 group relative transition-all",
                              isDragging ? "border-blue-500 bg-blue-50 scale-105" : "bg-slate-50 border-slate-200"
                            )}
                          >
                             {formData.coverUrl ? (
                               <>
                                 <img src={formData.coverUrl} className="w-full h-full object-cover transition-transform group-hover:scale-110" alt="Preview" />
                                 <button 
                                   type="button"
                                   onClick={() => setFormData({...formData, coverUrl: ''})}
                                   className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white"
                                 >
                                   <Trash2 className="w-5 h-5" />
                                 </button>
                               </>
                             ) : (
                               <Camera className="w-6 h-6 text-slate-300" />
                             )}
                          </div>
                          <div className="flex-1 space-y-3 w-full">
                             <div className="relative group">
                                <Plus className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-blue-600" />
                                <input 
                                  type="text" 
                                  placeholder="Dán link ảnh (URL)..."
                                  className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-xl text-sm focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                                  value={formData.coverUrl}
                                  onChange={e => setFormData({...formData, coverUrl: e.target.value})}
                                />
                             </div>
                             <div className="flex items-center gap-3">
                                <div className="h-px bg-slate-100 flex-1" />
                                <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest">Hoặc</span>
                                <div className="h-px bg-slate-100 flex-1" />
                             </div>
                             <label 
                               onDragOver={onDragOver}
                               onDragLeave={onDragLeave}
                               onDrop={onDrop}
                               className={cn(
                                 "flex items-center justify-center gap-2 w-full py-3 border-2 border-dashed rounded-xl text-sm font-bold transition-all cursor-pointer",
                                 isDragging ? "border-blue-500 bg-blue-50 text-blue-600" : "border-slate-200 text-slate-500 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50"
                               )}
                             >
                                <Plus className="w-4 h-4" /> Tải ảnh lên từ thiết bị
                                <input 
                                  type="file" 
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) handleFile(file);
                                  }}
                                />
                             </label>
                          </div>
                       </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Thể loại</label>
                      <select 
                        required
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none"
                        value={formData.category}
                        onChange={e => setFormData({...formData, category: e.target.value})}
                      >
                        {categories.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Phân loại phụ</label>
                      <select 
                        required
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none"
                        value={formData.subCategory}
                        onChange={e => setFormData({...formData, subCategory: e.target.value as any})}
                      >
                        {subCategories.map(sc => (
                           <option key={sc} value={sc}>{sc === 'SGK' ? 'Sách giáo khoa' : sc === 'Tham khảo' ? 'Sách tham khảo' : sc}</option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-2">
                       <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Vị trí kệ sách</label>
                       <input 
                         type="text" 
                         className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                         value={formData.location}
                         onChange={e => setFormData({...formData, location: e.target.value})}
                         placeholder="VD: Kệ A1, Tầng 2"
                       />
                    </div>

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
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Cấp học</label>
                      <select 
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none"
                        value={formData.ageGroup}
                        onChange={e => setFormData({...formData, ageGroup: e.target.value as any})}
                      >
                         {ageGroups.map(g => <option key={g} value={g}>{g}</option>)}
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

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Trạng thái duyệt</label>
                      <select 
                        required
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none appearance-none"
                        value={formData.status}
                        onChange={e => setFormData({...formData, status: e.target.value as any})}
                      >
                        <option value="pending">Đang chờ (Pending)</option>
                        <option value="approved">Đã duyệt (Approved)</option>
                        <option value="rejected">Từ chối (Rejected)</option>
                      </select>
                    </div>

                    <div className="space-y-2 col-span-1 md:col-span-2">
                       <label className="text-xs font-bold text-slate-500 uppercase tracking-widest pl-1">Mã đăng ký cá biệt (ĐKCB)</label>
                       <input 
                         type="text" 
                         placeholder="Nhập các mã cách nhau bằng dấu phẩy (VD: TV001, TV002). Để trống nếu muốn tự sinh theo số lượng."
                         className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-100 transition-all outline-none"
                         value={formData.registrationCodes}
                         onChange={e => setFormData({...formData, registrationCodes: e.target.value})}
                       />
                    </div>
                  </div>
                  <button 
                    type="submit"
                    className="w-full py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all"
                  >
                    {editingBook ? 'Cập nhật thông tin sách' : 'Lưu sách vào hệ thống'}
                  </button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Action Button for Mobile & Quick Desktop Access */}
      <motion.button
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        whileHover={{ scale: 1.1, rotate: 90 }}
        whileTap={{ scale: 0.9 }}
        onClick={() => {
          setEditingBook(null);
          setFormData({
            title: '',
            author: '',
            category: 'Khác',
            isbn: '',
            quantity: 1,
            location: '',
            description: '',
            coverUrl: '',
            publisher: '',
            publishYear: '',
            ageGroup: 'Tất cả' as any,
            type: 'paper' as any,
            subCategory: 'Tham khảo' as any,
            status: 'approved' as any,
            digitalUrl: '',
            registrationCodes: '',
            isDigital: false,
          });
          setActiveTab('search');
          setIsModalOpen(true);
        }}
        className="fixed bottom-8 right-8 w-16 h-16 bg-blue-600 text-white rounded-full shadow-2xl flex items-center justify-center z-50 group border-4 border-white"
        title="Thêm sách nhanh"
      >
        <Plus className="w-8 h-8 group-hover:scale-110 transition-transform" />
      </motion.button>
    </div>
  );
}
