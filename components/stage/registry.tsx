'use client';

import { Component, type ComponentType, type ReactNode } from 'react';
import { componentSchemas, type ComponentName } from '@liveai/protocol';
import type { ComponentViewProps } from './context';
import { AnalogyView, BulletsView, CompareView, IconView, NoteView, TitleView } from './parts/basic';
import { DiagramView, SequenceView } from './parts/diagram';
import { ChartView, CodeView, HtmlView, MathView, TimelineView } from './parts/rich';
import { ImageView } from './parts/image';

/** Component registry: `c` -> props schema + view. Cue handling is in the board reducer. */
export const registry: Record<ComponentName, { schema: (typeof componentSchemas)[ComponentName]; View: ComponentType<ComponentViewProps> }> = {
  title: { schema: componentSchemas.title, View: TitleView },
  bullets: { schema: componentSchemas.bullets, View: BulletsView },
  diagram: { schema: componentSchemas.diagram, View: DiagramView },
  sequence: { schema: componentSchemas.sequence, View: SequenceView },
  code: { schema: componentSchemas.code, View: CodeView },
  math: { schema: componentSchemas.math, View: MathView },
  compare: { schema: componentSchemas.compare, View: CompareView },
  timeline: { schema: componentSchemas.timeline, View: TimelineView },
  chart: { schema: componentSchemas.chart, View: ChartView },
  analogy: { schema: componentSchemas.analogy, View: AnalogyView },
  note: { schema: componentSchemas.note, View: NoteView },
  html: { schema: componentSchemas.html, View: HtmlView },
  icon: { schema: componentSchemas.icon, View: IconView },
  image: { schema: componentSchemas.image, View: ImageView },
};

/** Per-step error boundary: a rendering exception shows the narration as a note and playback continues. */
export class StepBoundary extends Component<{ fallbackText: string; box: ComponentViewProps['box']; stepId: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn('[stage] component failed to render; showing a note instead', this.props.stepId, err);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const entry = { stepId: this.props.stepId, seq: 0, c: 'note' as const, props: { text: this.props.fallbackText || 'This visual could not be drawn.', tone: 'info' }, allIds: [], drawn: [], progressive: false, complete: true, lines: null, erased: [], dimmed: [] };
    return <NoteView entry={entry} box={this.props.box} />;
  }
}
