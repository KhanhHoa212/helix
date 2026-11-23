from typing import List, Tuple, Optional, Any
from pydantic import BaseModel, Field


class PhoneAssessment(BaseModel):
    phone: str = Field(..., description="Ký hiệu âm vị IPA mục tiêu (ví dụ: 'k', 'ʌ', 'm')")
    raw_gop: float = Field(..., description="Điểm GOP thô (log-posterior ratio, thường từ -10.0 đến 0.0)")
    accuracy_score: float = Field(..., description="Điểm chuẩn hóa từ 0.0 đến 100.0")
    status: str = Field(..., description="'correct' (>=75), 'fair' (50-74), 'poor' (<50), 'missing'")
    time_range: Tuple[float, float] = Field(..., description="Khoảng thời gian (giây) [start, end]")


class WordAssessment(BaseModel):
    word: str = Field(..., description="Từ mục tiêu")
    score: float = Field(..., description="Điểm trung bình của từ (0 - 100)")
    status: str = Field(..., description="'correct', 'fair', hoặc 'poor'")
    phones: List[PhoneAssessment] = Field(default_factory=list, description="Chi tiết từng âm vị của từ")


class PedagogicalCorrection(BaseModel):
    word: str = Field(..., description="Từ chứa âm bị phát âm sai")
    phoneme: str = Field(..., description="Âm vị bị sai")
    issue_vi: str = Field(..., description="Mô tả lỗi người Việt thường mắc phải")
    mouth_guide: str = Field(..., description="Chỉ dẫn khẩu hình môi, răng, lưỡi, hơi thở")
    minimal_pairs: List[str] = Field(default_factory=list, description="Cặp từ tương phản để luyện tập")


class PedagogicalFeedback(BaseModel):
    summary: str = Field(..., description="Tóm tắt nhận xét tổng quan")
    corrections: List[PedagogicalCorrection] = Field(default_factory=list, description="Danh sách các điểm cần khắc phục")
    practice_advice: str = Field(..., description="Lời khuyên luyện tập tiếp theo")


class AssessmentResponse(BaseModel):
    target_text: str = Field(..., description="Văn bản gốc cần kiểm tra phát âm")
    overall_score: float = Field(..., description="Điểm chính xác tổng quát (0 - 100)")
    fluency_score: float = Field(..., description="Điểm độ trôi chảy (0 - 100)")
    completeness_score: float = Field(..., description="Điểm độ hoàn chỉnh (% số từ được đọc rõ)")
    speech_rate_sps: float = Field(..., description="Tốc độ nói (âm tiết/giây)")
    duration_seconds: float = Field(..., description="Thời lượng bản ghi âm (giây)")
    words: List[WordAssessment] = Field(default_factory=list, description="Chi tiết đánh giá từng từ")
    pedagogical_feedback: Optional[PedagogicalFeedback] = Field(None, description="Nhận xét sư phạm từ AI Coach")


class WordPhonemeItem(BaseModel):
    word: str
    phones: List[str]


class PhonemizeResponse(BaseModel):
    text: str
    words: List[WordPhonemeItem]
