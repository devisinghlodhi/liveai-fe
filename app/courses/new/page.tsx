import { PageTransition } from '@/components/ui/PageTransition';
import CourseWizard from '@/components/course/CourseWizard';

export const metadata = { title: 'New course · AI Visual Tutor' };

export default function NewCoursePage() {
  return (
    <PageTransition>
      <CourseWizard />
    </PageTransition>
  );
}
