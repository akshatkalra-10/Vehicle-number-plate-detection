import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { supabase } from './supabase';

import Sidebar from './components/Layout/Sidebar';
import TopBar from './components/Layout/TopBar';

import Login from './pages/Auth/Login';
import Signup from './pages/Auth/Signup';
import Dashboard from './pages/Dashboard';
import Detect from './pages/Detect';
import LiveDetection from './pages/LiveDetection';
import History from './pages/History';
import Watchlist from './pages/Watchlist';
import Analytics from './pages/Analytics';

import './App.css';

/* ─── Protected Route Wrapper ─── */
function ProtectedRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-slate-400 text-sm">Loading...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

/* ─── Main Layout with Sidebar + TopBar ─── */
function AppLayout() {
  const { user } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => window.innerWidth < 1024
  );
  const [alertCount, setAlertCount] = useState(0);
  const [alerts, setAlerts] = useState([]);

  // Load alerts
  useEffect(() => {
    if (!user) return;
    loadAlerts();
    // Poll alerts every 30 seconds
    const interval = setInterval(loadAlerts, 30000);
    return () => clearInterval(interval);
  }, [user]);

  const loadAlerts = async () => {
    try {
      const { data, error } = await supabase
        .from('alerts')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20);

      if (error) throw error;
      setAlerts(data || []);
      setAlertCount((data || []).filter(a => !a.acknowledged).length);
    } catch (err) {
      console.error('Alert load error:', err);
    }
  };

  const handleAcknowledgeAlert = async (alertId) => {
    try {
      await supabase.from('alerts').update({ acknowledged: true }).eq('id', alertId);
      setAlerts(prev => prev.map(a => a.id === alertId ? { ...a, acknowledged: true } : a));
      setAlertCount(prev => Math.max(0, prev - 1));
    } catch (err) {
      console.error('Acknowledge error:', err);
    }
  };

  const toggleSidebar = () => setSidebarCollapsed(prev => !prev);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors duration-300">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={toggleSidebar}
        alertCount={alertCount}
      />
      <TopBar
        onMenuToggle={toggleSidebar}
        sidebarCollapsed={sidebarCollapsed}
        alertCount={alertCount}
        alerts={alerts}
        onAcknowledgeAlert={handleAcknowledgeAlert}
      />
      <main className={`transition-all duration-300 ${sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-72'} pt-4 pb-8 px-4 sm:px-6 lg:px-8`}>
        <Outlet />
      </main>
    </div>
  );
}

/* ─── App Root ─── */
function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />

            {/* Protected routes */}
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route path="/" element={<Dashboard />} />
                <Route path="/detect" element={<Detect />} />
                <Route path="/live" element={<LiveDetection />} />
                <Route path="/history" element={<History />} />
                <Route path="/watchlist" element={<Watchlist />} />
                <Route path="/analytics" element={<Analytics />} />
              </Route>
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
