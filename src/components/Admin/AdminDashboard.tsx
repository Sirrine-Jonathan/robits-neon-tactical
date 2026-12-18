import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldAlert, Bug, MessageSquare, RefreshCw, Loader2, Users, Trash2, Search, Mail, Calendar, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { toast } from 'sonner';
import AdminInviteCodes from './AdminInviteCodes';
import { Ticket } from 'lucide-react';

interface User {
  userId: string;
  username: string;
  email: string;
  isPremiumUser: boolean;
  premiumExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface DefectReport {
  id: number;
  userId: string | null;
  username?: string | null;
  description: string;
  stepsToReproduce: string | null;
  gameId: number | null;
  createdAt: string;
  status: string;
}

interface Feedback {
  id: number;
  userId: string | null;
  username?: string | null;
  rating: number;
  comment: string | null;
  surveyId: string;
  createdAt: string;
}

/** User cell like user management: avatar icon + name, user ID underneath. */
function AdminUserCell({ username, userId }: { username?: string | null; userId: string | null }) {
  if (!userId) {
    return (
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-500 font-black" aria-hidden="true">?</div>
        <div>
          <div className="text-sm font-bold text-slate-400 uppercase tracking-wider">Anonymous</div>
          <div className="text-[10px] font-mono text-slate-500">no user ID</div>
        </div>
      </div>
    );
  }
  const name = username || "Unknown user";
  return (
    <div className="flex items-center gap-3">
      <div className="h-10 w-10 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-400 font-black" aria-hidden="true">
        {name[0].toUpperCase()}
      </div>
      <div>
        <div className="text-sm font-bold text-slate-200 uppercase tracking-wider">{name}</div>
        <div className="text-[10px] font-mono text-slate-500 truncate max-w-[180px]" title={userId}>{userId}</div>
      </div>
    </div>
  );
}

const AdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { token, user: currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState<'defects' | 'feedback' | 'users' | 'invites'>('defects');
  const [defects, setDefects] = useState<DefectReport[]>([]);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [userCount, setUserCount] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchData = async () => {
    setIsLoading(true);
    try {
      if (!token) throw new Error("No auth token available");

      const headers = { Authorization: `Bearer ${token}` };

      const [defectsRes, feedbackRes, statsRes, usersRes] = await Promise.all([
        fetch('/.netlify/functions/get-defects', { headers }),
        fetch('/.netlify/functions/get-feedback', { headers }),
        fetch('/.netlify/functions/get-admin-stats', { headers }),
        fetch('/.netlify/functions/get-all-users', { headers })
      ]);

      if (!defectsRes.ok) throw new Error("Failed to fetch defects");
      if (!feedbackRes.ok) throw new Error("Failed to fetch feedback");
      if (!usersRes.ok) throw new Error("Failed to fetch users");
      // Stats might fail non-critically, but let's log it
      if (!statsRes.ok) console.warn("Failed to fetch admin stats");

      const defectsData = await defectsRes.json();
      const feedbackData = await feedbackRes.json();
      const usersData = await usersRes.json();
      const statsData = statsRes.ok ? await statsRes.json() : { totalUsers: 0 };

      setDefects(defectsData);
      setFeedback(feedbackData);
      setUsers(usersData.users || []);
      setUserCount(statsData.totalUsers);
    } catch (error) {
      console.error("Admin fetch error:", error);
      toast.error("Failed to load admin data");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const handleDeleteUser = async (targetUserId: string, username: string) => {
    if (targetUserId === currentUser?.userId) {
        toast.error("You cannot delete yourself.");
        return;
    }

    const confirmed = window.confirm(`Are you absolutely sure you want to delete user "${username}"? This action is irreversible and will delete all their associated data (games, moves, notifications).`);
    
    if (!confirmed) return;

    try {
        const response = await fetch('/.netlify/functions/admin-delete-user', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ targetUserId })
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || "Failed to delete user");
        }

        toast.success(`User ${username} deleted successfully.`);
        // Update local state
        setUsers(users.filter(u => u.userId !== targetUserId));
        if (userCount !== null) setUserCount(userCount - 1);
        
        // Also refresh other data as it might have been cleaned up
        fetchData();
    } catch (error: any) {
        console.error("Delete user error:", error);
        toast.error(error.message || "Failed to delete user");
    }
  };

