'use client';

import { Button } from '@/components/form';

/**
 * Shown instead of a page that threw, e.g. because the API is down.
 * retry() asks the server for the page again.
 */
export default function PortalError({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className="space-y-4">
      <h1 className="text-xl font-semibold">This page could not be loaded</h1>
      <p>The server may be busy. Please try again in a moment.</p>
      <Button onClick={() => retry()}>Try again</Button>
    </div>
  );
}
