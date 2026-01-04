// src/components/ProfilePage.tsx
import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import Nav from './Nav';
import { User, Mail, Shield, Calendar, Award } from 'lucide-react';

const ProfilePage: React.FC = () => {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center">
      <Nav />
      
      <div className="max-w-4xl w-full space-y-8">
        <div className="border-b border-slate-800 pb-4">
          <h1 className="text-4xl font-orbitron font-black text-fuchsia-500 uppercase tracking-tighter">Operator Profile</h1>
          <p className="text-slate-400 uppercase tracking-widest text-sm">Central Intelligence Database</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Avatar & Basic Info */}
          <div className="md:col-span-1 space-y-6">
            <div className="aspect-square bg-slate-900 border-2 border-slate-800 rounded-2xl flex items-center justify-center relative overflow-hidden group">
              <User size={120} className="text-slate-800 group-hover:text-cyan-500/20 transition-colors" />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 to-transparent opacity-60" />
              <div className="absolute bottom-4 left-4 right-4 text-center">
                <span className="text-xs font-black text-cyan-400 tracking-[0.3em] uppercase">Active Operator</span>
              </div>
            </div>
            
            <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl space-y-4">
               <div className="flex items-center gap-3">
                 <div className="p-2 bg-slate-950 rounded text-cyan-400">
                   <User size={18} />
                 </div>
                 <div>
                   <p className="text-[10px] text-slate-500 uppercase font-black">Callsign</p>
                   <p className="font-bold text-slate-200">{user?.username}</p>
                 </div>
               </div>
               
               <div className="flex items-center gap-3">
                 <div className="p-2 bg-slate-950 rounded text-fuchsia-400">
                   <Mail size={18} />
                 </div>
                 <div>
                   <p className="text-[10px] text-slate-500 uppercase font-black">Signal Address</p>
                   <p className="font-bold text-slate-200">{user?.email}</p>
                 </div>
               </div>
            </div>
          </div>

          {/* Stats & Details */}
          <div className="md:col-span-2 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
               <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl flex flex-col gap-2">
                 <Shield className="text-cyan-500" size={24} />
                 <span className="text-2xl font-black font-orbitron text-slate-100 uppercase">
                    {user?.isPremiumUser ? 'Premium' : 'Standard'}
                 </span>
                 <span className="text-xs text-slate-500 uppercase font-bold tracking-widest">Account Class</span>
               </div>
               
               <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl flex flex-col gap-2">
                 <Award className="text-yellow-500" size={24} />
                 <span className="text-2xl font-black font-orbitron text-slate-100">---</span>
                 <span className="text-xs text-slate-500 uppercase font-bold tracking-widest">Battle Rank</span>
               </div>
            </div>

            <div className="bg-slate-900/30 border border-slate-800 rounded-xl p-8 flex flex-col items-center justify-center text-center space-y-4">
               <div className="w-16 h-16 rounded-full bg-slate-800 flex items-center justify-center text-slate-600">
                  <Calendar size={32} />
               </div>
               <div className="space-y-1">
                 <h3 className="font-bold text-slate-300 uppercase tracking-widest">Mission Logs Encrypted</h3>
                 <p className="text-sm text-slate-500 max-w-sm">Detailed battle statistics and match history are currently undergoing security clearance.</p>
               </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfilePage;
