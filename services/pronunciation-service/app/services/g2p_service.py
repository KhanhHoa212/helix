import re
import threading
from collections import OrderedDict
from typing import List, Dict, Any
from phonemizer.backend import EspeakBackend
from phonemizer.separator import Separator
import inflect

# Cấu hình Separator chuẩn của phonemizer:
# Các âm vị (kể cả nguyên âm đôi aɪ, eɪ, âm dài uː và âm ghép tʃ, dʒ) cách nhau bởi dấu cách ' '
PHONE_SEPARATOR = Separator(phone=" ", word="|", syllable="")

# Số từ được nhớ phiên âm. Hội thoại lặp lại rất nhiều từ (I, you, the, like, coffee...).
CACHE_SIZE = 20000


class PhonemeConverter:
    """
    Chuyển văn bản tiếng Anh thành chuỗi âm vị IPA chuẩn sử dụng trực tiếp eSpeak NG backend.
    Sử dụng Separator(phone=' ') để giữ nguyên vẹn các token đa ký tự (aɪ, eɪ, aʊ, oʊ, tʃ, dʒ, iː, uː).

    Hiệu năng: hàm phonemize() của phonemizer tạo một backend eSpeak MỚI ở mỗi lần gọi (~0.1 s),
    nên gọi theo từng từ làm một câu 20 từ mất vài giây. Ở đây chỉ tạo backend một lần, phiên âm
    các từ chưa gặp trong MỘT lần gọi, và nhớ kết quả theo từ.
    """

    def __init__(self):
        self.inflect_engine = inflect.engine()
        self._backend = EspeakBackend(
            "en-us",
            preserve_punctuation=False,
            with_stress=False,
        )
        # Thư viện eSpeak không an toàn khi nhiều luồng gọi cùng lúc (scoring chạy trong threadpool).
        self._lock = threading.Lock()
        self._cache: "OrderedDict[str, List[str]]" = OrderedDict()

    def _expand_number_str(self, token: str) -> str:
        if not token.isdigit():
            return token
        words_str = self.inflect_engine.number_to_words(token)
        clean_words = re.findall(r"[A-Za-z]+", words_str)
        return " ".join(clean_words)

    @staticmethod
    def _split_phones(raw_ipa: str) -> List[str]:
        # Tách theo khoảng trắng do PHONE_SEPARATOR tạo ra, loại bỏ dấu ngăn từ '|'
        phones: List[str] = []
        for token in raw_ipa.replace("|", " ").split():
            clean_ph = token.strip()
            if clean_ph and clean_ph != "ː":
                phones.append(clean_ph)
        return phones

    def _phonemize_many(self, texts: List[str]) -> List[List[str]]:
        keys = [t.lower() for t in texts]
        with self._lock:
            missing = [k for k in dict.fromkeys(keys) if k not in self._cache]
            if missing:
                raws = self._backend.phonemize(missing, separator=PHONE_SEPARATOR, strip=True)
                for key, raw in zip(missing, raws):
                    self._cache[key] = self._split_phones(raw)
                while len(self._cache) > CACHE_SIZE:
                    self._cache.popitem(last=False)
            for key in keys:
                self._cache.move_to_end(key)
            return [list(self._cache[key]) for key in keys]

    def _phonemize_single_text(self, text: str) -> List[str]:
        return self._phonemize_many([text])[0]

    def _target_for(self, word: str) -> str:
        return self._expand_number_str(word) if word.isdigit() else word

    def word_to_ipa(self, word: str) -> List[str]:
        clean_word = word.strip()
        if not clean_word:
            return []
        # Nếu từ đứng độc lập là mạo từ "A", phiên âm là schwa thay vì tên chữ cái /eɪ/
        if clean_word.upper() == "A":
            return ["ə"]
        return self._phonemize_single_text(self._target_for(clean_word))

    def text_to_phonemes(self, sentence: str) -> List[Dict[str, Any]]:
        """
        Phân tách câu thành danh sách từ kèm cờ dấu câu và chuỗi IPA chuẩn.
        """
        matches = list(re.finditer(r"\b([A-Za-z0-9']+)([.,!?;:]*)", sentence))
        if not matches:
            return []

        words = [m.group(1) for m in matches]
        lookups = [w for w in words if w.upper() != "A"]
        phonemized = iter(self._phonemize_many([self._target_for(w) for w in lookups]))

        result = []
        for match, w in zip(matches, words):
            phones = ["ə"] if w.upper() == "A" else next(phonemized)
            if phones:
                result.append({
                    "word": w.upper(),
                    "phones": phones,
                    "has_punct_after": bool(match.group(2)),
                })
        return result
