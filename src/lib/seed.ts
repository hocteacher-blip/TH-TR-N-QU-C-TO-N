import { addDoc, collection } from 'firebase/firestore';
import { db } from './firebase';

const BOOKS = [
  {
    title: "Doraemon - Truyện ngắn",
    author: "Fujiko F. Fujio",
    category: "Truyện thiếu nhi",
    ageGroup: "Mầm non",
    quantity: 10,
    available: 10,
    location: "Kệ T1",
    description: "Bộ truyện về chú mèo máy đến từ tương lai.",
    coverUrl: "https://images.unsplash.com/photo-1544947950-fa07a98d237f?q=80&w=300&auto=format&fit=crop"
  },
  {
    title: "Toán lớp 5",
    author: "Bộ GD&ĐT",
    category: "Sách giáo khoa",
    ageGroup: "Tiểu học",
    quantity: 50,
    available: 50,
    location: "Kệ S1",
    description: "Sách giáo khoa Toán dành cho học sinh tiểu học lớp 5.",
    coverUrl: "https://images.unsplash.com/photo-1543002588-bfa74002ed7e?q=80&w=300&auto=format&fit=crop"
  },
  {
    title: "Harry Potter và Hòn đá Phù thủy",
    author: "J.K. Rowling",
    category: "Truyện thiếu nhi",
    ageGroup: "Tiểu học",
    quantity: 5,
    available: 5,
    location: "Kệ T5",
    description: "Chuyến phiêu lưu đầu tiên của Harry tại Hogwarts.",
    coverUrl: "https://images.unsplash.com/photo-1610466024868-9078226443d1?q=80&w=300&auto=format&fit=crop"
  }
];

export async function seedData() {
  const booksCol = collection(db, 'books');
  for (const book of BOOKS) {
    await addDoc(booksCol, {
      ...book,
      createdAt: new Date().toISOString()
    });
  }
  alert('Đã nạp dữ liệu mẫu thành công!');
}
