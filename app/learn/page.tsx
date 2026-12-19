import { PageTransition } from '@/components/ui/PageTransition';
import { Suspense } from 'react';
import TutorApp from '@/components/TutorApp';

export const metadata = { title: 'Classroom · AI Visual Tutor' };

async function Tutor({ searchParams }: { searchParams: PageProps<'/learn'>['searchParams'] }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return <TutorApp initialCourse={one(sp.course)} initialClass={one(sp.class)} initialSection={one(sp.section)} initialLesson={one(sp.lesson)} initialAsk={one(sp.ask)} resume={one(sp.resume) === '1'} debug={one(sp.debug) === '1'} />;
}

export default function Page(props: PageProps<'/learn'>) {
  return (
    <PageTransition>
      <Suspense fallback={<div className="p-6 text-[var(--muted)]">Loading…</div>}>
        <Tutor searchParams={props.searchParams} />
      </Suspense>
    </PageTransition>
  );
}
