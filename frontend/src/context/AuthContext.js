import React, { createContext, useContext, useState, useCallback } from 'react';
// Supabase is currently mocked — using a local fake user instead
// import { supabase } from '../supabase';

const AuthContext = createContext({});

export const useAuth = () => useContext(AuthContext);

// Fake user so the app skips the login screen
const MOCK_USER = {
  id: 'local-dev-user',
  email: 'dev@avnpdetect.local',
  user_metadata: { full_name: 'Developer' },
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(MOCK_USER);
  const loading = false; // no loading needed

  const signIn = useCallback(async (email, password) => {
    // Accept any credentials in dev mode
    setUser(MOCK_USER);
    return { user: MOCK_USER };
  }, []);

  const signUp = useCallback(async (email, password, metadata = {}) => {
    setUser(MOCK_USER);
    return { user: MOCK_USER };
  }, []);

  const signOut = useCallback(async () => {
    // In mock mode, just reload to "log out"
    setUser(null);
  }, []);

  const value = { user, loading, signIn, signUp, signOut };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
