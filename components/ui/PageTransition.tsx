import { ViewTransition, type ReactNode } from 'react';

/**
 * Pages flow into each other: on a navigation (a Link or router.push) the old page fades out and the new one
 * rises in softly. It lives in each page, not the layout, because layouts persist and never enter or exit.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="page" exit="page" default="none">
      {children}
    </ViewTransition>
  );
}
