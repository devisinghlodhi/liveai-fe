'use client';

import katex from 'katex';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { RoughShape } from '../rough';
import { isDrawn, useFocusOpacity, useStage, useTiming, type ComponentViewProps } from '../context';

/* -------------------------------------------------------------------- code */

type Token = { content: string; color?: string };
let shikiPromise: Promise<typeof import('shiki/bundle/web')> | null = null;
const tokenCache = new Map<string, Promise<Token[][]>>();

function highlight(code: string, lang: string, theme: string): Promise<Token[][]> {
  const key = `${theme}|${lang}|${code}`;
  let p = tokenCache.get(key);
  if (!p) {
    shikiPromise ??= import('shiki/bundle/web');
    p = shikiPromise.then(async (sh) => {
      const known = lang in sh.bundledLanguages ? lang : 'text';
      try {
        const r = await sh.codeToTokens(code, { lang: known as any, theme: theme as any });
        return r.tokens.map((line) => line.map((t) => ({ content: t.content, color: t.color })));
      } catch {
        return code.split('\n').map((l) => [{ content: l }]);
      }
    });
    tokenCache.set(key, p);
  }
  return p;
}

export function CodeView({ entry, box }: ComponentViewProps) {
  const { code, lang, title } = entry.props as { code: string; lang: string; title?: string };
  const { theme } = useStage();
  const t = useTiming();
  const lines = code.split('\n');
  const [tokens, setTokens] = useState<Token[][] | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const range = entry.lines;

  useEffect(() => {
    let live = true;
    void highlight(code, lang, theme === 'whiteboard' ? 'github-light' : 'github-dark').then((tk) => live && setTokens(tk));
    return () => {
      live = false;
    };
  }, [code, lang, theme]);

  // keep highlighted lines in view for long code
  useEffect(() => {
    if (!range || !scroller.current) return;
    const el = scroller.current.querySelector<HTMLElement>(`[data-target="line-${range[0]}"]`);
    el?.scrollIntoView({ block: 'center', behavior: t.instant ? 'auto' : 'smooth' });
  }, [range, t.instant]);

  const headerH = title ? 54 : 0;
  // readable first: sized by the longest line and up to 18 lines; longer code scrolls to the highlighted lines
  const longest = Math.max(10, ...lines.map((l) => l.replace(/\t/g, '  ').length));
  const byWidth = (box.w - 90) / (longest * 0.6);
  const byHeight = (box.h - headerH - 40) / (Math.min(lines.length, 18) * 1.5);
  const fs = Math.max(20, Math.min(30, byWidth, byHeight));
  const typeDur = t.dur(Math.min(1.6, 0.06 * lines.length + 0.4));
  return (
    <div className="flex h-full w-full items-center justify-center">
    {/* the panel is as wide as its longest line (a short snippet doesn't sit in a huge empty window) */}
    <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--card-edge)] bg-[var(--code-bg)] shadow-lg" style={{ width: Math.min(box.w, Math.max(box.w * 0.55, longest * fs * 0.6 + 120)), height: Math.min(box.h, lines.length * fs * 1.5 + headerH + 44) }} data-target={entry.stepId}>
      {title && (
        <div className="flex h-[54px] items-center gap-2.5 border-b border-[var(--card-edge)] px-5 font-mono text-[22px] text-[var(--ink-soft)]">
          <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
          <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
          <span className="h-3 w-3 rounded-full bg-[#28c840]" />
          <span className="ml-2">{title}</span>
        </div>
      )}
      <div ref={scroller} className="scroll-thin flex-1 overflow-auto py-4 font-mono" style={{ fontSize: fs, lineHeight: 1.5 }}>
        {lines.map((line, i) => {
          const n = i + 1;
          const hl = range && n >= range[0] && n <= range[1];
          const dim = range && !hl;
          return (
            <motion.div
              key={i}
              data-target={`line-${n}`}
              className="flex whitespace-pre pr-4"
              initial={t.instant ? false : { opacity: 0 }}
              animate={{ opacity: dim ? 0.4 : 1, backgroundColor: hl ? 'rgba(255, 209, 102, 0.16)' : 'rgba(0,0,0,0)' }}
              transition={{ opacity: { delay: t.instant ? 0 : (typeDur * i) / lines.length, duration: t.dur(0.2) }, backgroundColor: { duration: t.dur(0.25) } }}
            >
              <span className="w-12 shrink-0 select-none pr-4 text-right text-[var(--ink-soft)] opacity-50">{n}</span>
              <span className={hl ? 'border-l-2 border-[var(--hl)] pl-2' : 'border-l-2 border-transparent pl-2'}>
                {tokens?.[i]
                  ? tokens[i].map((tk, k) => (
                      <span key={k} style={{ color: tk.color }}>
                        {tk.content}
                      </span>
                    ))
                  : line || ' '}
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
    </div>
  );
}

/* -------------------------------------------------------------------- math */

function texHtml(tex: string): string {
  // KaTeX escapes everything; trust:false blocks \href, \url, \includegraphics etc.
  return katex.renderToString(tex, { throwOnError: false, trust: false, strict: 'ignore', displayMode: true, output: 'html', maxSize: 50, maxExpand: 200 });
}

export function MathView({ entry, box }: ComponentViewProps) {
  const steps = entry.props.steps as { id: string; tex: string }[];
  const t = useTiming();
  const op = useFocusOpacity(entry.stepId);
  const html = useMemo(() => steps.map((s) => texHtml(s.tex)), [steps]);
  const fs = Math.max(20, Math.min(46, (box.h / Math.max(1, steps.length)) * 0.42));
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[var(--ink)]" style={{ fontSize: fs }}>
      {steps.map((s, i) =>
        isDrawn(entry, s.id) ? (
          <motion.div
            key={s.id}
            data-target={s.id}
            className="px-6"
            initial={t.instant ? false : { opacity: 0, y: 14, filter: 'blur(4px)' }}
            animate={{ opacity: op(s.id), y: 0, filter: 'blur(0px)' }}
            transition={{ duration: t.dur(0.5) }}
            // KaTeX output (see docs/DECISIONS.md)
            dangerouslySetInnerHTML={{ __html: html[i] }}
          />
        ) : (
          <div key={s.id} className="invisible px-6" aria-hidden dangerouslySetInnerHTML={{ __html: html[i] }} />
        ),
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- timeline */

export function TimelineView({ entry, box }: ComponentViewProps) {
  const events = entry.props.events as { id: string; label: string; when: string }[];
  const t = useTiming();
  const op = useFocusOpacity(entry.stepId);
  const y = box.h / 2;
  const x0 = 40;
  const x1 = box.w - 40;
  const step = (x1 - x0) / Math.max(1, events.length);
  const lastDrawn = events.reduce((acc, e, i) => (isDrawn(entry, e.id) ? i : acc), -1);
  const lineEnd = entry.complete ? x1 : lastDrawn < 0 ? x0 : x0 + step * (lastDrawn + 0.5);
  const fs = Math.max(16, Math.min(26, step / 7));
  return (
    <div className="relative h-full w-full">
      <svg width={box.w} height={box.h} className="absolute inset-0 overflow-visible">
        <motion.line x1={x0} y1={y} y2={y} stroke="var(--ink)" strokeWidth={3} strokeLinecap="round" initial={false} animate={{ x2: lineEnd }} transition={{ duration: t.dur(0.6) }} />
        {events.map((e, i) =>
          isDrawn(entry, e.id) ? (
            <g key={e.id} opacity={op(e.id)}>
              <RoughShape shape={{ kind: 'ellipse', cx: x0 + step * (i + 0.5), cy: y, w: 26, h: 26 }} seed={`${entry.stepId}-${e.id}`} stroke={`var(--c${(i % 5) + 1})`} fill={`var(--c${(i % 5) + 1})`} fillStyle="solid" draw={t.draw} duration={t.dur(0.35)} />
            </g>
          ) : null,
        )}
      </svg>
      {events.map((e, i) => {
        const cx = x0 + step * (i + 0.5);
        const above = i % 2 === 0;
        return isDrawn(entry, e.id) ? (
          <motion.div
            key={e.id}
            data-target={e.id}
            className="font-hand absolute text-center text-[var(--ink)]"
            style={{ left: cx - step / 2 + 6, width: step - 12, top: above ? y - 150 : y + 30, fontSize: fs }}
            initial={t.instant ? false : { opacity: 0, y: above ? 10 : -10 }}
            animate={{ opacity: op(e.id), y: 0 }}
            transition={{ duration: t.dur(0.4), delay: t.dur(0.2) }}
          >
            <div className="font-chalk" style={{ fontSize: fs * 1.4, color: `var(--c${(i % 5) + 1})` }}>
              {e.when}
            </div>
            <div className="line-clamp-3 leading-normal" title={e.label}>
              {e.label}
            </div>
          </motion.div>
        ) : null;
      })}
    </div>
  );
}

/* ------------------------------------------------------------------- chart */

export function ChartView({ entry, box }: ComponentViewProps) {
  const { kind, labels, series, title } = entry.props as { kind: 'bar' | 'line'; labels: string[]; series: { id?: string; name: string; values: number[] }[]; title?: string };
  const t = useTiming();
  const op = useFocusOpacity(entry.stepId);
  const pad = { l: 90, r: 30, t: title ? 60 : 24, b: 70 };
  const W = box.w - pad.l - pad.r;
  const H = box.h - pad.t - pad.b;
  const all = series.flatMap((s) => s.values).filter(Number.isFinite);
  const max = Math.max(1, ...all);
  const useLog = all.length > 1 && max / Math.max(1e-9, Math.min(...all.filter((v) => v > 0))) > 1000;
  const scaleY = (v: number) => {
    const r = useLog ? Math.log10(Math.max(1, v)) / Math.log10(max) : v / max;
    return pad.t + H - r * H;
  };
  const groupW = W / labels.length;
  const barW = Math.min(70, (groupW * 0.75) / series.length);
  const fmt = (v: number) => (v >= 1e9 ? `${+(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}k` : String(v));
  return (
    <div className="relative h-full w-full" data-target={entry.stepId}>
      <svg width={box.w} height={box.h} className="overflow-visible">
        {title && (
          <text x={box.w / 2} y={36} textAnchor="middle" className="font-chalk" fontSize={36} fill="var(--ink)">
            {title}
          </text>
        )}
        <RoughShape shape={{ kind: 'poly', points: [[pad.l, pad.t], [pad.l, pad.t + H], [pad.l + W, pad.t + H]] }} seed={`${entry.stepId}-axes`} stroke="var(--ink-soft)" draw={t.draw} duration={t.dur(0.5)} />
        {labels.map((l, i) => (
          <text key={i} x={pad.l + groupW * (i + 0.5)} y={pad.t + H + 34} textAnchor="middle" className="font-hand" fontSize={20} fill="var(--ink)">
            {l}
          </text>
        ))}
        {series.map((s, si) => {
          const color = `var(--c${(si % 5) + 1})`;
          const sid = s.id ?? `series.${si}`;
          if (kind === 'line') {
            const pts = s.values.map((v, i) => `${pad.l + groupW * (i + 0.5)},${scaleY(v)}`).join(' ');
            return (
              <g key={si} data-target={sid} opacity={op(sid)}>
                <motion.polyline points={pts} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" initial={t.instant ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: t.dur(1.2) }} />
                {s.values.map((v, i) => (
                  <circle key={i} cx={pad.l + groupW * (i + 0.5)} cy={scaleY(v)} r={6} fill={color} />
                ))}
              </g>
            );
          }
          return (
            <g key={si} data-target={sid} opacity={op(sid)}>
              {s.values.map((v, i) => {
                const x = pad.l + groupW * i + (groupW - barW * series.length) / 2 + barW * si;
                const y = scaleY(v);
                return (
                  <g key={i}>
                    <motion.rect x={x} width={barW - 6} fill={color} rx={3} initial={t.instant ? false : { y: pad.t + H, height: 0 }} animate={{ y, height: pad.t + H - y }} transition={{ duration: t.dur(0.8), delay: t.dur(0.1 * i + 0.2 * si) }} />
                    <text x={x + (barW - 6) / 2} y={y - 8} textAnchor="middle" fontSize={16} fill="var(--ink-soft)">
                      {fmt(v)}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
        {series.length > 1 &&
          series.map((s, si) => (
            <g key={si} transform={`translate(${pad.l + 20 + si * 220} ${box.h - 14})`}>
              <rect width={18} height={18} y={-14} fill={`var(--c${(si % 5) + 1})`} rx={3} />
              <text x={26} className="font-hand" fontSize={20} fill="var(--ink)">
                {s.name}
              </text>
            </g>
          ))}
        {useLog && (
          <text x={pad.l} y={pad.t - 6} fontSize={14} fill="var(--ink-soft)">
            log scale
          </text>
        )}
      </svg>
    </div>
  );
}

/* -------------------------------------------------------------------- html */

/** Sandboxed escape hatch: no same-origin, strict CSP, vendored Tailwind, no network. */
export function HtmlView({ entry, box }: ComponentViewProps) {
  const { html, height } = entry.props as { html: string; height?: number };
  const frame = useRef<HTMLIFrameElement>(null);
  const [h, setH] = useState(Math.min(box.h, height ?? box.h));
  const { focus, theme } = useStage();
  const nonce = useMemo(() => Math.random().toString(36).slice(2), []);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const srcDoc = useMemo(
    () => `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'nonce-${nonce}' ${origin}/vendor/tailwind-browser.js">
<script src="${origin}/vendor/tailwind-browser.js"></script>
<style>html{font-size:26px;color-scheme:normal}html,body{margin:0;overflow:hidden;background:transparent;color:${theme === 'whiteboard' ? '#1f2933' : '#f3f0e6'};font-family:system-ui,sans-serif}
[data-id]{transition:box-shadow .25s,opacity .3s,transform .25s}.cue-hl{box-shadow:0 0 0 4px #ffd166;transform:scale(1.03)}.cue-dim{opacity:.55}.cue-hidden{opacity:0}</style>
</head><body>${html}
<script nonce="${nonce}">
(function(){
  var maxH=0,de=document.documentElement;
  var post=function(){parent.postMessage({__tutor:1,height:de.scrollHeight},'*')};
  // the root font is board-sized (26px of the 1600px board); shrink the whole page only when it would not fit its slot
  // keep text readable: text too close to the colour behind it (light text on a white table) turns dark or light
  var cx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});cx.canvas.width=cx.canvas.height=1;
  var rgb=function(c){if(!c||c==='transparent')return null;cx.clearRect(0,0,1,1);cx.fillStyle=c;cx.fillRect(0,0,1,1);var d=cx.getImageData(0,0,1,1).data;return {r:d[0],g:d[1],b:d[2],a:d[3]/255}};
  var lum=function(c){var f=function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.2)};return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b)};
  var bgOf=function(el){for(;el&&el.nodeType===1;el=el.parentElement){var c=rgb(getComputedStyle(el).backgroundColor);if(c&&c.a>0.5)return c}return null};
  var contrast=function(){document.querySelectorAll('body *').forEach(function(el){
    if(!el.childNodes.length||![].some.call(el.childNodes,function(n){return n.nodeType===3&&n.textContent.trim()}))return;
    var bg=bgOf(el),fg=rgb(getComputedStyle(el).color);if(!bg||!fg)return;
    var a=lum(bg),b=lum(fg),r=(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
    if(r<3)el.style.color=a>0.4?'#1f2933':'#f3f0e6'});
    // svg labels are painted with fill: check them against the board behind the frame
    var board=rgb(getComputedStyle(document.body).color),boardDark=board&&lum(board)>0.4;
    document.querySelectorAll('svg text').forEach(function(t){var f=rgb(getComputedStyle(t).fill);if(!f||!board)return;
      var bg=bgOf(t.closest('svg').parentElement)||(boardDark?{r:20,g:30,b:28}:{r:250,g:248,b:240});
      var a=lum(bg),b=lum(f),r=(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);if(r<3)t.style.fill=a>0.4?'#1f2933':'#f3f0e6'})};
  var fit=function(){contrast();var b=document.body;b.style.zoom='';var k=Math.min(1,innerWidth/Math.max(1,de.scrollWidth),maxH?maxH/Math.max(1,de.scrollHeight):1);if(k<0.99)b.style.zoom=String(k);post()};
  new ResizeObserver(post).observe(document.body);[50,300,900].forEach(function(t){setTimeout(fit,t)});
  addEventListener('message',function(e){var d=e.data;if(!d||!d.__tutor)return;
    if(d.action==='fit'){maxH=d.maxH;fit();return}
    var all=document.querySelectorAll('[data-id]');
    if(d.action==='highlight'){all.forEach(function(el){var on=el.getAttribute('data-id')===d.id;el.classList.toggle('cue-hl',on);el.classList.toggle('cue-dim',!on)})}
    if(d.action==='reveal'){all.forEach(function(el){if(el.getAttribute('data-id')===d.id)el.classList.remove('cue-hidden')})}
    if(d.action==='clear'){all.forEach(function(el){el.classList.remove('cue-hl','cue-dim')})}
  });
})();
</script></body></html>`,
    [html, nonce, origin, theme],
  );

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data?.__tutor) return;
      if (typeof e.data.height === 'number') setH(Math.min(box.h, Math.max(60, e.data.height)));
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [box.h]);

  // tell the frame how tall its slot is, so it can shrink to fit
  const sendFit = () => frame.current?.contentWindow?.postMessage({ __tutor: 1, action: 'fit', maxH: box.h }, '*');
  useEffect(sendFit, [box.h]);

  // forward highlight cues into the frame (highlight and reveal only)
  useEffect(() => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    if (focus?.stepId === entry.stepId && focus.target) w.postMessage({ __tutor: 1, action: 'highlight', id: focus.target }, '*');
    else w.postMessage({ __tutor: 1, action: 'clear' }, '*');
    for (const id of entry.drawn) w.postMessage({ __tutor: 1, action: 'reveal', id }, '*');
  }, [focus, entry.stepId, entry.drawn]);

  return (
    <div className="flex h-full w-full items-center justify-center" data-target={entry.stepId}>
      <iframe ref={frame} title="illustration" sandbox="allow-scripts" srcDoc={srcDoc} onLoad={sendFit} className="w-full border-0" style={{ height: h, maxHeight: box.h, colorScheme: 'normal' /* same scheme inside and out, or the browser paints the frame white */ }} />
    </div>
  );
}
