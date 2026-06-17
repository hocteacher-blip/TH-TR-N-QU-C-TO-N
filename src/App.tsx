import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut, User } from 'firebase/auth';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { auth, db, logActivity } from './lib/firebase';
import { UserProfile, UserRole } from './types';
import { Loader2 } from 'lucide-react';
import { ToastProvider } from './context/ToastContext';
import { RegisterModal } from './components/RegisterModal';
import { BadgeCelebrationModal } from './components/BadgeCelebrationModal';
import { LandingPage } from './pages/LandingPage';
import { Dashboard } from './pages/Dashboard';

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  loading: true,
  signIn: async () => {},
  logout: async () => {},
});

export const useAuth = () => useContext(AuthContext);

const SUPER_ADMIN_EMAIL = 'hoc.teacher@gmail.com';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // States to facilitate badge earning celebration animations
  const [celebratingBadge, setCelebratingBadge] = useState<string | null>(null);
  const prevBadgesRef = useRef<string[] | null>(null);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setUser(user);
      if (user) {
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        const userEmail = (user.email || '').toLowerCase();
        const isSuperAdminEmail = SUPER_ADMIN_EMAIL.toLowerCase() === userEmail;

        let finalProfile: UserProfile;

        if (userDoc.exists()) {
          const currentData = userDoc.data() as UserProfile;
          
          if (currentData.status === 'locked') {
            await signOut(auth);
            alert('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.');
            setLoading(false);
            return;
          }

          // Auto-upgrade if email is SUPER_ADMIN_EMAIL but role is not superadmin
          if (isSuperAdminEmail && currentData.role !== 'superadmin') {
            finalProfile = { ...currentData, role: 'superadmin' as UserRole };
            await setDoc(doc(db, 'users', user.uid), finalProfile, { merge: true });
          } else {
            finalProfile = currentData;
          }
        } else {
          // New user logic
          finalProfile = {
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || 'Học sinh',
            role: isSuperAdminEmail ? 'superadmin' : 'student',
            status: 'active',
            readingPoints: 0,
            badges: [],
            isProfileComplete: false,
            photoURL: user.photoURL || '',
            createdAt: new Date().toISOString(),
          };
          await setDoc(doc(db, 'users', user.uid), finalProfile);
        }

        // Update last login & Log activity
        await setDoc(doc(db, 'users', user.uid), { lastLogin: new Date().toISOString() }, { merge: true });
        setProfile(finalProfile);
        
        await logActivity({
          userId: user.uid,
          userName: finalProfile.displayName,
          action: 'Đăng nhập',
          details: `Người dùng ${finalProfile.displayName} đăng nhập vào hệ thống`,
          type: 'auth'
        });

        // Setup real-time listener for profile updates so client stays fresh without full page reload
        unsubProfile = onSnapshot(doc(db, 'users', user.uid), (snapshot) => {
          if (snapshot.exists()) {
            setProfile(snapshot.data() as UserProfile);
          }
        });

      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      unsubscribe();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  // Monitor the profile badges list and trigger animation when a new badge is detected
  useEffect(() => {
    if (profile && profile.role === 'student') {
      const currentBadges = profile.badges || [];
      
      if (prevBadgesRef.current !== null) {
        // Find if any new badge was appended that was not present previously
        const newlyEarned = currentBadges.filter(b => !prevBadgesRef.current!.includes(b));
        if (newlyEarned.length > 0) {
          setCelebratingBadge(newlyEarned[0]);
        }
      }
      prevBadgesRef.current = currentBadges;
    } else {
      prevBadgesRef.current = null;
    }
  }, [profile?.badges, profile?.role]);

  const [isSigningIn, setIsSigningIn] = useState(false);

  const signIn = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    
    try {
      const provider = new GoogleAuthProvider();
      // Use signInWithPopup - if blocked, catch specifically
      await signInWithPopup(auth, provider);
    } catch (error: any) {
      if (error.code === 'auth/cancelled-popup-request' || error.code === 'auth/popup-closed-by-user') {
        console.log('Đăng nhập bị hủy bởi người dùng.');
      } else if (error.code === 'auth/popup-blocked') {
        alert('Trình duyệt của bạn đã chặn cửa sổ đăng nhập. Vui lòng bật cho phép "Pop-ups" ở thanh địa chỉ hoặc thử mở ứng dụng trong Tab mới (nút góc trên bên phải)');
      } else {
        console.error("Lỗi đăng nhập:", error);
        alert(`Có lỗi xảy ra khi đăng nhập: ${error.message}`);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const logout = async () => {
    await signOut(auth);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50">
        <Loader2 className="w-12 h-12 text-blue-600 animate-spin" />
        <p className="mt-4 text-slate-600 font-medium">Đang tải Thư viện số...</p>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, profile, loading, signIn, logout }}>
      <ToastProvider>
        <div className="min-h-screen bg-slate-50 font-sans text-slate-900">
          {profile ? <Dashboard /> : <LandingPage />}
          
          {profile && profile.role === 'student' && !profile.isProfileComplete && (
            <RegisterModal 
              profile={profile} 
              isOpen={true} 
              onComplete={(updatedProfile) => setProfile(updatedProfile)} 
            />
          )}

          {/* Golden Badge Celebration Pop & Rotate Effect */}
          <BadgeCelebrationModal 
            badgeName={celebratingBadge} 
            onClose={() => setCelebratingBadge(null)} 
          />
        </div>
      </ToastProvider>
    </AuthContext.Provider>
  );
}
