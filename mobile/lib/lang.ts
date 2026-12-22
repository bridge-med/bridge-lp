// Language learning: turn a Japanese work log into a study card (translation +
// vocabulary) for English or Korean. The real translation runs server-side
// (developer key) in production; this module ships a glossary-based PREVIEW so
// the feature is demonstrable offline. `generateLangCard` is the swap point.

import { sendIfApproved, type Approve } from './backend';
import { DICT, dictTranslation, matchTerms } from './dict';
import type { LangCode, VocabItem } from './types';

/** Extract known vocabulary (longest-match, de-duplicated) from the text. */
export function extractVocab(text: string, lang: LangCode, limit = 10): VocabItem[] {
  return matchTerms(text, limit).map((term) => {
    const v = dictTranslation(DICT[term], lang);
    return { term, translation: v.translation, reading: v.reading };
  });
}

/** PREVIEW translation: code-switch known terms into the target language. The
 *  production version returns a full, fluent translation from the AI backend. */
export function localLangCard(text: string, lang: LangCode): { translation: string; vocab: VocabItem[] } {
  const vocab = extractVocab(text, lang);
  let translation = text;
  for (const v of vocab) translation = translation.split(v.term).join(v.translation);
  return { translation, vocab };
}

/** Generate a study card. 利用者が「送る」を選んだときだけ AI を使う。それ以外は端末内の単語対応。 */
export async function generateLangCard(text: string, lang: LangCode, approve?: Approve): Promise<{ translation: string; vocab: VocabItem[]; sent: boolean } | null> {
  try {
    const r = await sendIfApproved<{ translation: string; vocab: VocabItem[] }>('translate', { text, lang }, approve);
    if (!r) return null;
    if (!r.sent) return { ...localLangCard(text, lang), sent: false };
    return { translation: r.data.translation ?? '', vocab: Array.isArray(r.data.vocab) ? r.data.vocab : extractVocab(text, lang), sent: true };
  } catch {
    return { ...localLangCard(text, lang), sent: false }; // study aid — degrade gracefully
  }
}
