import type { ListeningDictationStatus } from "../../types/listening";
import { spokenWords } from "./listeningText";

/** How a kind of dictation mistake is named in the summary, and what to listen for next time (in Vietnamese). */
const CATEGORIES: Record<
  Exclude<ListeningDictationStatus, "correct">,
  { label: string; tip: string }
> = {
  ending: {
    label: "Word endings (-s, -ed)",
    tip: "Âm cuối -s/-ed rất nhẹ khi nói nhanh. Nghe kỹ cuối từ và để ý ngữ pháp: số nhiều, ngôi thứ ba, quá khứ.",
  },
  function_word: {
    label: "Small grammar words",
    tip: "Các từ ngắn như a, the, to, of, is, have thường bị nói lướt và dính vào từ bên cạnh.",
  },
  number: {
    label: "Numbers",
    tip: "Phân biệt -teen (nhấn âm cuối: thirTEEN) và -ty (nhấn âm đầu: THIRty).",
  },
  spelling: {
    label: "Spelling",
    tip: "Bạn đã nghe ra từ, nhưng viết sai chính tả.",
  },
  missed: {
    label: "Words left out",
    tip: "Có từ bị bỏ sót. Đếm số từ của câu và nghe lại để tìm chỗ thiếu.",
  },
  wrong_word: {
    label: "Different word heard",
    tip: "Bạn nghe thành một từ khác. Hãy nghe chậm lại đoạn đó và để ý ngữ cảnh.",
  },
  extra: {
    label: "Extra words",
    tip: "Có từ được gõ thêm mà câu không có.",
  },
};

export const dictationCategory = (status: ListeningDictationStatus) =>
  status === "correct"
    ? { label: "Right", tip: "" }
    : (CATEGORIES[status] ?? { label: status, tip: "" });

/**
 * The hint: each word of the sentence with only its first letter shown ("Dolphins sleep" → "D_______ s____").
 * Punctuation and apostrophes stay, so the student also sees how many words there are and how long each is.
 */
export function dictationHint(text: string): string {
  let out = "";
  let at = 0;
  for (const word of spokenWords(text)) {
    out += text.slice(at, word.index);
    const [first, ...rest] = Array.from(word.text);
    out += first + rest.map((c) => (/[\p{L}\p{Nd}]/u.test(c) ? "_" : c)).join("");
    at = word.index + word.length;
  }
  return out + text.slice(at);
}

/** Right words as a whole percentage (0 when there are no words). */
export const wordShare = (correct: number, total: number) =>
  total > 0 ? Math.round((correct / total) * 100) : 0;