  const filteredUsers = users.filter(u => 
    u.username.toLowerCase().includes(searchQuery.toLowerCase()) || 
    u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.userId.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-slate-950 text-white font-rajdhani p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-red-900/50 pb-6">
          <div className="flex items-center gap-4">
            <ShieldAlert className="text-red-500" size={40} />
            <div>
              <h1 className="text-4xl font-black font-orbitron text-red-500 uppercase tracking-widest">
                Admin Command
              </h1>
              <div className="flex items-center gap-3 text-sm">
                <p className="text-slate-500 uppercase tracking-widest">
                  Restricted Access: Level 5 // {currentUser?.username || 'Enirrisky'}
                </p>
                {userCount !== null && (
                    <span className="bg-slate-800 text-cyan-400 px-2 py-0.5 rounded font-mono font-bold border border-cyan-500/30">
                        TOTAL_USERS: {userCount}
                    </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={fetchData}
              disabled={isLoading}
              className="flex items-center gap-2 px-4 py-2 bg-slate-800 rounded hover:bg-slate-700 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={20} className={isLoading ? "animate-spin" : ""} />
              Refresh
            </button>
            <button
              onClick={() => navigate('/')}
              className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft size={20} />
              EXIT
            </button>
          </div>
        </header>

        <div className="flex flex-wrap gap-4 border-b border-slate-800">
          <button
            onClick={() => setActiveTab('defects')}
            className={`flex items-center gap-2 px-6 py-3 border-b-2 transition-colors ${
              activeTab === 'defects'
                ? 'border-red-500 text-red-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bug size={20} />
            Defect Reports ({defects.length})
          </button>
          <button
            onClick={() => setActiveTab('feedback')}
            className={`flex items-center gap-2 px-6 py-3 border-b-2 transition-colors ${
              activeTab === 'feedback'
                ? 'border-cyan-500 text-cyan-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <MessageSquare size={20} />
            Feedback ({feedback.length})
          </button>
          <button
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-2 px-6 py-3 border-b-2 transition-colors ${
              activeTab === 'users'
                ? 'border-yellow-500 text-yellow-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users size={20} />
            User Management ({users.length})
          </button>
          <button
            onClick={() => setActiveTab('invites')}
            className={`flex items-center gap-2 px-6 py-3 border-b-2 transition-colors ${
              activeTab === 'invites'
                ? 'border-cyan-500 text-cyan-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Ticket size={20} />
            Invite Links
          </button>
        </div>

        {activeTab === 'users' && (
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-5 w-5 text-slate-500" />
            </div>
            <input
              type="text"
              placeholder="SEARCH USERS (USERNAME, EMAIL, ID)..."
              className="block w-full pl-10 pr-3 py-3 border border-slate-800 rounded-md leading-5 bg-slate-900/50 text-slate-300 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-yellow-500 focus:border-yellow-500 sm:text-sm font-mono"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        )}

        {activeTab === 'invites' ? (
          <div className="bg-slate-900/50 border border-slate-800 rounded-lg overflow-hidden shadow-2xl">
            <AdminInviteCodes />
          </div>
        ) : isLoading && defects.length === 0 && feedback.length === 0 && users.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="animate-spin text-slate-500" size={40} />
          </div>
        ) : (
          <div className="bg-slate-900/50 border border-slate-800 rounded-lg overflow-hidden shadow-2xl">
            {activeTab === 'defects' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-slate-400 border-b border-slate-800 uppercase text-xs tracking-widest">
                      <th className="p-4 font-bold">ID</th>
                      <th className="p-4 font-bold">Status</th>
                      <th className="p-4 font-bold">Description</th>
                      <th className="p-4 font-bold">Steps</th>
                      <th className="p-4 font-bold">User</th>
                      <th className="p-4 font-bold">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50 font-sans">
                    {defects.map((defect) => (
                      <tr key={defect.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="p-4 text-slate-500 font-mono">#{defect.id}</td>
                        <td className="p-4">
                          <span className={`px-2 py-1 rounded text-[10px] font-black uppercase tracking-tighter ${
                            defect.status === 'open' ? 'bg-red-900/50 text-red-400 border border-red-500/30' : 'bg-green-900/50 text-green-400 border border-green-500/30'
                          }`}>
                            {defect.status}
                          </span>
                        </td>
                        <td className="p-4 max-w-md text-sm text-slate-300">{defect.description}</td>
                        <td className="p-4 max-w-xs truncate text-xs text-slate-400 italic" title={defect.stepsToReproduce || ''}>
                          {defect.stepsToReproduce || '-'}
                        </td>
                        <td className="p-4">
                          <AdminUserCell username={defect.username} userId={defect.userId} />
                        </td>
                        <td className="p-4 text-xs text-slate-500">
                          {formatDate(defect.createdAt)}
                        </td>
                      </tr>
                    ))}
                    {defects.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-500 italic">
                          No defect reports found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === 'feedback' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-slate-400 border-b border-slate-800 uppercase text-xs tracking-widest">
                      <th className="p-4 font-bold">ID</th>
                      <th className="p-4 font-bold">Rating</th>
                      <th className="p-4 font-bold">Comment</th>
                      <th className="p-4 font-bold">Survey Context</th>
                      <th className="p-4 font-bold">User</th>
                      <th className="p-4 font-bold">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50 font-sans">
                    {feedback.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="p-4 text-slate-500 font-mono">#{item.id}</td>
                        <td className="p-4">
                          <div className="flex gap-1">
                            {[...Array(5)].map((_, i) => (
                              <span key={i} className={i < item.rating ? "text-yellow-500 drop-shadow-[0_0_5px_rgba(234,179,8,0.5)]" : "text-slate-700"}>★</span>
                            ))}
                          </div>
                        </td>
                        <td className="p-4 max-w-md text-sm text-slate-300">{item.comment || '-'}</td>
                        <td className="p-4">
                          <span className="bg-slate-800 px-2 py-1 rounded text-[10px] font-mono text-cyan-400 border border-cyan-500/20 uppercase">
                            {item.surveyId}
                          </span>
                        </td>
                        <td className="p-4">
                          <AdminUserCell username={item.username} userId={item.userId} />
                        </td>
                        <td className="p-4 text-xs text-slate-500">
                          {formatDate(item.createdAt)}
                        </td>
                      </tr>
                    ))}
                    {feedback.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-500 italic">
                          No feedback submissions found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === 'users' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-slate-400 border-b border-slate-800 uppercase text-xs tracking-widest">
                      <th className="p-4 font-bold">User</th>
                      <th className="p-4 font-bold">Contact Info</th>
                      <th className="p-4 font-bold">Created</th>
                      <th className="p-4 font-bold">Status</th>
                      <th className="p-4 font-bold text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50 font-sans">
                    {filteredUsers.map((u) => (
                      <tr key={u.userId} className="hover:bg-slate-800/30 transition-colors group">
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-10 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-400 font-black group-hover:border-yellow-500/50 transition-colors">
                              {u.username[0].toUpperCase()}
                            </div>
                            <div>
                                <div className="text-sm font-bold text-slate-200 uppercase tracking-wider">{u.username}</div>
                                <div className="text-[10px] font-mono text-slate-500 truncate max-w-[150px]">{u.userId}</div>
                            </div>
                          </div>
                        </td>
                        <td className="p-4">
                            <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-2 text-xs text-slate-400">
                                    <Mail size={12} className="text-slate-600" />
                                    {u.email}
                                </div>
                            </div>
                        </td>
                        <td className="p-4">
                             <div className="flex items-center gap-2 text-xs text-slate-400">
                                <Calendar size={12} className="text-slate-600" />
                                {formatDate(u.createdAt)}
                            </div>
                        </td>
                        <td className="p-4">
                            {u.isPremiumUser ? (
                                <span className="flex items-center gap-1 text-[10px] font-black uppercase text-yellow-500 bg-yellow-950/30 px-2 py-1 rounded border border-yellow-500/30 tracking-tighter">
                                    <ShieldCheck size={12} />
                                    PREMIUM
                                </span>
                            ) : (
                                <span className="text-[10px] font-bold uppercase text-slate-500 bg-slate-800 px-2 py-1 rounded tracking-tighter border border-slate-700">
                                    STANDARD
                                </span>
                            )}
                        </td>
                        <td className="p-4 text-center">
                            <button
                                onClick={() => handleDeleteUser(u.userId, u.username)}
                                disabled={u.userId === currentUser?.userId}
                                className="p-2 text-slate-600 hover:text-red-500 hover:bg-red-500/10 rounded-full transition-all disabled:opacity-0"
                                title="DELETE USER"
                            >
                                <Trash2 size={18} />
                            </button>
                        </td>
                      </tr>
                    ))}
                    {filteredUsers.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-12 text-center">
                          <div className="flex flex-col items-center gap-2 text-slate-500 italic">
                            <Users size={40} className="opacity-20" />
                            <p>NO USERS MATCHING YOUR SEARCH PARAMETERS</p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;
