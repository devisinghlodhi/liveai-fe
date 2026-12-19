import { PageTransition } from '@/components/ui/PageTransition';
import SettingsView from '@/components/pages/SettingsView';

export const metadata = { title: 'Settings · AI Visual Tutor' };

export default function SettingsPage() {
  return (
    <PageTransition>
      <SettingsView />
    </PageTransition>
  );
}
