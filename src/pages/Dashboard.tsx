import React, { useState, useEffect } from 'react';
import { Navbar } from '../components/Navbar';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../App';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { ReportBookModal } from '../components/ReportBookModal';
import { LibraryChatbot } from '../components/LibraryChatbot';
import { DashboardHome } from './sections/DashboardHome';
import { BooksSection } from './sections/BooksSection';
import { BookManagementSection } from './sections/BookManagementSection';
import { BorrowingsSection } from './sections/BorrowingsSection';
import { AdminSection } from './sections/AdminSection';
import { ReadingCompetitionSection } from './sections/ReadingCompetitionSection';
import { ProposalsSection } from './sections/ProposalsSection';
import { InventorySection } from './sections/InventorySection';
import { EducationSection } from './sections/EducationSection';
import { WarehouseTemplatesSection } from './sections/WarehouseTemplatesSection';
import { UserManagementSection } from './sections/UserManagementSection';
import { DocumentManagementSection } from './sections/DocumentManagementSection';
import { PartnerManagementSection } from './sections/PartnerManagementSection';

export function Dashboard() {
  const { profile } = useAuth();
  const [activeTab, setActiveTab] = useState('home');
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportInitialBookId, setReportInitialBookId] = useState<string | undefined>(undefined);
  const [reportInitialBookTitle, setReportInitialBookTitle] = useState<string | undefined>(undefined);

  const openReportModal = (id?: string, title?: string) => {
    setReportInitialBookId(id);
    setReportInitialBookTitle(title);
    setIsReportModalOpen(true);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('bookId')) {
      setActiveTab('books');
    }
  }, []);

  const renderSection = () => {
    switch (activeTab) {
      case 'home': return <DashboardHome onOpenReport={() => openReportModal()} setActiveTab={setActiveTab} />;
      case 'competition': return <ReadingCompetitionSection />;
      case 'books': return <BooksSection onOpenReport={(id, title) => openReportModal(id, title)} />;
      case 'manage-books': return <BookManagementSection />;
      case 'inventory': return <InventorySection />;
      case 'templates': return <WarehouseTemplatesSection />;
      case 'education': return <EducationSection />;
      case 'user-management': return <UserManagementSection />;
      case 'documents': return <DocumentManagementSection />;
      case 'partner-management': return <PartnerManagementSection />;
      case 'my-borrowings': return <BorrowingsSection defaultMainTab="history" onOpenReport={(id, title) => openReportModal(id, title)} />;
      case 'manage-borrowings': return <BorrowingsSection isAdminView onOpenReport={(id, title) => openReportModal(id, title)} />;
      case 'proposals': return <ProposalsSection />;
      case 'admin': return <AdminSection />;
      default: return <DashboardHome onOpenReport={() => openReportModal()} setActiveTab={setActiveTab} />;
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Navbar 
        activeTab={activeTab} 
        setActiveTab={setActiveTab} 
        onOpenReport={() => openReportModal()}
      />
      
      <main className="flex-1 ml-64 p-8 relative">
        <div className="max-w-7xl mx-auto mb-6">
          <AnnouncementBanner />
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10, filter: 'blur(10px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -10, filter: 'blur(10px)' }}
            transition={{ duration: 0.3, ease: 'easeInOut' }}
            className="max-w-7xl mx-auto"
          >
            {activeTab === 'home' && <DashboardHome onOpenReport={() => openReportModal()} setActiveTab={setActiveTab} />}
            {activeTab === 'competition' && <ReadingCompetitionSection />}
            {activeTab === 'books' && <BooksSection onOpenReport={(id, title) => openReportModal(id, title)} />}
            {activeTab === 'manage-books' && <BookManagementSection />}
            {activeTab === 'inventory' && <InventorySection />}
            {activeTab === 'templates' && <WarehouseTemplatesSection />}
            {activeTab === 'education' && <EducationSection />}
            {activeTab === 'user-management' && <UserManagementSection />}
            {activeTab === 'documents' && <DocumentManagementSection />}
            {activeTab === 'partner-management' && <PartnerManagementSection />}
            {activeTab === 'my-borrowings' && <BorrowingsSection defaultMainTab="history" onOpenReport={(id, title) => openReportModal(id, title)} />}
            {activeTab === 'manage-borrowings' && <BorrowingsSection isAdminView onOpenReport={(id, title) => openReportModal(id, title)} />}
            {activeTab === 'proposals' && <ProposalsSection />}
            {activeTab === 'admin' && <AdminSection />}
          </motion.div>
        </AnimatePresence>
      </main>

      <ReportBookModal 
        isOpen={isReportModalOpen} 
        onClose={() => {
          setIsReportModalOpen(false);
          setReportInitialBookId(undefined);
          setReportInitialBookTitle(undefined);
        }} 
        profile={profile}
        initialBookId={reportInitialBookId}
        initialBookTitle={reportInitialBookTitle}
      />

      {/* Floating Library AI Chatbot */}
      <LibraryChatbot />
    </div>
  );
}
