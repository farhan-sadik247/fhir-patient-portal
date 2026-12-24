import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Not found</h1>
      <p>This page doesn&apos;t exist, or it isn&apos;t yours.</p>
      <Link href="/dashboard" className="text-teal-700 underline">
        Back to the dashboard
      </Link>
    </div>
  );
}
