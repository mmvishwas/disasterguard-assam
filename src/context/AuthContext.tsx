import React, { createContext, useContext, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';

interface AuthContextValue {
  user: User | null;
  idToken: string | null;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  idToken: null,
  loading: false,
  authError: null,
  signInWithGoogle: async () => {},
  logout: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Keep references to Firebase functions so sign-in still works if Firebase loaded
  const [firebaseReady, setFirebaseReady] = useState(false);
  const firebaseRef = React.useRef<{
    auth: any;
    googleAuthProvider: any;
    onAuthStateChanged: any;
    signInWithPopup: any;
    signOut: any;
  } | null>(null);

  useEffect(() => {
    let unsubscribe: (() => void) | null = null;

    // 2-second timeout: if Firebase doesn't respond, show the app anyway
    const authTimeout = setTimeout(() => {
      if (loading) {
        console.warn('DisasterGuard: Firebase Auth timeout — showing app without authentication.');
        setLoading(false);
      }
    }, 2000);

    // Dynamically import Firebase to avoid crashing on misconfigured projects
    import('../lib/firebase.ts')
      .then(async (mod) => {
        const { auth, googleAuthProvider } = mod;
        const { onAuthStateChanged, signInWithPopup, signOut } = await import('firebase/auth');

        firebaseRef.current = { auth, googleAuthProvider, onAuthStateChanged, signInWithPopup, signOut };
        setFirebaseReady(true);

        unsubscribe = onAuthStateChanged(auth, async (firebaseUser: User | null) => {
          clearTimeout(authTimeout);
          setUser(firebaseUser);
          if (firebaseUser) {
            try {
              const token = await firebaseUser.getIdToken();
              setIdToken(token);
              const apiBaseUrl =
                (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE_URL) || '';
              await fetch(`${apiBaseUrl}/api/auth/sync`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ name: firebaseUser.displayName }),
              }).catch(() => {}); // Non-fatal
            } catch (err) {
              console.warn('DisasterGuard: Auth token sync warning:', err);
            }
          } else {
            setIdToken(null);
          }
          setLoading(false);
        });
      })
      .catch((err) => {
        clearTimeout(authTimeout);
        console.warn('DisasterGuard: Firebase failed to initialize —', err?.message || err);
        setAuthError('Firebase Auth is unavailable. Platform running in public read-only mode.');
        setLoading(false);
      });

    return () => {
      clearTimeout(authTimeout);
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const signInWithGoogle = async () => {
    if (!firebaseRef.current) {
      setAuthError('Firebase Auth is not configured for this environment. The platform will run in read-only mode.');
      return;
    }
    setAuthError(null);
    try {
      const { auth, googleAuthProvider, signInWithPopup } = firebaseRef.current;
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Google Sign-In window was closed before completing authentication.');
        return;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError('Sign-in popup was blocked by the browser. Please allow popups for this site and try again.');
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        setAuthError('localhost is not an authorised domain for this Firebase project. Add it in Firebase Console → Authentication → Settings → Authorised domains.');
        return;
      }
      setAuthError(err?.message || 'Sign-in could not be completed.');
    }
  };

  const logout = async () => {
    if (!firebaseRef.current) return;
    setAuthError(null);
    try {
      const { auth, signOut } = firebaseRef.current;
      await signOut(auth);
      setIdToken(null);
    } catch (err: any) {
      setAuthError(err.message || 'Sign-out failed.');
    }
  };

  // Show a loading screen while Firebase initialises (max 2 seconds)
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B1120]">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-slate-400 text-sm font-medium">Initialising DisasterGuard…</p>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, idToken, loading, authError, signInWithGoogle, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
