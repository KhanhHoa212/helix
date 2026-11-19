import json
import logging
from typing import Dict, Any, Optional, List, Tuple, Set
from app.config import GEMINI_API_KEY, GEMINI_MODEL

logger = logging.getLogger("pronunciation_service.gemini_coach")

try:
    from google import genai
    from google.genai import types
    GENAI_AVAILABLE = True
except ImportError:
    GENAI_AVAILABLE = False
    logger.warning("Thư viện 'google-genai' chưa được cài đặt. LLM feedback sẽ dùng fallback.")

# Cẩm nang khẩu hình & cặp từ tối thiểu chuyên biệt cho người học Việt Nam
PHONEME_GUIDES: Dict[str, Tuple[str, List[str]]] = {
    "θ": ("Đặt nhẹ đầu lưỡi giữa hai hàm răng và thổi hơi đều (không bật thành âm /t/ tiếng Việt).", ["math - mat", "think - sink"]),
    "ð": ("Đặt đầu lưỡi giữa hai hàm răng và đẩy hơi làm rung dây thanh quản (tránh đọc thành /d/ hoặc /z/).", ["this - dis", "they - day"]),
    "s": ("Khép nhẹ hai hàm răng, đẩy luồng hơi xì sắc qua kẽ răng.", ["see - she", "sip - zip"]),
    "z": ("Giữ khẩu hình như âm /s/ nhưng làm rung dây thanh quản ở cổ họng.", ["zoo - sue", "eyes - ice"]),
    "ʃ": ("Chu nhẹ môi về phía trước, nâng lưỡi và đẩy hơi mạnh tạo âm 'sh' (tránh đọc nhẹ thành /s/).", ["she - see", "wash - watch"]),
    "tʃ": ("Chạm đầu lưỡi lên vòm miệng trên, hơi chu môi và bật hơi dứt khoát (khác với âm 'ch' nhẹ của tiếng Việt).", ["chin - shin", "cheap - sheep"]),
    "dʒ": ("Chu nhẹ môi, chạm lưỡi lên vòm miệng và bật âm có rung dây thanh quản.", ["jam - yam", "jeep - cheap"]),
    "t": ("Chạm đầu lưỡi vào chân răng trên rồi bật hơi rõ nét, đặc biệt lưu ý không bỏ quên khi đứng cuối từ.", ["let - led", "hat - had"]),
    "d": ("Đặt đầu lưỡi ở chân răng trên, bật âm có rung thanh quản.", ["do - to", "bed - bet"]),
    "k": ("Nâng cuống lưỡi chạm vòm họng mềm rồi bật hơi dứt khoát.", ["back - bag", "coat - goat"]),
    "p": ("Mím hai môi rồi bật mạnh luồng hơi ra ngoài (tránh đọc thành /b/).", ["cap - cab", "pie - buy"]),
    "v": ("Răng cửa hàm trên chạm nhẹ vào lòng môi dưới và đẩy hơi rung thanh quản.", ["lived - lift", "van - fan"]),
    "r": ("Cong đầu lưỡi hướng lên vòm họng trên (không chạm vào vòm miệng) và hơi tròn môi.", ["right - light", "near - knee"]),
    "l": ("Đặt đầu lưỡi chạm chắc vào phần lợi ngay sau răng cửa hàm trên (nâng cuống lưỡi nếu ở cuối từ).", ["light - right", "school - cool"]),
    "æ": ("Mở rộng miệng theo cả chiều ngang và chiều dọc (hạ thấp hàm dưới, âm nằm giữa A và E).", ["bad - bed", "pan - pen"]),
    "ɑ": ("Mở rộng khoang miệng, hạ thấp cuống lưỡi và hàm dưới để phát âm /ɑː/ sâu.", ["hot - hut", "father - further"]),
    "ɔ": ("Tròn môi và hạ nhẹ hàm dưới, kéo lưỡi nhẹ về phía sau.", ["born - burn", "call -rot"]),
    "ʌ": ("Thả lỏng môi và lưỡi ở vị trí trung tâm khoang miệng, phát âm ngắn gọn.", ["cut - cat", "love - live"]),
    "ə": ("Thả lỏng hoàn toàn cơ miệng, phát âm lướt nhẹ và ngắn (âm schwa không nhấn trọng âm).", ["about - boat", "support - sport"]),
    "ɜ": ("Môi hơi mở tự nhiên, nâng phần giữa lưỡi và cong nhẹ đầu lưỡi tạo âm dài.", ["bird - bed", "work - walk"]),
    "ɪ": ("Miệng mở hẹp tự nhiên, môi thả lỏng và phát âm ngắn, dứt khoát (tránh kéo dài thành /iː/).", ["live - leave", "sit - seat"]),
    "i": ("Kéo nhẹ hai khóe miệng sang ngang như đang mỉm cười, giữ âm ngân dài hơn /ɪ/.", ["seat - sit", "dream - dim"]),
    "u": ("Tròn nhỏ hai môi hướng về phía trước, nâng cao cuống lưỡi.", ["food - foot", "soon - sun"]),
    "aʊ": ("Mở rộng miệng ở âm /a/ đầu rồi nhanh chóng thu tròn môi trượt sang âm /ʊ/.", ["house - horse", "now - know"]),
    "eɪ": ("Bắt đầu từ âm /e/ rồi nâng lưỡi trượt mượt mà lên vị trí âm /ɪ/ (không đọc cụt thành 'ê' tiếng Việt).", ["name - nem", "late - let"]),
    "ɔɪ": ("Bắt đầu ở vị trí tròn môi /ɔ/ rồi kéo miệng sang ngang trượt về âm /ɪ/.", ["boy - buy", "oil - all"]),
}


