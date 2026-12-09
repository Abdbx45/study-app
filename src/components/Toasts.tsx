import { useCallback, useState } from 'react';

interface ToastItem {
  id: number;
  text: string;
}

let nextId = 1;

export function useToasts() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string) => {
    const id = nextId++;
    setItems((l) => [...l.slice(-2), { id, text }]);
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), 2600);
  }, []);
  return { items, push };
}

export function Toasts({ items }: { items: ToastItem[] }) {
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="toast">
          {t.text}
        </div>
      ))}
    </div>
  );
}
