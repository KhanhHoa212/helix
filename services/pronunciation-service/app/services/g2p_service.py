import re
from typing import List, Dict, Any
from phonemizer import phonemize
from phonemizer.separator import Separator
import inflect

# Cấu hình Separator chuẩn của phonemizer:
# Các âm vị (kể cả nguyên âm đôi aɪ, eɪ, âm dài uː và âm ghép tʃ, dʒ) cách nhau bởi dấu cách ' '
PHONE_SEPARATOR = Separator(phone=" ", word="|", syllable="")


class PhonemeConverter:
    """
    Chuyển văn bản tiếng Anh thành chuỗi âm vị IPA chuẩn sử dụng trực tiếp eSpeak NG backend.
    Sử dụng Separator(phone=' ') để giữ nguyên vẹn các token đa ký tự (aɪ, eɪ, aʊ, oʊ, tʃ, dʒ, iː, uː).
    """

    def __init__(self):
        self.inflect_engine = inflect.engine()

    def _expand_number_str(self, token: str) -> str:
        if not token.isdigit():
            return token
        words_str = self.inflect_engine.number_to_words(token)
        clean_words = re.findall(r"[A-Za-z]+", words_str)
        return " ".join(clean_words)

    def _phonemize_single_text(self, text: str) -> List[str]:
        raw_ipa = phonemize(
            text.lower(),
            language="en-us",
            backend="espeak",
            separator=PHONE_SEPARATOR,
            strip=True,
            preserve_punctuation=False,
            with_stress=False,
        )
        # Tách theo khoảng trắng do PHONE_SEPARATOR tạo ra, loại bỏ dấu ngăn từ '|'
        phones: List[str] = []
        for token in raw_ipa.replace("|", " ").split():
            clean_ph = token.strip()
            if clean_ph and clean_ph != "ː":
                phones.append(clean_ph)
        return phones

    def word_to_ipa(self, word: str) -> List[str]:
        clean_word = word.strip()
        if not clean_word:
            return []
        # Nếu từ đứng độc lập là mạo từ "A", phiên âm là schwa thay vì tên chữ cái /eɪ/
        if clean_word.upper() == "A":
            return ["ə"]
        target_str = self._expand_number_str(clean_word) if clean_word.isdigit() else clean_word
        return self._phonemize_single_text(target_str)

    def text_to_phonemes(self, sentence: str) -> List[Dict[str, Any]]:
        """
        Phân tách câu thành danh sách từ kèm cờ dấu câu và chuỗi IPA chuẩn.
        """
        matches = list(re.finditer(r"\b([A-Za-z0-9']+)([.,!?;:]*)", sentence))
        if not matches:
            return []

        result = []
        for match in matches:
            w = match.group(1)
            punct = match.group(2)
            phones = self.word_to_ipa(w)
            if phones:
                result.append({
                    "word": w.upper(),
                    "phones": phones,
                    "has_punct_after": bool(punct),
                })
        return result