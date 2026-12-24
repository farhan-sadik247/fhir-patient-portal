'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

const EVERY_MS = 2_000;

/**
 * Asks the server for this page again every 2 seconds. As soon as the status
 * changes, the page shows something else, this component is gone, and the
 * timer with it.
 */
export function RefreshWhileWaiting() {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      // Not in a hidden tab: nobody is looking.
      if (!document.hidden) router.refresh();
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [router]);

  return (
    <p role="status" className="animate-pulse rounded-lg bg-slate-100 p-4">
      We are reading your report. This usually takes a few seconds.
    </p>
  );
}
