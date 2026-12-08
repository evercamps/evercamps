import { Card } from '@components/admin/cms/Card';
import Button from '@components/form/Button';
import React from 'react';
import './Alert.scss';

interface ModalProps {
  // From useModal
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

// A dialog in a card: the content in a padded card section, Close and an
// optional primary action below it. Only the content scrolls when the dialog
// is taller than the screen (modal-fit in Alert.scss).
function Modal({ modal, title, children, primaryAction = null }: ModalProps) {
  if (!modal.state.showing) {
    return null;
  }
  return (
    <div className={modal.className} onAnimationEnd={modal.onAnimationEnd}>
      <div className="modal-wrapper flex self-center justify-center items-center" tabIndex={-1} role="dialog">
        <div className="modal modal-fit">
          <Card title={title}>
            <div className="modal-content">
              <Card.Session>{children}</Card.Session>
            </div>
            <Card.Session>
              <div className="flex justify-end gap-8">
                <Button title="Close" variant="secondary" onAction={modal.closeModal} />
                {primaryAction && (
                  <Button title={primaryAction.title} variant="primary" onAction={primaryAction.onAction} />
                )}
              </div>
            </Card.Session>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default Modal;
