import { PageTransition } from '@/components/ui/PageTransition';
import HomeView from '@/components/pages/HomeView';

export default function HomePage() {
  return (
    <PageTransition>
      <HomeView />
    </PageTransition>
  );
}
