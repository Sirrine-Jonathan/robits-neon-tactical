import React, { useState, useEffect, useRef } from "react";
import { Search, User as UserIcon, Loader2 } from "lucide-react";
import { API_BASE_URL } from "../../constants";
import { useAuth } from "../contexts/AuthContext";
import { Link } from "react-router-dom";

export interface UserSearchResult {
  userId: number;
  username: string;
}

interface PlayerSearchProps {
  renderActions?: (user: UserSearchResult) => React.ReactNode;
  placeholder?: string;
  className?: string;
}

const PlayerSearch: React.FC<PlayerSearchProps> = ({ 
  renderActions, 
  placeholder = "Search by callsign...",
  className = ""
}) => {
  const { token } = useAuth();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (!query || query.length < 2) {
      setResults([]);
      return;
    }

    setIsLoading(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/search-users?q=${encodeURIComponent(query)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        
        if (res.ok) {
          const data = await res.json();
          setResults(data.users || []);
        } else {
            console.error("Search failed");
            setResults([]);
        }
      } catch (err) {
        console.error("Search error", err);
        setResults([]);
      } finally {
        setIsLoading(false);
      }
    }, 500); // Debounce 500ms

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [query, token]);

  return (
    <div className={`w-full ${className}`}>
      <div className="relative group">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500 group-focus-within:text-cyan-400 transition-colors">
          {isLoading ? <Loader2 className="animate-spin" size={18} /> : <Search size={18} />}
        </div>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full bg-slate-900/50 border border-slate-700 text-slate-100 rounded-lg py-2 pl-10 pr-4 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 placeholder:text-slate-600 font-rajdhani transition-all"
        />
      </div>

      {results.length > 0 && (
        <div className="mt-2 bg-slate-900 border border-slate-700 rounded-lg overflow-hidden shadow-xl z-50 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="max-h-60 overflow-y-auto">
            {results.map((user) => (
              <div 
                key={user.userId} 
                className="p-3 border-b border-slate-800 last:border-0 hover:bg-slate-800/50 transition-colors flex items-center justify-between group"
              >
                <Link 
                  to={`/profile/${user.username}`}
                  className="flex items-center gap-3 flex-1 min-w-0"
                >
                  <div className="w-8 h-8 rounded bg-slate-950 flex items-center justify-center border border-slate-800 text-slate-500 group-hover:text-cyan-400 group-hover:border-cyan-500/30 transition-colors">
                    <UserIcon size={16} />
                  </div>
                  <span className="font-bold text-slate-300 group-hover:text-cyan-400 truncate font-rajdhani">
                    {user.username}
                  </span>
                </Link>
                
                {renderActions && (
                  <div className="flex items-center gap-2 pl-2">
                    {renderActions(user)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      
      {query.length >= 2 && results.length === 0 && !isLoading && (
         <div className="mt-2 text-center text-xs text-slate-500 font-rajdhani italic p-2">
            No operators found.
         </div>
      )}
    </div>
  );
};

export default PlayerSearch;
