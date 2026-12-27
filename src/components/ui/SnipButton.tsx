import { useState, type RefObject } from 'react';
import { Camera, Check } from 'lucide-react';

export function SnipButton({
  targetRef,
  filename = 'epyllion-snapshot',
  label = 'Snip',
  className = '',
}: {
  targetRef: RefObject<HTMLElement | null>;
  filename?: string;
  label?: string;
  className?: string;
}) {
  const [capturing, setCapturing] = useState(false);
  const [done, setDone] = useState(false);

  const handleCapture = async () => {
    const el = targetRef.current;
    if (!el || capturing) return;
    setCapturing(true);
    try {
      const { default: html2canvas } = await import('html2canvas');
      const isDark = document.documentElement.classList.contains('dark');
      const canvas = await html2canvas(el, {
        scale: 2,
        backgroundColor: isDark ? '#080c14' : '#f4f6f9',
        useCORS: true,
        logging: false,
      });
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png')
      );
      if (blob) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${filename}-${new Date().toISOString().slice(0, 10)}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        setDone(true);
        window.setTimeout(() => setDone(false), 1800);
      }
    } catch {
      // Fail gracefully without throwing UI crash
    } finally {
      setCapturing(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCapture()}
      disabled={capturing}
      title="Capture executive PNG snapshot"
      className={`inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap ${className}`}
    >
      {done ? (
        <Check className="h-3.5 w-3.5 text-emerald-600" />
      ) : (
        <Camera className="h-3.5 w-3.5" />
      )}
      {capturing ? 'Capturing...' : done ? 'Saved' : label}
    </button>
  );
}
