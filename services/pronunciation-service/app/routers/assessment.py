import logging
from fastapi import APIRouter, UploadFile, File, Form, Request, HTTPException, status
from starlette.concurrency import run_in_threadpool
from app.config import GATE_ENFORCE, GATE_MAX_LL_GAP, GATE_MIN_HEARD_RATE, GATE_MIN_MEAN_PEAK_LOGP, MAX_UPLOAD_BYTES
from app.models.schemas import AssessmentQuality, AssessmentResponse, PhonemizeResponse, WordPhonemeItem
from app.services.quality_gate import GateThresholds, judge

logger = logging.getLogger("pronunciation_service.router")
router = APIRouter(prefix="/api/v1/pronunciation", tags=["Pronunciation Assessment"])

GATE_THRESHOLDS = (
    GateThresholds(GATE_MAX_LL_GAP, GATE_MIN_HEARD_RATE, GATE_MIN_MEAN_PEAK_LOGP) if GATE_MAX_LL_GAP is not None else None
)


def build_quality(signals: dict, check_reference: bool) -> AssessmentQuality:
    """Tín hiệu luôn được trả về. Cổng chỉ phán khi văn bản tham chiếu là transcript, và chỉ ÁP DỤNG khi GATE_ENFORCE=on."""
    verdict = judge(signals, GATE_THRESHOLDS) if check_reference else judge(None, None)
    applied = verdict.verdict if (GATE_ENFORCE and verdict.verdict) else "unverified"
    return AssessmentQuality(reliability=applied, verdict=verdict.verdict, reasons=list(verdict.reasons), **signals)


@router.post(
    "/assess",
    response_model=AssessmentResponse,
    summary="Chấm điểm phát âm đoạn ghi âm so với văn bản mục tiêu"
)
async def assess_pronunciation(
    request: Request,
    audio: UploadFile = File(..., description="File ghi âm (WAV, MP3, WebM, OGG)"),
    target_text: str = Form(..., description="Văn bản hoặc câu mẫu cần đối chiếu"),
    # Mặc định tắt: mỗi lần bật là thêm một lời gọi Gemini. Backend tự viết nhận xét nên luôn gửi false.
    include_feedback: bool = Form(False, description="Có sinh nhận xét sư phạm từ Gemini hay không"),
    # target_text là transcript của lời học sinh (không phải câu được yêu cầu đọc): cho phép cổng kiểm tra bản ghi có khớp nó không.
    check_reference: bool = Form(False, description="target_text là transcript, không phải câu mẫu cần đọc")
):
    if not target_text or not target_text.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Văn bản mục tiêu (target_text) không được để trống."
        )

    # Đọc bytes âm thanh
    try:
        audio_bytes = await audio.read()
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Lỗi khi đọc file âm thanh: {e}"
        )
    if len(audio_bytes) < 1000:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File âm thanh quá ngắn hoặc không có nội dung."
        )
    if len(audio_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File âm thanh quá lớn."
        )

    # Lấy các singletons từ app.state
    g2p = request.app.state.g2p
    scorer = request.app.state.scorer
    coach = request.app.state.coach

    # 1. Chuyển văn bản mục tiêu sang danh sách âm vị IPA
    try:
        # G2P và chấm điểm là tính toán CPU đồng bộ: chạy trong threadpool để event loop vẫn trả lời
        # được các yêu cầu khác (health check của backend, yêu cầu chấm điểm song song).
        target_words = await run_in_threadpool(g2p.text_to_phonemes, target_text)
    except Exception as e:
        logger.error("G2P conversion error: %s", e)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Lỗi xử lý từ điển ngữ âm: {e}"
        )
    if not target_words:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không thể phân tích ngữ âm cho văn bản đã cho."
        )

    # 2. Suy luận âm học Wav2Vec2 + Forced Alignment Trellis + Calibrated GOP
    try:
        evaluation = await run_in_threadpool(scorer.evaluate, audio_bytes, target_words)
    except ValueError as ve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve)
        )
    except Exception as e:
        logger.error("Scoring engine error: %s", e, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Lỗi nội bộ khi tính toán ma trận GOP: {e}"
        )

    # 3. Phân tích sư phạm qua Gemini Coach (nếu được yêu cầu)
    pedagogical_feedback = None
    if include_feedback:
        try:
            pedagogical_feedback = await coach.generate_feedback(target_text, evaluation)
        except Exception as e:
            logger.warning("Gemini feedback failed: %s", e)

    return AssessmentResponse(
        target_text=target_text,
        overall_score=evaluation["overall_score"],
        fluency_score=evaluation["fluency_score"],
        completeness_score=evaluation["completeness_score"],
        speech_rate_sps=evaluation["speech_rate_sps"],
        duration_seconds=evaluation["duration_seconds"],
        words=evaluation["words"],
        pedagogical_feedback=pedagogical_feedback,
        quality=build_quality(evaluation["quality"], check_reference),
    )


@router.get(
    "/phonemize",
    response_model=PhonemizeResponse,
    summary="Xem trước phân tích âm vị IPA của một từ hoặc câu"
)
async def preview_phonemes(request: Request, text: str):
    if not text or not text.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tham số 'text' không được để trống."
        )

    g2p = request.app.state.g2p
    words_data = g2p.text_to_phonemes(text)

    return PhonemizeResponse(
        text=text,
        words=[WordPhonemeItem(word=w["word"], phones=w["phones"]) for w in words_data]
    )
