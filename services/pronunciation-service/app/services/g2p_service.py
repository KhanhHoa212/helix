import re
from typing import List, Dict, Any
from g2p_en import G2p
import inflect

# Bảng quy đổi chuẩn ARPAbet (CMUdict) sang IPA tương thích với Common Voice Wav2Vec2
ARPA_TO_IPA = {
    # Vowels (Nguyên âm)
    "AA": "ɑ",
    "AE": "æ",
    "AH": "ʌ",     # Mặc định cho AH1, AH2 (nhấn trọng âm)
    "AH0": "ə",    # Nguyên âm không nhấn trọng âm (Unstressed schwa)
    "AO": "ɔ",
    "AW": "aʊ",
    "AY": "aɪ",
    "EH": "ɛ",
    "ER": "ɜ",
    "EY": "eɪ",
    "IH": "ɪ",
    "IH0": "ə",    # IH0 trong âm tiết yếu (như possible, capital) thường giảm về schwa/ɪ
    "IY": "i",
    "OW": "oʊ",
    "OY": "ɔɪ",
    "UH": "ʊ",
    "UW": "u",
    # Consonants (Phụ âm)
    "B": "b",
    "CH": "tʃ",
    "D": "d",
    "DH": "ð",
    "F": "f",
    "G": "ɡ",
    "HH": "h",
    "JH": "dʒ",
    "K": "k",
    "L": "l",
    "M": "m",
    "N": "n",
    "NG": "ŋ",
    "P": "p",
    "R": "r",
    "S": "s",
    "SH": "ʃ",
    "T": "t",
    "TH": "θ",
    "V": "v",
    "W": "w",
    "Y": "j",
    "Z": "z",
    "ZH": "ʒ",
}

# Danh sách các từ phổ thông có nuốt âm tiết (elision) hoặc CMUdict xếp biến thể tên riêng lên đầu
COMMON_NATURAL_REDUCTIONS: Dict[str, List[str]] = {
    "COMFORTABLE": ["k", "ʌ", "m", "f", "t", "ə", "b", "l"],
    "WEDNESDAY": ["w", "ɛ", "n", "z", "d", "eɪ"],
    "CHOCOLATE": ["tʃ", "ɔ", "k", "l", "ə", "t"],
    "VEGETABLE": ["v", "ɛ", "dʒ", "t", "ə", "b", "l"],
    "CAMERA": ["k", "æ", "m", "r", "ə"],
    "INTERESTING": ["ɪ", "n", "t", "r", "ə", "s", "t", "ɪ", "ŋ"],
    "RESTAURANT": ["r", "ɛ", "s", "t", "r", "ɑ", "n", "t"],
    "FAVORITE": ["f", "eɪ", "v", "r", "ə", "t"],
    "EVERYONE": ["ɛ", "v", "r", "i", "w", "ʌ", "n"],
    "READING": ["r", "i", "d", "ɪ", "ŋ"],
    "LIVED": ["l", "ɪ", "v", "d"],
    "LIVE": ["l", "ɪ", "v"],
}


class PhonemeConverter:
    """
    Chuyển văn bản tiếng Anh thành chuỗi âm vị IPA chuẩn.
    Bảo toàn thông tin giảm âm (schwa /ə/) ở các âm tiết không nhấn trọng âm (AH0/IH0).
    """

    def __init__(self):
        self.g2p = G2p()
        self.inflect_engine = inflect.engine()

    def _expand_number(self, token: str) -> List[str]:
        if not token.isdigit():
            return [token]
        words_str = self.inflect_engine.number_to_words(token)
        return [w.upper() for w in re.findall(r"[A-Za-z]+", words_str)]

    def _arpa_list_to_ipa(self, raw_arpa: List[str]) -> List[str]:
        phones: List[str] = []
        for token in raw_arpa:
            token_str = token.strip()
            # Ưu tiên kiểm tra token có hậu tố trọng âm 0 (ví dụ AH0, IH0)
            if token_str in ARPA_TO_IPA:
                phones.append(ARPA_TO_IPA[token_str])
                continue

            clean_token = re.sub(r"\d+", "", token_str).strip()
            if clean_token in ARPA_TO_IPA:
                phones.append(ARPA_TO_IPA[clean_token])
            elif clean_token and clean_token not in [" ", "'", "-", ".", ",", "?", "!"]:
                phones.append(clean_token.lower())
        return phones

    def word_to_ipa(self, word: str) -> List[str]:
        clean_word = word.upper().strip()
        if clean_word in COMMON_NATURAL_REDUCTIONS:
            return list(COMMON_NATURAL_REDUCTIONS[clean_word])

        if clean_word.isdigit():
            expanded_words = self._expand_number(clean_word)
            phones: List[str] = []
            for ew in expanded_words:
                phones.extend(self.word_to_ipa(ew))
            return phones

        raw_arpa = self.g2p(clean_word.lower())
        return self._arpa_list_to_ipa(raw_arpa)

    def text_to_phonemes(self, sentence: str) -> List[Dict[str, Any]]:
        raw_tokens = re.findall(r"\b[A-Za-z0-9']+\b", sentence)
        result = []
        for w in raw_tokens:
            phones = self.word_to_ipa(w)
            if phones:
                result.append({
                    "word": w.upper(),
                    "phones": phones
                })
        return result