import { useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useBrand } from './brand.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Leaf from './pages/Leaf.jsx';

const Private = ({ children }) => (localStorage.getItem('token') ? children : <Navigate to="/login" />);

export default function App() {
  const brand = useBrand();
  useEffect(() => {
    const icon = document.querySelector('link[rel="icon"]');
    if (!icon) return;
    icon.dataset.def = icon.dataset.def || icon.href;
    icon.href = brand?.logo || icon.dataset.def;
  }, [brand]);

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Home />} />
      <Route path="/dashboard" element={<Private><Dashboard /></Private>} />
      <Route path="/leaf" element={<Private><Leaf /></Private>} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}
