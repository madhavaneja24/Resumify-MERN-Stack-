import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AssistantProvider } from './context/AssistantContext';
import Navbar from './components/Navbar';
import AIChatbox from './components/AIChatbox';
import Landing from './pages/Landing';
import { LoginPage, RegisterPage } from './pages/Auth';
import Dashboard from './pages/Dashboard';
import Builder from './pages/Builder';
import ATSChecker from './pages/ATS';
import './index.css';

const PrivateRoute = ({ children }) => {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
};

function AppRoutes() {
  const { user } = useAuth();
  return (
    <>
      <Navbar />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
        <Route path="/builder" element={<PrivateRoute><Builder /></PrivateRoute>} />
        <Route path="/builder/:id" element={<PrivateRoute><Builder /></PrivateRoute>} />
        <Route path="/ats" element={<PrivateRoute><ATSChecker /></PrivateRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <AIChatbox key={user?.token || 'guest'} />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AssistantProvider>
        <BrowserRouter>
          <AppRoutes />
          <Toaster position="top-center" toastOptions={{ style: { background:'#111318', color:'#e8eaf0', border:'1px solid #1e2230', maxWidth:'92vw' } }} />
        </BrowserRouter>
      </AssistantProvider>
    </AuthProvider>
  );
}
