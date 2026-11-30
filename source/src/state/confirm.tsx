import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Sheet } from '../components/ui';

/**
 * In-app confirmation dialog. Used instead of window.confirm, which is
 * unreliable in installed web apps and embedded previews.
 */
export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  danger?: boolean;
}

type Confirm = (o: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm>(async () => false);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback<Confirm>((o) => new Promise<boolean>((resolve) => setReq({ ...o, resolve })), []);
  const close = (v: boolean) => {
    req?.resolve(v);
    setReq(null);
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {req && (
        <Sheet
          open
          onClose={() => close(false)}
          title={req.title}
          footer={
            <>
              <button className="btn" onClick={() => close(false)}>
                Cancel
              </button>
              <button className={`btn ${req.danger ? 'danger' : 'primary'}`} onClick={() => close(true)}>
                {req.confirmLabel ?? 'Confirm'}
              </button>
            </>
          }
        >
          {req.body && <p className="muted">{req.body}</p>}
        </Sheet>
      )}
    </ConfirmContext.Provider>
  );
}

export const useConfirm = () => useContext(ConfirmContext);
