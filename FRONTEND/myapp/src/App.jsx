import { useCallback, useEffect, useState } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";

import API from "./api/axios";
import Footer from "./components/Footer";
import About from "./pages/About";
import Analytics from "./pages/Analytics";
import Auth from "./pages/Auth";
import Budget from "./pages/Budget";
import Contact from "./pages/Contact";
import Dashboard from "./pages/Dashboard";
import Features from "./pages/Features";
import Home from "./pages/Home";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Navbar from "./pages/Navbar";
import Pricing from "./pages/Pricing";
import Profile from "./pages/Profile";
import Register from "./pages/Register";
import Settings from "./pages/Settings";
import Transactions from "./pages/Transactions";

function ProtectedLayout() {
  return <Outlet />;
}

function App() {
  const location = useLocation();
  const [token, setToken] = useState(localStorage.getItem("token") || null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const handleLogout = useCallback(() => {
    void API.post("/auth/logout").catch(() => {});
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    delete API.defaults.headers.common["Authorization"];
    setToken(null);
    setUser(null);
    window.dispatchEvent(new Event("finance-auth-change"));
    window.history.replaceState(null, "", "/login");
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, []);

  useEffect(() => {
    const bootstrapAuth = async () => {
      const savedToken = localStorage.getItem("token");

      if (savedToken) {
        API.defaults.headers.common["Authorization"] = `Bearer ${savedToken}`;
        try {
          const response = await API.get("/auth/me");
          if (response.data.success) {
            setUser(response.data.user);
            setToken(savedToken);
          } else {
            handleLogout();
          }
        } catch (error) {
          console.error("Session verification failed:", error);
          handleLogout();
        }
      }

      setLoading(false);
    };

    bootstrapAuth();
  }, [handleLogout]);

  const handleAuthSuccess = (newToken, newUser) => {
    localStorage.setItem("token", newToken);
    localStorage.setItem("user", JSON.stringify(newUser));
    API.defaults.headers.common["Authorization"] = `Bearer ${newToken}`;
    setToken(newToken);
    setUser(newUser);
    window.dispatchEvent(new Event("finance-auth-change"));
  };

  if (loading) {
    return (
      <div
        style={{
          height: "100vh",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        Verifying Integrity Vault...
      </div>
    );
  }

  return (
    <>
      {token && location.pathname !== "/" && (
        <div className="container pt-4">
          <Navbar user={user} onLogout={handleLogout} />
        </div>
      )}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/features" element={<Features />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/contact" element={<Contact />} />
        <Route
          path="/login"
          element={
            token ? <Navigate to="/dashboard" replace /> : <Login onAuthSuccess={handleAuthSuccess} />
          }
        />
        <Route
          path="/register"
          element={
            token ? <Navigate to="/dashboard" replace /> : <Register onAuthSuccess={handleAuthSuccess} />
          }
        />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password/:token" element={<ResetPassword />} />
        <Route
          path="/auth"
          element={
            token ? (
              <Navigate to="/dashboard" replace />
            ) : (
              <Auth onAuthSuccess={handleAuthSuccess} />
            )
          }
        />

        <Route
          element={
            token ? (
              <ProtectedLayout />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        >
          <Route
            path="/dashboard"
            element={<Dashboard user={user} setUser={setUser} />}
          />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/analytics" element={<Analytics user={user} />} />
          <Route path="/budget" element={<Budget user={user} setUser={setUser} />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/settings" element={<Settings />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
      <Footer />
    </>
  );
}

export default App;
