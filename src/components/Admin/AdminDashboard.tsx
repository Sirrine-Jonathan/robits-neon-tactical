import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldAlert } from 'lucide-react';

const AdminDashboard: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-950 text-white font-rajdhani p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <header className="flex items-center justify-between border-b border-red-900/50 pb-6">
          <div className="flex items-center gap-4">
            <ShieldAlert className="text-red-500" size={40} />
            <div>
              <h1 className="text-4xl font-black font-orbitron text-red-500 uppercase tracking-widest">
                Admin Command
              </h1>
              <p className="text-slate-500 uppercase tracking-widest text-sm">
                Restricted Access: Level 5
              </p>
            </div>
          </div>
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft size={20} />
            EXIT
          </button>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Placeholder for future admin tools */}
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-lg">
                <h3 className="text-xl font-bold text-slate-300 mb-2">System Status</h3>
                <p className="text-slate-500 text-sm">All systems nominal.</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-lg opacity-50">
                <h3 className="text-xl font-bold text-slate-300 mb-2">User Management</h3>
                <p className="text-slate-500 text-sm">Coming soon...</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-lg opacity-50">
                <h3 className="text-xl font-bold text-slate-300 mb-2">Game Analytics</h3>
                <p className="text-slate-500 text-sm">Coming soon...</p>
            </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
