import React, { useState } from 'react';
import { Bug, Send } from 'lucide-react';
import { API_BASE_URL } from '../../constants';
import { useAuth } from '../contexts/AuthContext';
import { toast } from 'sonner';
import Modal from './common/Modal';

interface DefectReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  gameId?: string;
}

const DefectReportModal: React.FC<DefectReportModalProps> = ({ isOpen, onClose, gameId }) => {
  const { token } = useAuth();
  const [description, setDescription] = useState('');
  const [steps, setSteps] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      toast.error('Please provide a description.');
      return;
    }

    setIsSubmitting(true);
    try {
      const headers: HeadersInit = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(`${API_BASE_URL}/submit-defect`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          description,
          stepsToReproduce: steps,
          gameId
        }),
      });

      if (!response.ok) throw new Error('Failed to submit report');

      toast.success('Report submitted successfully. Thank you!');
      setDescription('');
      setSteps('');
      onClose();
    } catch (error) {
      toast.error('Failed to submit report. Please try again.');
      console.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const title = (
    <>
      <div className="flex items-center gap-2 text-red-400">
        <Bug size={20} />
        <h3 className="font-orbitron font-bold uppercase tracking-wider">Report Defect</h3>
      </div>
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      className="max-w-md border-red-500/30"
    >
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <div>
          <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider mb-2">
            Description <span className="text-red-500">*</span>
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded p-3 text-sm text-slate-200 focus:border-red-500/50 focus:outline-none focus:ring-1 focus:ring-red-500/50 transition-all placeholder:text-slate-700 font-rajdhani"
            placeholder="What happened? What did you expect?"
            rows={3}
            required
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider mb-2">
            Steps to Reproduce (Optional)
          </label>
          <textarea
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded p-3 text-sm text-slate-200 focus:border-red-500/50 focus:outline-none focus:ring-1 focus:ring-red-500/50 transition-all placeholder:text-slate-700 font-rajdhani"
            placeholder="1. Go to Arcade mode..."
            rows={3}
          />
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-red-600 hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-orbitron font-bold py-3 px-4 rounded transition-all flex items-center justify-center gap-2 shadow-[0_0_15px_rgba(220,38,38,0.3)]"
          >
            {isSubmitting ? (
              <span className="animate-pulse">TRANSMITTING...</span>
            ) : (
              <>
                <Send size={16} />
                SUBMIT REPORT
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default DefectReportModal;

