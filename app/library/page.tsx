import { PageTransition } from '@/components/ui/PageTransition';
import LibraryView from '@/components/pages/LibraryView';

export const metadata = { title: 'Library · AI Visual Tutor' };

export default function LibraryPage() {
  return (
    <PageTransition>
      <LibraryView />
    </PageTransition>
  );
}
