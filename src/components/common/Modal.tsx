import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  showCloseButton?: boolean;
  className?: string; // For the modal container
  overlayClassName?: string;
  closeOnOutsideClick?: boolean;
}

const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  showCloseButton = true,
  className = "",
  overlayClassName = "",
  closeOnOutsideClick = true,
}) => {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen || !mounted) return null;

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (closeOnOutsideClick && e.target === e.currentTarget) {
      onClose();
    }
  };

  const content = (
    <div
      className={`fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm ${overlayClassName}`}
      onClick={handleBackdropClick}
    >
      <div
        className={`relative w-full bg-slate-900 border border-slate-700 rounded-xl overflow-hidden shadow-2xl animate-in zoom-in duration-200 ${className}`}
        role="dialog"
        aria-modal="true"
      >
        {/* Header - only render if title or close button exists */}
        {(title || showCloseButton) && (
          <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-950/50">
            <div className="flex items-center gap-2">
              {title}
            </div>
            {showCloseButton && (
              <button
                onClick={onClose}
                className="text-slate-200 hover:text-white transition-colors p-1 rounded hover:bg-slate-800"
                aria-label="Close modal"
              >
                <X size={20} />
              </button>
            )}
          </div>
        )}

        {/* Content */}
        {children}
      </div>
    </div>
  );

  return createPortal(content, document.body);
};

export default Modal;

