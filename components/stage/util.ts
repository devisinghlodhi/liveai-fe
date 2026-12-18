import { stripCues } from '@liveai/protocol';

export function stripCuesForFallback(narration: string): string {
  return stripCues(narration).slice(0, 300);
}

/** Words drawn on the board itself (not from the model), per teaching language. */
const BOARD_WORDS = {
  en: { thinkOf: 'Think of', isLike: 'is like', because: 'because', recap: 'Recap', goDeeper: 'Go deeper', sideNote: 'Side note', drawing: 'The teacher is drawing', plan: "Today's plan", vs: 'vs' },
  hi: { thinkOf: 'सोचिए', isLike: 'बिल्कुल ऐसे जैसे', because: 'क्योंकि', recap: 'दोहराव', goDeeper: 'और जानें', sideNote: 'साइड नोट', drawing: 'शिक्षक बना रहे हैं', plan: 'आज का प्लान', vs: 'बनाम' },
};
export type BoardWords = (typeof BOARD_WORDS)['en'];
export function boardWords(language?: string | null): BoardWords {
  return language?.toLowerCase().startsWith('hi') ? BOARD_WORDS.hi : BOARD_WORDS.en;
}
