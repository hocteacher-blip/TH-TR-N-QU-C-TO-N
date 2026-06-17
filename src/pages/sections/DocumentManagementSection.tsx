import React, { useState } from 'react';
import { motion } from 'motion/react';
import { FileStack, Search, Filter, Plus, FileText, Download, Trash2, Eye } from 'lucide-react';

export function DocumentManagementSection() {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Tất cả danh mục');

  const documents = [
    { 
      id: '1', 
      title: 'Quy trình mượn trả sách', 
      category: 'Quy định', 
      size: '2.4 MB', 
      date: '2024-03-20', 
      format: 'PDF',
      content: 'Tài liệu này hướng dẫn chi tiết các bước mượn và trả sách tại thư viện, bao gồm thời hạn và các mức phạt.'
    },
    { 
      id: '2', 
      title: 'Danh mục sách mới nhập T4/2024', 
      category: 'Báo cáo', 
      size: '1.2 MB', 
      date: '2024-04-05', 
      format: 'XLSX',
      content: 'Danh sách các đầu sách mới được nhập vào kho trong tháng 4 năm 2024, phân loại theo chủ đề và tác giả.'
    },
    { 
      id: '3', 
      title: 'Kế hoạch phát triển văn hóa đọc', 
      category: 'Kế hoạch', 
      size: '5.6 MB', 
      date: '2024-01-15', 
      format: 'DOCX',
      content: 'Kế hoạch hành động nhằm thúc đẩy thói quen đọc sách trong học sinh, bao gồm các hội thi và ngày hội đọc sách.'
    },
    { 
      id: '4', 
      title: 'Hướng dẫn sử dụng thư viện số', 
      category: 'Hướng dẫn', 
      size: '3.8 MB', 
      date: '2024-02-10', 
      format: 'PDF',
      content: 'Cẩm nang hướng dẫn học sinh và giáo viên cách truy cập và tìm kiếm tài liệu trên nền tảng thư viện điện tử.'
    },
  ];

  const filteredDocuments = documents.filter(doc => {
    const matchesSearch = 
      doc.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
      doc.content.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = categoryFilter === 'Tất cả danh mục' || doc.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-black text-slate-900 tracking-tight">Quản lý tài liệu</h2>
          <p className="text-slate-500 font-medium">Quản lý hệ thống tài liệu nội bộ và các văn bản liên quan</p>
        </div>
        <button className="flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-2xl font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-100 active:scale-95">
          <Plus className="w-5 h-5" />
          Tải lên tài liệu
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="md:col-span-2 relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
          <input 
            type="text"
            placeholder="Tìm kiếm tài liệu hoặc nội dung..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-12 pr-4 py-4 bg-white border border-slate-100 rounded-2xl focus:outline-none focus:ring-4 focus:ring-blue-50 transition-all shadow-sm"
          />
        </div>
        <div className="relative">
          <Filter className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
          <select 
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full pl-12 pr-10 py-4 bg-white border border-slate-100 rounded-2xl focus:outline-none focus:ring-4 focus:ring-blue-50 transition-all shadow-sm appearance-none cursor-pointer"
          >
            <option>Tất cả danh mục</option>
            <option>Quy định</option>
            <option>Báo cáo</option>
            <option>Kế hoạch</option>
            <option>Hướng dẫn</option>
          </select>
        </div>
        <div className="relative hidden md:block text-right">
            <span className="text-slate-400 text-xs font-bold uppercase tracking-widest leading-[64px]">
                Tổng số: {filteredDocuments.length} tài liệu
            </span>
        </div>
      </div>

      <div className="bg-white rounded-[32px] border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50/50 border-b border-slate-100">
                <th className="px-6 py-5 text-left text-[10px] font-black text-slate-400 uppercase tracking-widest">Tên tài liệu</th>
                <th className="px-6 py-5 text-left text-[10px] font-black text-slate-400 uppercase tracking-widest">Danh mục</th>
                <th className="px-6 py-5 text-left text-[10px] font-black text-slate-400 uppercase tracking-widest">Kích thước</th>
                <th className="px-6 py-5 text-left text-[10px] font-black text-slate-400 uppercase tracking-widest">Ngày tạo</th>
                <th className="px-6 py-5 text-right text-[10px] font-black text-slate-400 uppercase tracking-widest">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filteredDocuments.map((doc) => (
                <motion.tr 
                  key={doc.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="group hover:bg-slate-50/50 transition-colors"
                >
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-blue-50 rounded-xl">
                        <FileText className="w-5 h-5 text-blue-600" />
                      </div>
                      <div>
                        <p className="font-bold text-slate-900 group-hover:text-blue-600 transition-colors">{doc.title}</p>
                        <p className="text-[10px] text-slate-400 font-medium uppercase tracking-tighter">{doc.format} • {doc.content.substring(0, 50)}...</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="px-3 py-1 bg-slate-100 text-slate-600 rounded-full text-xs font-bold ring-1 ring-slate-200/50">
                      {doc.category}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm font-medium text-slate-500">
                    {doc.size}
                  </td>
                  <td className="px-6 py-4 text-sm font-medium text-slate-500">
                    {doc.date}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-end gap-2">
                      <button className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all" title="Xem">
                        <Eye className="w-5 h-5" />
                      </button>
                      <button className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all" title="Tải xuống">
                        <Download className="w-5 h-5" />
                      </button>
                      <button className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all" title="Xóa">
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </td>
                </motion.tr>
              ))}
              {filteredDocuments.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-slate-400 italic font-medium">
                    Không tìm thấy tài liệu nào khớp với từ khóa "{searchTerm}"
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
