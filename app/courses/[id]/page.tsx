import { Suspense } from 'react';
import CourseOverview from '@/components/course/CourseOverview';

export const metadata = { title: 'Course · AI Visual Tutor' };

async function Overview({ params }: { params: PageProps<'/courses/[id]'>['params'] }) {
  const { id } = await params;
  return <CourseOverview id={id} />;
}

export default function CoursePage(props: PageProps<'/courses/[id]'>) {
  return (
    <Suspense fallback={<div className="p-6 text-[var(--muted)]">Loading the course…</div>}>
      <Overview params={props.params} />
    </Suspense>
  );
}
