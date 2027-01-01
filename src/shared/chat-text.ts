// Only the latest message decides the reply language, including suggestion clicks.
export function isHinglish(message: string) {
  return /[\u0900-\u097f]|\b(?:mujhe|mujhko|mere|mera|meri|maine|humne|hamara|hamari|hamare|aap|tum|tumhe|batao|btao|bataye|bataiye|bata|dikhao|dikha|banao|bnao|karo|kro|karna|kar|kya|kyu|kyun|kaise|kaisa|kahan|kaha|kab|kitn[aei]|kaun|koun|kisne|kisko|kisse|kaunsi|liye|mein|hain|hai|hu|hoon|chahiye|chaiye|nahi|nhi|aur|abhi|thoda|kuch|achha|accha|kharcha|paise|dena|lena|bacha|aaj|kal|ghumne|ghoomne|jagah|sasta|badiya|samjhao|theek|haan|hindi|hinglish)\b/i.test(message);
}

export function formatReply(text: string) {
  return text
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*[*+-][ \t]+/gm, "• ")
    .replace(/[ \t]+\*[ \t]+(?=\*\*)/g, "\n• ")
    .replace(/\*{2,}/g, "")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,:;!?)]|$)/g, "$1$2")
    .replace(/(^|\n)\s*\*$/g, "$1");
}
