// src/components/Nav.tsx
import React from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { Home, Users, User, LogOut, Cpu, ShieldAlert } from "lucide-react";
import NotificationDropdown from "./NotificationDropdown";
import { isAccountLocked } from "../services/accountUnlock";

const Nav: React.FC = () => {
  const { isAuthenticated, logout, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const isAdmin = user?.username === 'Enirrisky';

  const leftNavItems = [
    { path: "/", label: "HOME", icon: <Home size={18} />, alwaysShow: true },
    {
      path: "/arcade?botCount=3",
      label: "ARCADE",
      icon: <Cpu size={18} />,
      alwaysShow: true,
    },
    {
      path: isAccountLocked(user) ? "/unlock" : "/lobby",
      label: isAccountLocked(user) ? "UNLOCK" : "LOBBY",
      icon: <Users size={18} />,
      alwaysShow: false,
    },
  ];

  const filteredLeftItems = leftNavItems.filter(
    (item) => item.alwaysShow || isAuthenticated
  );

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  return (
    <nav className="w-full max-w-4xl mx-auto mb-6 flex items-center justify-between p-2 bg-slate-900/50 border border-slate-800 rounded-lg backdrop-blur-sm shadow-xl sm:flex-wrap relative z-50">
      <div className="flex gap-1">
        {filteredLeftItems.map((item) => {
          const isActive = item.path.includes('?') 
            ? location.pathname === item.path.split('?')[0]
            : location.pathname === item.path;
          return (
            <button
              key={item.path}
              aria-label={item.label}
              onClick={() => navigate(item.path)}
              className={`flex items-center gap-2 px-2 py-2 sm:px-4 rounded font-orbitron font-bold text-xs transition-all ${
                isActive
                  ? "bg-cyan-500 text-slate-950 shadow-[0_0_10px_rgba(6,182,212,0.5)]"
                  : "text-slate-400 hover:text-cyan-400 hover:bg-slate-800/50"
              }`}
            >
              {item.icon}
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex gap-1">
        {isAuthenticated ? (
          <>
            <NotificationDropdown />
            <button
              aria-label={user?.username || "Profile"}
              onClick={() => navigate("/profile")}
              className={`flex items-center gap-2 px-2 py-2 sm:px-4 rounded font-orbitron font-bold text-xs transition-all ${
                location.pathname === "/profile"
                  ? "bg-fuchsia-500 text-slate-950 shadow-[0_0_10px_rgba(217,70,239,0.5)]"
                  : "text-slate-400 hover:text-fuchsia-400 hover:bg-slate-800/50"
              }`}
            >
              <User size={18} />
              <span className="hidden sm:inline uppercase">{user?.username || "PROFILE"}</span>
            </button>
            {isAdmin && (
              <button
                aria-label="Admin"
                onClick={() => navigate("/admin")}
                className={`flex items-center gap-2 px-2 py-2 sm:px-4 rounded font-orbitron font-bold text-xs transition-all ${
                  location.pathname.startsWith("/admin")
                    ? "bg-red-500 text-slate-950 shadow-[0_0_10px_rgba(239,68,68,0.5)]"
                    : "text-slate-400 hover:text-red-400 hover:bg-slate-800/50"
                }`}
              >
                <ShieldAlert size={18} />
                <span className="hidden sm:inline">ADMIN</span>
              </button>
            )}
            <button
              onClick={handleLogout}
              aria-label="Logout"
              className="flex items-center gap-2 px-2 py-2 sm:px-4 text-slate-400 hover:text-rose-400 hover:bg-rose-900/10 rounded font-orbitron font-bold text-xs transition-all"
            >
              <LogOut size={18} />
              <span className="hidden sm:inline">LOGOUT</span>
            </button>
          </>
        ) : (
          <button
            aria-label="Login"
            onClick={() => navigate("/login")}
            className={`flex items-center gap-2 px-2 py-2 sm:px-4 rounded font-orbitron font-bold text-xs transition-all ${
              location.pathname === "/login"
                ? "bg-cyan-500 text-slate-950 shadow-[0_0_10px_rgba(6,182,212,0.5)]"
                : "text-slate-400 hover:text-cyan-400 hover:bg-slate-800/50"
            }`}
          >
            <Users size={18} />
            <span className="hidden sm:inline">LOGIN</span>
          </button>
        )}
      </div>
    </nav>
  );
};

export default Nav;
