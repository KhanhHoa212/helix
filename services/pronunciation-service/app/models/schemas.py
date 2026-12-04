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


class AssessmentQuality(BaseModel):
    reliability: str = Field(..., description="Kết luận ĐƯỢC ÁP DỤNG: 'unverified' (cổng không chạy hoặc không bật), 'reliable' hoặc 'uncertain' (bản ghi không khớp văn bản; hiển thị nhưng không tính điểm phiên)")
    verdict: Optional[str] = Field(None, description="Cổng sẽ kết luận gì kể cả khi chưa bật (telemetry): 'reliable', 'uncertain' hoặc null nếu không đủ dữ liệu")
    reasons: List[str] = Field(default_factory=list, description="Mã lý do của verdict: reference_mismatch, sounds_not_heard, weak_alignment")
    heard_rate: float = Field(0.0, description="Tỉ lệ âm vị có dấu vết trong audio (xác suất đỉnh >= 0.2)")
    mean_peak_logp: float = Field(0.0, description="Trung bình đỉnh log-xác suất token mục tiêu theo âm vị")
    ll_gap: float = Field(0.0, description="Chênh log-likelihood decode tự do và căn chỉnh ép theo văn bản, trên mỗi âm vị")
    voiced_ratio: float = Field(0.0, description="Tỉ lệ khung có tiếng nói")
    clipping_ratio: float = Field(0.0, description="Tỉ lệ mẫu chạm trần")
    rms_db: float = Field(-120.0, description="Mức RMS (dBFS)")
    snr_db: float = Field(0.0, description="Ước lượng độ chênh tiếng nói so với nền (dB)")
    peak: float = Field(0.0, description="Biên độ đỉnh")


class AssessmentResponse(BaseModel):
    target_text: str = Field(..., description="Văn bản gốc cần kiểm tra phát âm")
    overall_score: float = Field(..., description="Điểm chính xác tổng quát (0 - 100)")
    fluency_score: float = Field(..., description="Điểm độ trôi chảy (0 - 100)")
    completeness_score: float = Field(..., description="Điểm độ hoàn chỉnh (% số từ được đọc rõ)")
    speech_rate_sps: float = Field(..., description="Tốc độ nói (âm tiết/giây)")
    duration_seconds: float = Field(..., description="Thời lượng bản ghi âm (giây)")
    words: List[WordAssessment] = Field(default_factory=list, description="Chi tiết đánh giá từng từ")
    pedagogical_feedback: Optional[PedagogicalFeedback] = Field(None, description="Nhận xét sư phạm từ AI Coach")
    quality: Optional[AssessmentQuality] = Field(None, description="Tín hiệu chất lượng của lượt chấm và kết luận của cổng kiểm chứng")


class WordPhonemeItem(BaseModel):
    word: str
    phones: List[str]


class PhonemizeResponse(BaseModel):
    text: str
    words: List[WordPhonemeItem]
