'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { DynamicIcon, type IconName } from 'lucide-react/dynamic';
import { Flag, ImageIcon } from 'lucide-react';
import type { BoardImage } from '@liveai/protocol';
import { api } from '@/lib/net/api';
import { useTiming, type ComponentViewProps } from '../context';

const CAPTION = 46;
/** A picture that takes longer than this gives way to the next one; the last one gets more time. */
const SLOW_MS = 8000;
const LAST_SLOW_MS = 20_000;

/**
 * A real picture pinned to the board: found by the server from the teacher's search phrase, loaded from its own site, shown with its
 * caption and credit, drifting very slowly (like a documentary still) so the board feels alive. While it loads
 * a soft placeholder holds its place; a picture that does not load is replaced by the next one found, and the teacher's icon stands in when none is left. A learner who sees
 * the wrong picture can flag it: the server never shows it for this subject again and the next best one fades in.
 */
export function ImageView({ entry, box }: ComponentViewProps) {
  const { query, subject, caption, icon } = entry.props as { query: string; subject?: string; caption: string; icon?: string };
  const t = useTiming();
  const [images, setImages] = useState<BoardImage[] | undefined>(undefined);
  const image = images && (images[0] ?? null);
  const [loaded, setLoaded] = useState(false);
  const [reporting, setReporting] = useState(false);
  useEffect(() => {
    let live = true;
    void api.resolveImage(query, subject).then((list) => live && setImages(list));
    return () => {
      live = false;
    };
  }, [query, subject]);

  /** Some sites refuse to show their pictures elsewhere, or are very slow: go on to the next picture. */
  const next = () => {
    setLoaded(false);
    setImages((list) => list?.slice(1));
  };
  const last = images?.length === 1;
  useEffect(() => {
    if (!image || loaded) return;
    const timer = setTimeout(next, last ? LAST_SLOW_MS : SLOW_MS);
    return () => clearTimeout(timer);
  }, [image, loaded, last]);

  const report = () => {
    if (!image || reporting) return;
    setReporting(true);
    api
      .reportImage(query, subject, image.source)
      .then((list) => {
        setLoaded(false);
        setImages(list);
      })
      .catch(() => undefined)
      .finally(() => setReporting(false));
  };

  const maxW = box.w - 20;
  const maxH = box.h - CAPTION - 30;
  const ratio = image ? image.width / Math.max(1, image.height) : 4 / 3;
  const w = Math.min(maxW, maxH * ratio);
  const h = w / ratio;

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3" data-target={entry.stepId}>
      <motion.div
        className="group relative overflow-hidden rounded-2xl border-4 border-[color-mix(in_srgb,var(--ink)_85%,transparent)] bg-black/30 shadow-[0_18px_40px_rgba(0,0,0,0.45)]"
        style={{ width: w, height: h, rotate: -0.6 }}
        initial={t.instant ? false : { opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: t.dur(0.6), ease: [0.22, 1, 0.36, 1] }}
      >
        {image === undefined || (image && !loaded) ? <div className="skeleton absolute inset-0 !rounded-none" /> : null}
        {image ? (
          <>
            <motion.img
              key={image.url}
              src={image.url}
              alt={caption}
              onLoad={() => setLoaded(true)}
              onError={() => {
                api.imageBroken(image.url);
                next();
              }}
              className="h-full w-full object-cover"
              initial={false}
              animate={loaded ? { opacity: 1, scale: t.instant ? 1.02 : [1, 1.06] } : { opacity: 0 }}
              transition={{ opacity: { duration: t.dur(0.5) }, scale: { duration: 18, ease: 'linear' } }}
            />
            <button
              type="button"
              data-fit-ignore
              onClick={report}
              disabled={reporting}
              title="Wrong picture? Show a different one"
              aria-label="Wrong picture: show a different one"
              className="absolute right-2 top-2 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-[15px] text-white/90 opacity-0 transition-opacity hover:bg-black/75 focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-60"
            >
              <Flag size={15} aria-hidden />
              {reporting ? 'Finding another…' : 'Wrong picture?'}
            </button>
            <span data-credit className="absolute bottom-0 right-0 max-w-full truncate rounded-tl-lg bg-black/55 px-2.5 py-1 text-[15px] text-white/80" title={image.source}>
              {image.credit}
            </span>
          </>
        ) : image === null ? (
          <div className="flex h-full w-full items-center justify-center bg-[color-mix(in_srgb,var(--hl)_10%,transparent)]">
            <DynamicIcon name={(icon || 'image') as IconName} size={Math.min(w, h) * 0.42} strokeWidth={1.3} className="text-[var(--ink)]" fallback={() => <ImageIcon size={Math.min(w, h) * 0.42} strokeWidth={1.3} className="text-[var(--ink)]" />} />
          </div>
        ) : null}
      </motion.div>
      <motion.div
        className="font-hand max-w-full text-center leading-tight text-[var(--ink)]"
        style={{ fontSize: Math.max(24, Math.min(34, w / 22)), maxWidth: w + 40 }}
        initial={t.instant ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: t.dur(0.35), duration: t.dur(0.4) }}
      >
        {caption}
      </motion.div>
    </div>
  );
}