class GeminiPronunciationCoach:
    def __init__(self):
        self.api_key = GEMINI_API_KEY
        self.model_name = GEMINI_MODEL
        self.client = None
        if GENAI_AVAILABLE and self.api_key:
            try:
                self.client = genai.Client(api_key=self.api_key)
                logger.info("Gemini Client initialized with model: %s", self.model_name)
            except Exception as e:
                logger.error("Không thể khởi tạo Gemini Client: %s", e)

    async def generate_feedback(self, target_sentence: str, evaluation: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        flawed_items = []
        for w in evaluation.get("words", []):
            phones = w.get("phones", [])
            num_phones = len(phones)
            for idx, ph in enumerate(phones):
                detected_sub = ph.pop("_detected_substitute", None)
                if ph.get("accuracy_score", 100) < 55.0:
                    position = "initial" if idx == 0 else ("final" if idx == num_phones - 1 else "medial")
                    flawed_items.append({
                        "word": w["word"],
                        "phone": ph["phone"],
                        "position": position,
                        "detected_as": detected_sub,
                        "score": ph["accuracy_score"],
                        "status": ph.get("status", "poor")
                    })

        if not flawed_items:
            return {
                "summary": "Phát âm rất chuẩn xác! Các âm vị đều rõ ràng và đúng khẩu hình.",
                "corrections": [],
                "practice_advice": "Hãy tiếp tục duy trì và luyện tập thêm ngữ điệu (intonation) để giọng tự nhiên hơn."
            }

        # Ưu tiên xếp lỗi phụ âm đuôi (final) và các lỗi điểm thấp nhất lên trước, đồng thời khử trùng lặp (word, phone)
        flawed_items_sorted = sorted(
            flawed_items,
            key=lambda x: (0 if x["position"] == "final" and x["phone"] not in ("r", "ə") else 1, x["score"])
        )
        unique_flawed: List[Dict[str, Any]] = []
        seen_keys: Set[Tuple[str, str]] = set()
        for item in flawed_items_sorted:
            key = (item["word"], item["phone"])
            if key not in seen_keys:
                seen_keys.add(key)
                unique_flawed.append(item)

        top_flawed = unique_flawed[:12]

        if not self.client:
            return self._build_rule_based_fallback(flawed_items, top_flawed)

        prompt = f"""Bạn là một chuyên gia huấn luyện phát âm tiếng Anh cho học sinh Việt Nam (Pronunciation Coach).
Dựa trên kết quả chấm điểm âm vị (Wav2Vec2 CTC-GOP):
- Câu mục tiêu: "{target_sentence}"
- Top các âm vị phát âm yếu nhất (kèm vị trí initial/medial/final và âm thực tế nhận diện được 'detected_as'):
{json.dumps(top_flawed, ensure_ascii=False, indent=2)}

Hãy phân tích tối đa 3-4 lỗi tiêu biểu nhất (mỗi lỗi thuộc một từ khác nhau):
1. Dựa vào 'position' và 'detected_as', giải thích lỗi theo đúng thói quen phát âm của người Việt (ví dụ: nuốt âm đuôi khi position='final', đọc nguyên âm đôi bị cụt âm lướt, hoặc nhầm sang âm 'detected_as').
2. Hướng dẫn cách đặt khẩu hình (môi, răng, lưỡi, luồng hơi) và 2 cặp từ tương phản (minimal pairs).

YÊU CẦU: Phản hồi thuần JSON đúng cấu trúc sau:
{{
  "summary": "Tóm tắt ngắn 1 câu nhận xét phát âm tổng quan.",
  "corrections": [
    {{
      "word": "từ có lỗi",
      "phoneme": "ký hiệu IPA",
      "issue_vi": "Giải thích lỗi cụ thể theo đúng vị trí âm và âm bị nhầm",
      "mouth_guide": "Hướng dẫn chi tiết khẩu hình miệng, môi, lưỡi, luồng hơi",
      "minimal_pairs": ["cặp 1", "cặp 2"]
    }}
  ],
  "practice_advice": "Lời khuyên luyện tập ngắn, dễ áp dụng ngay."
}}"""

        try:
            response = await self.client.aio.models.generate_content(
                model=self.model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.2
                )
            )
            return json.loads(response.text)
        except Exception as e:
            logger.warning("Lỗi khi gọi Gemini API (%s). Sử dụng fallback sẵn định.", e)
            return self._build_rule_based_fallback(flawed_items, top_flawed)

    def _build_rule_based_fallback(self, all_flawed: list, top_flawed: list) -> Dict[str, Any]:
        corrections = []
        used_words: Set[str] = set()

        for item in top_flawed:
            if len(corrections) >= 3:
                break
            word = item["word"]
            if word in used_words:
                continue
            used_words.add(word)

            ph = item["phone"]
            pos = item.get("position", "medial")
            detected_as = item.get("detected_as")
            pos_vi = "đầu" if pos == "initial" else ("cuối" if pos == "final" else "giữa")

            default_guide = "Hãy chú ý mở đúng khẩu hình miệng và giữ luồng hơi ổn định khi phát âm."
            mouth_guide, minimal_pairs = PHONEME_GUIDES.get(ph, (default_guide, []))

            sub_hint = f" (đang có xu hướng lệch sang âm /{detected_as}/)" if detected_as and detected_as != ph else ""

            if ph in ["t", "d", "k", "p"] and pos == "final":
                issue = f"Âm bật đuôi /{ph}/ ở cuối từ '{word}' bị nuốt hoặc chưa bật hơi rõ ràng{sub_hint}."
            elif ph in ["s", "z", "ʃ", "ʒ", "θ", "ð"] and pos == "final":
                issue = f"Âm xát đuôi /{ph}/ ở cuối từ '{word}' bị bỏ sót hoặc thiếu luồng hơi xì{sub_hint}."
            elif ph in ["aʊ", "aɪ", "eɪ", "oʊ", "ɔɪ"]:
                issue = f"Nguyên âm đôi /{ph}/ ở {pos_vi} từ '{word}' bị đọc hẹp khẩu hình hoặc thiếu độ lướt sang âm thứ hai{sub_hint}."
            elif ph == "r" and pos == "final":
                issue = f"Âm /{ph}/ cuối từ '{word}' không cong lưỡi (theo lối phát âm Anh-Anh) hoặc bị lướt qua."
            else:
                issue = f"Âm /{ph}/ ở vị trí {pos_vi} từ '{word}' phát âm chưa chuẩn khẩu hình{sub_hint}."

            corrections.append({
                "word": word,
                "phoneme": ph,
                "issue_vi": issue,
                "mouth_guide": mouth_guide,
                "minimal_pairs": minimal_pairs
            })

        return {
            "summary": f"Phát âm nhìn chung rõ ràng, cần lưu ý cải thiện {len(all_flawed)} vị trí âm vị để chuẩn xác hơn.",
            "corrections": corrections,
            "practice_advice": "Hãy tập trung bật rõ các phụ âm cuối từ (/t/, /d/, /s/, /z/) và mở rộng khẩu hình ở các nguyên âm đôi."
        }