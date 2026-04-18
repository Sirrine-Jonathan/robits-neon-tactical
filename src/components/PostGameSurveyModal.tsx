import React, { useState } from 'react';
import { Star, MessageSquare } from 'lucide-react';
import { API_BASE_URL } from '../../constants';
import { useAuth } from '../contexts/AuthContext';
import { toast } from 'sonner';
import Modal from './common/Modal';

interface PostGameSurveyModalProps {
  isOpen: boolean;
  onClose: () => void;
  surveyId: string;
}

const PostGameSurveyModal: React.FC<PostGameSurveyModalProps> = ({ isOpen, onClose, surveyId }) => {
  const { token } = useAuth();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hoverRating, setHoverRating] = useState(0);

  const handleSubmit = async () => {
    if (rating === 0) {
      toast.error('Please select a rating.');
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

      const response = await fetch(`${API_BASE_URL}/submit-feedback`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          rating,
          comment,
          surveyId
        }),
      });

      if (!response.ok) throw new Error('Failed to submit feedback');

      toast.success('Thank you for your feedback!');
      
      // Mark locally as done
      localStorage.setItem(`survey_completed_${surveyId}`, 'true');
      
      onClose();
    } catch (error) {
      toast.error('Failed to submit feedback. Please try again.');
      console.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="max-w-sm border-fuchsia-500/30 shadow-[0_0_30px_rgba(232,121,249,0.2)]"
      showCloseButton={true}
    >
      <div className="p-8 text-center space-y-6">
        <div className="space-y-2">
          <h3 className="text-2xl font-orbitron font-black text-transparent bg-clip-text bg-gradient-to-r from-fuchsia-400 to-cyan-400 uppercase tracking-wider">
            Mission Complete
          </h3>
          <p className="text-slate-200 text-sm font-rajdhani">
            How would you rate your experience?
          </p>
        </div>

        <div className="flex justify-center gap-2">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onMouseEnter={() => setHoverRating(star)}
              onMouseLeave={() => setHoverRating(0)}
              onClick={() => setRating(star)}
              className="transition-transform hover:scale-110 focus:outline-none"
            >
              <Star
                size={32}
                className={`transition-all ${
                  star <= (hoverRating || rating)
                    ? "fill-yellow-400 text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]"
                    : "text-slate-700"
                }`}
              />
            </button>
          ))}
        </div>

        <div className="text-left">
           <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-2">
             <MessageSquare size={12} />
             Any specific feedback? (Optional)
           </label>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded p-3 text-sm text-slate-200 focus:border-fuchsia-500/50 focus:outline-none focus:ring-1 focus:ring-fuchsia-500/50 transition-all placeholder:text-slate-800 font-rajdhani"
            placeholder="Controls felt sticky? Too hard? Too easy?"
            rows={3}
          />
        </div>

        <button
          onClick={handleSubmit}
          disabled={isSubmitting || rating === 0}
          className="w-full bg-gradient-to-r from-fuchsia-600 to-fuchsia-500 hover:from-fuchsia-500 hover:to-fuchsia-400 disabled:opacity-50 disabled:cursor-not-allowed text-white font-orbitron font-bold py-3 px-6 rounded shadow-[0_0_20px_rgba(217,70,239,0.3)] transition-all transform hover:scale-105 active:scale-95"
        >
          {isSubmitting ? "TRANSMITTING..." : "SUBMIT FEEDBACK"}
        </button>
      </div>
    </Modal>
  );
};

export default PostGameSurveyModal;

