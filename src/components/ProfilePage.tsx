import React, { useState, useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";
import Nav from "./Nav";
import {
  User,
  Mail,
  Shield,
  Calendar,
  Award,
  Play,
  ChevronRight,
} from "lucide-react";
import { API_BASE_URL } from "../../constants";
import { useNavigate } from "react-router-dom";

interface Game {
  gameId: number;
  status: string;
  currentTurn: number;
}

const ProfilePage: React.FC = () => {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [myGames, setMyGames] = useState<Game[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchMyGames = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/list-games`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (response.status === 401) {
          logout();
          navigate("/login");
          return;
        }
        if (!response.ok) throw new Error("Failed to fetch games");
        const data = await response.json();
        setMyGames(data.myGames || []);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchMyGames();
  }, [token, logout, navigate]);

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center">
      <Nav />

      <div className="max-w-4xl w-full space-y-8">
        <div className="border-b border-slate-800 pb-4 flex justify-between items-end">
          <div>
            <h1 className="text-4xl font-orbitron font-black text-fuchsia-500 uppercase tracking-tighter">
              Operator Profile
            </h1>
            <p className="text-slate-400 uppercase tracking-widest text-sm">
              Central Intelligence Database
            </p>
          </div>
          <div className="bg-slate-900/80 px-4 py-2 rounded-t-lg border-t border-x border-slate-800">
            <span className="text-[10px] font-black text-cyan-400 tracking-[0.2em] uppercase">
              Status: Online
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Avatar & Basic Info */}
          <div className="md:col-span-1 space-y-6">
            <div className="aspect-square bg-slate-900 border-2 border-slate-800 rounded-2xl flex items-center justify-center relative overflow-hidden group shadow-[0_0_30px_rgba(0,0,0,0.5)]">
              <User
                size={120}
                className="text-slate-800 group-hover:text-cyan-500/20 transition-colors"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 to-transparent opacity-60" />
              <div className="absolute bottom-4 left-4 right-4 text-center">
                <span className="text-xs font-black text-cyan-400 tracking-[0.3em] uppercase underline decoration-cyan-500/50 underline-offset-4">
                  Active Operator
                </span>
              </div>
            </div>

            <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl space-y-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-slate-950 rounded text-cyan-400 border border-cyan-500/20">
                  <User size={18} />
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 uppercase font-black tracking-tighter">
                    Callsign
                  </p>
                  <p className="font-bold text-slate-200">{user?.username}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="p-2 bg-slate-950 rounded text-fuchsia-400 border border-fuchsia-500/20">
                  <Mail size={18} />
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 uppercase font-black tracking-tighter">
                    Signal Address
                  </p>
                  <p className="font-bold text-slate-200">{user?.email}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Stats & Details */}
          <div className="md:col-span-2 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl flex flex-col gap-2 relative overflow-hidden group hover:border-cyan-500/50 transition-colors">
                <div className="absolute top-0 right-0 p-2 opacity-5 group-hover:opacity-10 transition-opacity">
                  <Shield size={64} />
                </div>
                <Shield className="text-cyan-500" size={24} />
                <span className="text-2xl font-black font-orbitron text-slate-100 uppercase tracking-tighter">
                  {user?.isPremiumUser ? "Premium" : "Standard"}
                </span>
                <span className="text-xs text-slate-500 uppercase font-bold tracking-widest">
                  Account Class
                </span>
              </div>

              <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl flex flex-col gap-2 relative overflow-hidden group hover:border-yellow-500/50 transition-colors">
                <div className="absolute top-0 right-0 p-2 opacity-5 group-hover:opacity-10 transition-opacity">
                  <Award size={64} />
                </div>
                <Award className="text-yellow-500" size={24} />
                <span className="text-2xl font-black font-orbitron text-slate-100 tracking-tighter">
                  OPERATOR
                </span>
                <span className="text-xs text-slate-500 uppercase font-bold tracking-widest">
                  Battle Rank
                </span>
              </div>
            </div>

            {/* Active Matches Section */}
            <div className="bg-slate-900/30 border border-slate-800 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
                <Play
                  size={14}
                  className="text-fuchsia-500"
                  fill="currentColor"
                />{" "}
                Active Mission Signals
              </h3>

              {isLoading ? (
                <div className="text-center py-4 text-slate-600 italic">
                  Scanning frequencies...
                </div>
              ) : myGames.length === 0 ? (
                <div className="text-center py-8 border border-dashed border-slate-800 rounded-lg">
                  <p className="text-slate-500 italic text-sm">
                    No active signals detected.
                  </p>
                  <button
                    onClick={() => navigate("/lobby")}
                    className="mt-2 text-cyan-400 text-xs font-bold hover:underline"
                  >
                    VISIT LOBBY
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {myGames.map((game) => (
                    <button
                      key={game.gameId}
                      onClick={() => navigate(`/game/${game.gameId}`)}
                      className="w-full flex items-center justify-between p-3 bg-slate-900 border border-slate-800 rounded-lg hover:border-fuchsia-500/50 transition-all group"
                    >
                      <div className="flex items-center gap-4 text-left">
                        <div className="w-10 h-10 rounded bg-slate-950 flex items-center justify-center text-fuchsia-500 font-black border border-slate-800 group-hover:border-fuchsia-500/30 transition-colors">
                          #{game.gameId}
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-200">
                            TACTICAL ARENA
                          </div>
                          <div className="text-[10px] text-slate-500 uppercase font-bold">
                            Turn {game.currentTurn} • {game.status}
                          </div>
                        </div>
                      </div>
                      <ChevronRight
                        className="text-slate-700 group-hover:text-fuchsia-500 transition-colors"
                        size={20}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-slate-900/20 border border-slate-800/50 rounded-xl p-6 flex flex-col items-center justify-center text-center space-y-3">
              <Calendar size={24} className="text-slate-700" />
              <div className="space-y-1">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                  Mission Logs Encrypted
                </h3>
                <p className="text-[10px] text-slate-600 max-w-xs leading-tight">
                  Detailed battle statistics and match history are currently
                  undergoing security clearance.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfilePage;
