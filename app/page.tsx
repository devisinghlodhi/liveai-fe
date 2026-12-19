import { Suspense } from 'react';
import TutorApp from '@/components/TutorApp';

async function Tutor({ searchParams }: { searchParams: PageProps<'/'>['searchParams'] }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return <TutorApp initialCourse={one(sp.course)} initialClass={one(sp.class)} initialSection={one(sp.section)} initialLesson={one(sp.lesson)} resume={one(sp.resume) === '1'} debug={one(sp.debug) === '1'} />;
}

export default function Page(props: PageProps<'/'>) {
  return (
    <Suspense fallback={<div className="p-6 text-[var(--muted)]">Loading the classroom…</div>}>
      <Tutor searchParams={props.searchParams} />
    </Suspense>
  );
}
