import React from 'react';

interface ModalProps {
  modal: {
    state: { showing: boolean; closing?: boolean };
    className: string;
    closeModal: () => void;
    onAnimationEnd: () => void;
  };
  title: string;
  children: React.ReactNode;
  primaryAction?: {
    title: string;
    onAction: () => void;
  } | null;
}

declare function Modal(props: ModalProps): React.ReactElement | undefined;

export default Modal;
