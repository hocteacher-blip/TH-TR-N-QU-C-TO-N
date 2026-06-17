import { useState, useEffect } from 'react';
import { collection, query, orderBy, onSnapshot, where, getDocs, addDoc, updateDoc, doc, serverTimestamp, getDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Book, Borrowing, UserProfile, SchoolClass, Badge } from '../types';

export function useBooks() {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, 'books'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Book[];
      setBooks(data);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  return { books, loading };
}

export function useBadges() {
  const [badges, setBadges] = useState<Badge[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, 'badges'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Badge[];
      setBadges(data);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  return { badges, loading };
}

export function useBorrowings(userId?: string) {
  const [borrowings, setBorrowings] = useState<Borrowing[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let q;
    if (userId) {
      q = query(collection(db, 'borrowings'), where('userId', '==', userId), orderBy('borrowDate', 'desc'));
    } else {
      q = query(collection(db, 'borrowings'), orderBy('borrowDate', 'desc'));
    }
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Borrowing[];
      setBorrowings(data);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [userId]);

  return { borrowings, loading };
}

export function useUsers(role?: string) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (role === 'admin' || role === 'superadmin' || role === 'teacher') {
      const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const data = snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() })) as UserProfile[];
        setUsers(data);
        setLoading(false);
      });
      return () => unsubscribe();
    }
  }, [role]);

  const deleteAccount = async (uid: string) => {
    await deleteDoc(doc(db, 'users', uid));
  };

  const generateStudentId = async (uid: string, prefix: string = 'HS') => {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return;
    
    // Simple ID generation for demo
    const newId = `${prefix}${Math.floor(1000 + Math.random() * 9000)}`;
    await updateDoc(userRef, { studentId: newId });
  };

  return { users, loading, deleteAccount, generateStudentId };
}

export function useStats(role?: string) {
  const [stats, setStats] = useState({
    totalBooks: 0,
    digitalBooks: 0,
    paperBooks: 0,
    activeBorrowings: 0,
    totalStudents: 0,
    pendingRequests: 0,
    digitalAccessCount: 0
  });

  useEffect(() => {
    const unsubBooks = onSnapshot(collection(db, 'books'), (snap) => {
      const total = snap.size;
      const digital = snap.docs.filter(d => {
        const data = d.data();
        return data.type === 'digital' || data.isDigital === true;
      }).length;
      const paper = total - digital;
      
      const totalViews = snap.docs.reduce((sum, d) => sum + (d.data().viewCount || 0), 0);

      setStats(prev => ({ 
        ...prev, 
        totalBooks: total,
        digitalBooks: digital,
        paperBooks: paper,
        digitalAccessCount: totalViews
      }));
    });

    let unsubBorrow = () => {};
    let unsubUsers = () => {};
    let unsubReq = () => {};

    if (role === 'teacher' || role === 'admin' || role === 'superadmin') {
      unsubBorrow = onSnapshot(query(collection(db, 'borrowings'), where('status', '==', 'borrowed')), (snap) => {
        setStats(prev => ({ ...prev, activeBorrowings: snap.size }));
      });
      unsubUsers = onSnapshot(query(collection(db, 'users'), where('role', '==', 'student')), (snap) => {
        setStats(prev => ({ ...prev, totalStudents: snap.size }));
      });
      unsubReq = onSnapshot(query(collection(db, 'borrowings'), where('status', '==', 'requested')), (snap) => {
        setStats(prev => ({ ...prev, pendingRequests: snap.size }));
      });
    }

    return () => {
      unsubBooks();
      unsubBorrow();
      unsubUsers();
      unsubReq();
    };
  }, [role]);

  return stats;
}
