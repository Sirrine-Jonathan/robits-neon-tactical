import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldAlert, Bug, MessageSquare, RefreshCw, Loader2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { toast } from 'sonner';

interface DefectReport {
  id: number;
  userId: string | null;
  description: string;
  stepsToReproduce: string | null;
  gameId: number | null;
  createdAt: string;
  status: string;
}

interface Feedback {
  id: number;
  userId: string | null;
  rating: number;
  comment: string | null;
  surveyId: string;
  createdAt: string;
}

const AdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState<'defects' | 'feedback'>('defects');
  const [defects, setDefects] = useState<DefectReport[]>([]);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [userCount, setUserCount] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      if (!token) throw new Error("No auth token available");

      const headers = { Authorization: `Bearer ${token}` };

      const [defectsRes, feedbackRes, statsRes] = await Promise.all([
        fetch('/.netlify/functions/get-defects', { headers }),
        fetch('/.netlify/functions/get-feedback', { headers }),
        fetch('/.netlify/functions/get-admin-stats', { headers })
      ]);

      if (!defectsRes.ok) throw new Error("Failed to fetch defects");
      if (!feedbackRes.ok) throw new Error("Failed to fetch feedback");
      // Stats might fail non-critically, but let's log it
      if (!statsRes.ok) console.warn("Failed to fetch admin stats");

      const defectsData = await defectsRes.json();
      const feedbackData = await feedbackRes.json();
      const statsData = statsRes.ok ? await statsRes.json() : { totalUsers: 0 };

      setDefects(defectsData);
      setFeedback(feedbackData);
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
                  Restricted Access: Level 5 // Enirrisky
                </p>
                {userCount !== null && (
                    <span className="bg-slate-800 text-cyan-400 px-2 py-0.5 rounded font-mono font-bold border border-cyan-500/30">
                        USERS: {userCount}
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

        <div className="flex gap-4 border-b border-slate-800">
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
        </div>

        {isLoading && defects.length === 0 && feedback.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="animate-spin text-slate-500" size={40} />
          </div>
        ) : (
          <div className="bg-slate-900/50 border border-slate-800 rounded-lg overflow-hidden">
            {activeTab === 'defects' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-slate-400 border-b border-slate-800">
                      <th className="p-4 font-bold">ID</th>
                      <th className="p-4 font-bold">Status</th>
                      <th className="p-4 font-bold">Description</th>
                      <th className="p-4 font-bold">Steps</th>
                      <th className="p-4 font-bold">User</th>
                      <th className="p-4 font-bold">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {defects.map((defect) => (
                      <tr key={defect.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="p-4 text-slate-500">#{defect.id}</td>
                        <td className="p-4">
                          <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${
                            defect.status === 'open' ? 'bg-red-900/50 text-red-400' : 'bg-green-900/50 text-green-400'
                          }`}>
                            {defect.status}
                          </span>
                        </td>
                        <td className="p-4 max-w-md">{defect.description}</td>
                        <td className="p-4 max-w-xs truncate" title={defect.stepsToReproduce || ''}>
                          {defect.stepsToReproduce || '-'}
                        </td>
                        <td className="p-4 text-sm text-slate-400 font-mono">
                          {defect.userId ? defect.userId.slice(0, 8) + '...' : 'Anonymous'}
                        </td>
                        <td className="p-4 text-sm text-slate-500">
                          {formatDate(defect.createdAt)}
                        </td>
                      </tr>
                    ))}
                    {defects.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-500">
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
                    <tr className="bg-slate-900 text-slate-400 border-b border-slate-800">
                      <th className="p-4 font-bold">ID</th>
                      <th className="p-4 font-bold">Rating</th>
                      <th className="p-4 font-bold">Comment</th>
                      <th className="p-4 font-bold">Survey Context</th>
                      <th className="p-4 font-bold">User</th>
                      <th className="p-4 font-bold">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {feedback.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="p-4 text-slate-500">#{item.id}</td>
                        <td className="p-4">
                          <div className="flex gap-1">
                            {[...Array(5)].map((_, i) => (
                              <span key={i} className={i < item.rating ? "text-yellow-500" : "text-slate-700"}>★</span>
                            ))}
                          </div>
                        </td>
                        <td className="p-4 max-w-md">{item.comment || '-'}</td>
                        <td className="p-4">
                          <span className="bg-slate-800 px-2 py-1 rounded text-xs font-mono text-cyan-400">
                            {item.surveyId}
                          </span>
                        </td>
                        <td className="p-4 text-sm text-slate-400 font-mono">
                          {item.userId ? item.userId.slice(0, 8) + '...' : 'Anonymous'}
                        </td>
                        <td className="p-4 text-sm text-slate-500">
                          {formatDate(item.createdAt)}
                        </td>
                      </tr>
                    ))}
                    {feedback.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-500">
                          No feedback submissions found.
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
