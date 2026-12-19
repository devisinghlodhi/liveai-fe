import { languageFamily, stripCues } from '@liveai/protocol';

export function stripCuesForFallback(narration: string): string {
  return stripCues(narration).slice(0, 300);
}

/** Words drawn on the board itself (not from the model), per teaching language. */
const BOARD_WORDS = {
  en: { thinkOf: 'Think of', isLike: 'is like', because: 'because', recap: 'Recap', goDeeper: 'Go deeper', sideNote: 'Side note', drawing: 'The teacher is drawing', plan: "Today's plan", vs: 'vs', quickCheck: 'Quick check', yourAnswer: 'Your answer', skip: 'Skip', checkHelp: 'Click an option, say it, or hold Space and answer by voice.', correct: 'Correct!', answerIs: 'The answer is' },
  hinglish: { thinkOf: 'Socho', isLike: 'bilkul aise jaise', because: 'kyunki', recap: 'Recap', goDeeper: 'Aur jaano', sideNote: 'Side note', drawing: 'Teacher draw kar rahe hain', plan: 'Aaj ka plan', vs: 'vs', quickCheck: 'Quick check', yourAnswer: 'Aapka answer', skip: 'Skip', checkHelp: 'Option choose karein, bolkar batayein, ya Space dabakar voice se answer dein.', correct: 'Sahi!', answerIs: 'Sahi answer hai' },
  hi: { thinkOf: 'सोचिए', isLike: 'बिल्कुल ऐसे जैसे', because: 'क्योंकि', recap: 'दोहराव', goDeeper: 'और जानें', sideNote: 'साइड नोट', drawing: 'शिक्षक बना रहे हैं', plan: 'आज का प्लान', vs: 'बनाम', quickCheck: 'छोटा सवाल', yourAnswer: 'आपका जवाब', skip: 'छोड़ें', checkHelp: 'कोई विकल्प चुनें, बोलकर बताएँ, या Space दबाकर आवाज़ से जवाब दें।', correct: 'सही!', answerIs: 'सही जवाब है' },
};
export type BoardWords = (typeof BOARD_WORDS)['en'];
export function boardWords(language?: string | null): BoardWords {
  return BOARD_WORDS[languageFamily(language)];
}
