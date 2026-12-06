'use client';
import type { ReactNode } from 'react';

export function Modal({ title, onClose, children }: { title: string; onClose?: () => void; children: ReactNode }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          {onClose && <button className="btn btn-ghost btn-small" onClick={onClose} aria-label="Đóng">✕</button>}
        </div>
        {children}
      </div>
    </div>
  );
}
