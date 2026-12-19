import { notFound } from 'next/navigation';
import AuditView from '@/components/dev/AuditView';

export const metadata = { title: 'Board audit · AI Visual Tutor' };

/** Dev only: renders the last frame of every scene of every saved lesson and measures how the board holds up. */
export default function AuditPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <AuditView />;
}
