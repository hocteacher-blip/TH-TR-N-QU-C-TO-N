export type UserRole = 'superadmin' | 'admin' | 'teacher' | 'student';
export type UserStatus = 'active' | 'locked';

export interface Badge {
  id: string;
  name: string;
  description: string;
  iconName: string;
  pointsRequired?: number;
  borrowCountRequired?: number;
  otherCriteria?: string;
  color?: string;
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  classId?: string;
  gender?: 'Nam' | 'Nữ' | 'Khác';
  isProfileComplete?: boolean;
  photoURL?: string;
  studentId?: string;
  readingPoints: number;
  badges: string[];
  wishlist?: string[];
  interests?: string[];
  isVIP?: boolean;
  lifetimeBorrowings?: number;
  createdAt: string;
  lastLogin?: string;
}

export type BookType = 'paper' | 'digital';
export type BookSubCategory = 'SGK' | 'Tham khảo' | 'Nghiệp vụ' | 'Video bài giảng';

export interface Book {
  id: string;
  title: string;
  author: string;
  category: string;
  type: BookType;
  subCategory: BookSubCategory;
  isbn?: string;
  registrationCodes?: string[]; // Mã đăng ký cá biệt
  quantity: number;
  available: number;
  damagedCount: number;
  lostCount: number;
  location: string;
  coverUrl?: string;
  description?: string;
  comments?: {
    userId: string;
    userName: string;
    userPhotoURL?: string;
    text: string;
    timestamp: string;
  }[];
  isDigital: boolean;
  digitalUrl?: string; // PDF link or Video link
  publisher?: string;
  publishYear?: string;
  ageGroup?: 'Tất cả' | 'Mầm non' | 'Tiểu học' | 'Trung học cơ sở' | 'Trung học phổ thông';
  viewCount?: number;
  cardColor?: string;
  ratings?: {
    userId: string;
    rating: number;
    timestamp: string;
  }[];
  averageRating?: number;
  totalRatings?: number;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface InventoryLog {
  id: string;
  type: 'import' | 'export';
  bookId: string;
  bookTitle: string;
  quantity: number;
  date: string;
  note?: string;
  operatorId: string;
  operatorName: string;
}

export interface EducationDoc {
  id: string;
  title: string;
  docNumber: string;
  issueDate: string;
  content: string;
  fileUrl?: string;
  category: 'policy' | 'guide' | 'report' | 'other';
  status: 'draft' | 'published';
  createdBy: string;
  createdAt: string;
}

export interface Borrowing {
  id: string;
  bookId: string;
  bookTitle: string;
  userId: string;
  userName: string;
  borrowDate: string;
  dueDate: string;
  returnDate?: string;
  status: 'requested' | 'borrowed' | 'returned' | 'overdue' | 'lost' | 'rejected';
  penaltyAmount?: number;
  approvedBy?: string;
  notes?: string;
}

export interface ActivityLog {
  id: string;
  userId: string;
  userName: string;
  action: string;
  details: string;
  timestamp: string;
  type: 'auth' | 'book' | 'borrow' | 'admin' | 'report';
}

export interface BookReport {
  id: string;
  bookId: string;
  bookTitle: string;
  userId: string;
  userName: string;
  reason: string;
  details?: string;
  status: 'pending' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface WarehouseTemplate {
  id: string;
  title: string;
  description?: string;
  type: 'entry' | 'exit' | 'other';
  fileUrl: string;
  status: 'draft' | 'published';
  userId: string;
  uploadedBy: string;
  createdAt: string;
}

export interface SchoolClass {
  id: string;
  name: string;
  grade: string;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'error';
  active: boolean;
  createdAt: string;
}

export interface PartnerLibrary {
  id: string;
  name: string;
  description: string;
  url: string;
  logoUrl?: string;
  createdAt: string;
}

export interface BookProposal {
  id: string;
  userId: string;
  userName: string;
  title: string;
  author?: string;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNotes?: string;
  createdAt: string;
}

export interface ReadingLog {
  id: string;
  userId: string;
  userName: string;
  bookTitle: string;
  author?: string;
  pagesRead: number;
  timeSpent?: number; // in minutes
  review?: string;
  timestamp: string;
  status: 'pending' | 'approved' | 'rejected';
}
