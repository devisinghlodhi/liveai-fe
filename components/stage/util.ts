import { stripCues } from '@liveai/protocol';

export function stripCuesForFallback(narration: string): string {
  return stripCues(narration).slice(0, 300);
}
