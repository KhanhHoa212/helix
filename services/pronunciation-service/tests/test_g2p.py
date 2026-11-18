import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.services.g2p_service import PhonemeConverter


def test_converter():
    converter = PhonemeConverter()

    # 1. Test từ giảm âm tự nhiên
    comf = converter.word_to_ipa("comfortable")
    assert comf == ["k", "ʌ", "m", "f", "t", "ə", "b", "l"]

    # 2. Test khắc phục lỗi CMUdict lấy sai biến thể cho LIVED và READING
    assert converter.word_to_ipa("lived") == ["l", "ɪ", "v", "d"]
    assert converter.word_to_ipa("reading") == ["r", "i", "d", "ɪ", "ŋ"]

    # 3. Test chuyển đổi số đếm trong câu không bị mất từ
    sentence = "Currently, I am 10 years old and in grade 5."
    res = converter.text_to_phonemes(sentence)
    words = [item["word"] for item in res]
    assert "10" in words and "5" in words
    ten_item = next(item for item in res if item["word"] == "10")
    five_item = next(item for item in res if item["word"] == "5")
    assert ten_item["phones"] == ["t", "ɛ", "n"]
    assert five_item["phones"] == ["f", "aɪ", "v"]

    print("\n[SUCCESS] Tất cả kiểm thử G2P đã vượt qua thành công!")


if __name__ == "__main__":
    test_converter()