import math
import logging
import os
import subprocess
from pathlib import Path
from typing import List, Dict, Any, Tuple, Optional, Set
import torch
import numpy as np
from transformers import Wav2Vec2Processor, Wav2Vec2ForCTC

from app.config import MODEL_ID, DEVICE, GOP_SIGMOID_THETA, GOP_SIGMOID_K

logger = logging.getLogger("pronunciation_service.gop_engine")

PROJECT_ROOT = Path(__file__).resolve().parents[2]
FFMPEG_BINARY = PROJECT_ROOT / "tools" / "ffmpeg" / "bin" / "ffmpeg.exe"

# Bảng ánh xạ nghiêm ngặt (Strict Allophone Mapping) từ IPA chuẩn sang token của eSpeak Wav2Vec2.
# TUYỆT ĐỐI KHÔNG gộp các cặp âm tối thiểu mà người Việt hay phát âm sai (như θ/t/s, s/ʃ, p/b, d/t).
# Các nhóm đồng vị âm học (Isotope Groups) trong vocab của facebook/wav2vec2-lv-60-espeak-cv-ft:
# Gom cặp nguyên âm ngắn/dài (có và không có 'ː') của cùng một âm để chúng không tự triệt tiêu nhau khi tính GOP.
ESPEAK_ISOTOPE_GROUPS: Dict[str, List[str]] = {
    "i": ["i", "iː"],
    "iː": ["iː", "i"],
    "u": ["u", "uː"],
    "uː": ["uː", "u"],
    "ɑ": ["ɑ", "ɑː", "ɒ", "ɐ"],
    "ɑː": ["ɑː", "ɑ", "ɒ", "ɐ"],
    # Giọng Mỹ gộp /ɔ/ và /ɑ/ (cot–caught merger): "coffee", "talk", "water" thường đọc bằng /ɑː/.
    # Thiếu "ɑː" thì mọi /ɔ/ của người nói giọng Mỹ chuẩn đều bị chấm ~20 điểm.
    "ɔ": ["ɔ", "ɔː", "ɒ", "ɑ", "ɑː"],
    "ɔː": ["ɔː", "ɔ", "ɒ", "ɑ", "ɑː"],
    "ɒ": ["ɒ", "ɑ", "ɑː", "ɔ"],
    "ɜ": ["ɜ", "ɜː", "ɝ", "ɚ"],
    "ɜː": ["ɜː", "ɜ", "ɝ", "ɚ"],
    "ɚ": ["ɚ", "ɝ", "ɜ", "ɜː", "ə"],
    "ə": ["ə", "ɐ", "ʌ", "ᵻ", "ɪ", "ɚ"],
    "ɐ": ["ɐ", "ə", "ʌ", "ɑ"],
    "ʌ": ["ʌ", "ɐ", "ə"],
    "ᵻ": ["ᵻ", "ɪ", "ə", "ɨ"],
    # ship/sheep, full/fool: cặp âm tối thiểu người Việt hay nhầm, nên /ɪ/ không nhận /i/, /ʊ/ không nhận /u/.
    "ɪ": ["ɪ", "ᵻ", "ɨ"],
    "ɛ": ["ɛ", "e"],
    "æ": ["æ", "a", "ɐ"],
    "ʊ": ["ʊ"],
    "aɪ": ["aɪ", "a", "ɑ", "ɪ"],
    "eɪ": ["eɪ", "e", "ɛ", "ɪ"],
    "aʊ": ["aʊ", "a", "ɑ", "ʊ"],
    "oʊ": ["oʊ", "əʊ", "o", "ʊ"],
    "ɔɪ": ["ɔɪ", "ɔ", "o", "ɪ"],
    "tʃ": ["tʃ", "t", "ʃ"],
    "dʒ": ["dʒ", "d", "ʒ"],
    "ɾ": ["ɾ", "t", "d"],
    "t": ["t", "ɾ"],
    "d": ["d", "ɾ"],
    "ɡ": ["ɡ", "g"],
    "ɹ": ["ɹ", "r", "ɚ", "ɝ"],
    "r": ["ɹ", "r", "ɚ", "ɝ"],
    # Nguyên âm có âm r (rhotic, giọng Mỹ): "near", "care", "tour", "car", "more".
    # Trước vị trí /ɹ/, nguyên âm bị kéo căng tự nhiên (near → [niːɹ]) nên chấp nhận biến thể căng.
    # Lưu ý: /ɪ/ ↔ /iː/ ở vị trí thường (ship/sheep) VẪN tách biệt.
    "ɪɹ": ["ɪɹ", "ɪ", "iː", "i", "ɹ", "ɚ"],
    "ɛɹ": ["ɛɹ", "ɛ", "e", "eə", "ɹ", "ɚ"],
    "ʊɹ": ["ʊɹ", "ʊ", "u", "uː", "ɔː", "ɹ", "ɚ"],
    "ɑːɹ": ["ɑːɹ", "ɑː", "ɑ", "ɹ", "ɚ"],
    "ɔːɹ": ["ɔːɹ", "ɔː", "ɔ", "o", "oː", "ɹ", "ɚ"],
}

FUNCTION_WORDS: Set[str] = {
    "TO", "AND", "FOR", "OF", "AS", "AT", "AM", "AN",
    "CAN", "HAVE", "HAS", "HAD", "WAS", "WERE", "THE", "A", "FROM"
}

MONOPHTHONGS: Set[str] = {
    "ɑ", "ɑː", "æ", "ʌ", "ə", "ɐ", "ɔ", "ɔː", "ɛ",
    "ɜ", "ɜː", "ɚ", "ɪ", "ᵻ", "i", "iː", "ʊ", "u", "uː"
}
DIPHTHONGS: Set[str] = {"aʊ", "aɪ", "eɪ", "oʊ", "ɔɪ"}
VOWEL_PHONES: Set[str] = MONOPHTHONGS | DIPHTHONGS

CRITICAL_CODA_CONSONANTS: Set[str] = {
    "t", "d", "k", "p", "s", "z", "ʃ", "tʃ", "dʒ", "θ", "ð", "v", "f", "l"
}


class PronunciationScorer:
    """
    Phoneme-level Goodness of Pronunciation (GOP) Scorer.
    Cân bằng sư phạm và tối ưu hóa nhận diện lỗi phát âm của người học Việt Nam.
    """

    def __init__(self, model_id: str = MODEL_ID, device: Optional[str] = None):
        self.device = device or DEVICE or ("cuda" if torch.cuda.is_available() else "cpu")
        logger.info("Initializing Wav2Vec2 model: %s on device: %s", model_id, self.device)

        self.processor = Wav2Vec2Processor.from_pretrained(model_id)
        self.model = Wav2Vec2ForCTC.from_pretrained(
            model_id,
            use_safetensors=False,
        ).to(self.device)
        self.model.eval()

        self.tokenizer = self.processor.tokenizer
        self.vocab: Dict[str, int] = self.tokenizer.get_vocab()
        self.id_to_token: Dict[int, str] = {v: k for k, v in self.vocab.items()}
        self.pad_token_id: int = self.tokenizer.pad_token_id
        self.unk_token_id: int = self.tokenizer.unk_token_id

        self.phone_to_valid_tids: Dict[str, List[int]] = {}
        all_english_tids: Set[int] = set()

        # Quét toàn bộ các âm vị tiếng Anh chuẩn và các nhóm đồng vị eSpeak
        base_english_phones = (
            set(ESPEAK_ISOTOPE_GROUPS.keys())
            | MONOPHTHONGS
            | DIPHTHONGS
            | CRITICAL_CODA_CONSONANTS
            | {"b", "h", "j", "m", "n", "ŋ", "ɹ", "r", "w", "ʒ"}
        )
        for ph in base_english_phones:
            tids = self._resolve_phone_token_ids(ph)
            self.phone_to_valid_tids[ph] = tids
            all_english_tids.update(tids)

        self.english_token_ids = sorted(all_english_tids)

        logger.info(
            "Model loaded. Vocab size: %d, Active English Tokens: %d, Pad ID: %d",
            len(self.vocab),
            len(self.english_token_ids),
            self.pad_token_id,
        )

    def _resolve_phone_token_ids(self, phone: str) -> List[int]:
        """
        Tra cứu token IDs cho âm vị eSpeak (bao gồm cả biến thể có/không có dấu trường âm 'ː').
        """
        candidates = ESPEAK_ISOTOPE_GROUPS.get(phone, [phone])
        # Tự động thêm phiên bản bỏ dấu 'ː' hoặc thêm dấu 'ː' để không bị tự cạnh tranh
        stripped = phone.replace("ː", "")
        if stripped and stripped not in candidates:
            candidates = list(candidates) + [stripped]
        with_colon = f"{stripped}ː"
        if with_colon not in candidates:
            candidates = list(candidates) + [with_colon]

        matched_tids: Set[int] = set()
        for cand in candidates:
            if cand in self.vocab:
                tid = self.vocab[cand]
                if tid not in (self.pad_token_id, self.unk_token_id):
                    matched_tids.add(tid)
            else:
                for ch in cand:
                    if ch != "ː" and ch in self.vocab:
                        tid = self.vocab[ch]
                        if tid not in (self.pad_token_id, self.unk_token_id):
                            matched_tids.add(tid)

        return sorted(matched_tids) if matched_tids else [self.unk_token_id]

    def preprocess_audio(self, audio_bytes: bytes) -> Tuple[torch.Tensor, float]:
        if not audio_bytes:
            raise ValueError("File âm thanh rỗng.")

        ffmpeg_cmd = str(FFMPEG_BINARY) if FFMPEG_BINARY.is_file() else "ffmpeg"
        command = [
            ffmpeg_cmd,
            "-hide_banner",
            "-loglevel", "error",
            "-nostdin",
            "-i", "pipe:0",
            "-map", "0:a:0",
            "-vn", "-sn", "-dn",
            "-ac", "1",
            "-ar", "16000",
            "-acodec", "pcm_f32le",
            "-f", "f32le",
            "pipe:1",
        ]

        try:
            result = subprocess.run(
                command,
                input=audio_bytes,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=120,
                check=False,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            )
        except subprocess.TimeoutExpired:
            raise ValueError("Giải mã âm thanh vượt quá thời gian cho phép.")
        except OSError as e:
            logger.exception("Cannot start FFmpeg")
            raise RuntimeError(f"Không thể khởi chạy FFmpeg: {e}") from e

        if result.returncode != 0:
            error_message = result.stderr.decode("utf-8", errors="replace").strip()
            logger.error("FFmpeg decoding failed: %s", error_message)
            raise ValueError(f"Không thể giải mã file âm thanh. FFmpeg: {error_message[:1000]}")

        if not result.stdout:
            raise ValueError("FFmpeg không tạo ra dữ liệu âm thanh.")

        samples = np.frombuffer(result.stdout, dtype="<f4").copy()
        if samples.size == 0:
            raise ValueError("File âm thanh không chứa mẫu âm thanh hợp lệ.")
        if not np.isfinite(samples).all():
            raise ValueError("Âm thanh chứa giá trị NaN hoặc Infinity.")

        waveform = torch.from_numpy(samples)
        duration_sec = waveform.numel() / 16000.0
        return waveform, duration_sec

    def _align_ctc_phonemes(
        self,
        log_probs_np: np.ndarray,
        phone_tid_lists: List[List[int]],
        phone_labels: List[str],
    ) -> Dict[int, List[int]]:
        T = log_probs_np.shape[0]
        N = len(phone_tid_lists)
        if T < N:
            raise ValueError(
                f"Âm thanh quá ngắn ({T} frames ~ {T * 0.02:.2f}s) "
                f"để căn chỉnh {N} âm vị. Hãy đọc đầy đủ câu."
            )

        S = 2 * N + 1
        state_emissions = np.zeros((T, S), dtype=np.float64)

        blank_emission = log_probs_np[:, self.pad_token_id] - 1.5
        for s in range(0, S, 2):
            state_emissions[:, s] = blank_emission

        for j, tids in enumerate(phone_tid_lists):
            state_emissions[:, 2 * j + 1] = np.max(log_probs_np[:, tids], axis=-1)

        neg_inf = -1e15
        trellis = np.full((T, S), neg_inf, dtype=np.float64)
        backpointers = np.zeros((T, S), dtype=np.int32)

        trellis[0, 0] = state_emissions[0, 0]
        if S > 1:
            trellis[0, 1] = state_emissions[0, 1]

        for t in range(1, T):
            for s in range(S):
                best_prev_score = trellis[t - 1, s]
                best_prev_s = s

                if s >= 1 and trellis[t - 1, s - 1] > best_prev_score:
                    best_prev_score = trellis[t - 1, s - 1]
                    best_prev_s = s - 1

                if s >= 2 and (s % 2 == 1):
                    j_curr = (s - 1) // 2
                    j_prev = (s - 3) // 2
                    can_skip_blank = (phone_labels[j_curr] != phone_labels[j_prev])
                    if can_skip_blank and trellis[t - 1, s - 2] > best_prev_score:
                        best_prev_score = trellis[t - 1, s - 2]
                        best_prev_s = s - 2

                trellis[t, s] = best_prev_score + state_emissions[t, s]
                backpointers[t, s] = best_prev_s

        end_s = S - 1 if trellis[T - 1, S - 1] >= trellis[T - 1, S - 2] else S - 2

        phone_frames: Dict[int, List[int]] = {j: [] for j in range(N)}
        curr_s = end_s
        for t in range(T - 1, -1, -1):
            if curr_s % 2 == 1:
                phone_idx = (curr_s - 1) // 2
                phone_frames[phone_idx].append(t)
            curr_s = int(backpointers[t, curr_s])

        for j in range(N):
            phone_frames[j].reverse()

        return phone_frames

    @staticmethod
    def _calibrate_gop(raw_gop: float, phone: str) -> float:
        """
        Chuẩn hóa Sigmoid phân tầng theo nhóm đặc trưng âm học của âm vị:
        - Phụ âm (Consonants): có đỉnh xác suất CTC cao hơn nên đặt ngưỡng theta cao hơn để tránh bão hòa 100 điểm.
        - Nguyên âm đôi (Diphthongs): chuyển tiếp qua 2 khẩu hình nên đặt theta thấp hơn một chút.
        - Nguyên âm đơn (Monophthongs): dùng ngưỡng cơ sở chuẩn.
        """
        if phone in DIPHTHONGS:
            theta = GOP_SIGMOID_THETA - 0.35
            k = GOP_SIGMOID_K * 0.95
        elif phone in MONOPHTHONGS:
            theta = GOP_SIGMOID_THETA
            k = GOP_SIGMOID_K
        else:
            # Phụ âm: yêu cầu ngưỡng GOP cao hơn (+0.45) để phân loại chặt chẽ hơn
            theta = GOP_SIGMOID_THETA + 0.45
            k = GOP_SIGMOID_K * 0.90

        score = 100.0 / (1.0 + math.exp(-k * (raw_gop - theta)))
        return round(float(np.clip(score, 0.0, 100.0)), 1)

    def evaluate(self, audio_bytes: bytes, target_words: List[Dict[str, Any]]) -> Dict[str, Any]:
        speech, duration_sec = self.preprocess_audio(audio_bytes)
        inputs = self.processor(speech, return_tensors="pt", sampling_rate=16000).input_values.to(self.device)

        with torch.no_grad():
            logits = self.model(inputs).logits.squeeze(0)

        log_probs_np = torch.log_softmax(logits, dim=-1).detach().cpu().numpy()

        weak_vowel_tids: Set[int] = set()
        for wv in ("ə", "ɐ", "ɪ", "ʊ", "ʌ"):
            if wv in self.vocab:
                weak_vowel_tids.add(self.vocab[wv])

        flat_phone_meta: List[Dict[str, Any]] = []
        phone_tid_lists: List[List[int]] = []
        phone_labels: List[str] = []

        for w_idx, w_data in enumerate(target_words):
            word_str = w_data["word"]
            is_func_word = word_str in FUNCTION_WORDS
            num_p = len(w_data["phones"])
            for p_idx, ph in enumerate(w_data["phones"]):
                base_tids = self.phone_to_valid_tids.get(ph) or self._resolve_phone_token_ids(ph)
                if is_func_word and ph in VOWEL_PHONES:
                    tids = sorted(set(base_tids) | weak_vowel_tids)
                else:
                    tids = base_tids

                flat_phone_meta.append({
                    "word_idx": w_idx,
                    "phone_idx": p_idx,
                    "is_word_final": (p_idx == num_p - 1),
                    "word": word_str,
                    "phone": ph,
                    "tids": tids,
                })
                phone_tid_lists.append(tids)
                phone_labels.append(ph)

        if not flat_phone_meta:
            raise ValueError("Không tìm thấy âm vị hợp lệ trong văn bản mục tiêu.")

        phone_frames = self._align_ctc_phonemes(log_probs_np, phone_tid_lists, phone_labels)

        evaluated_words = [
            {
                "word": w["word"],
                "score": 0.0,
                "status": "correct",
                "phones": [],
            }
            for w in target_words
        ]

        total_phone_scores = []
        eng_tids_np = np.array(self.english_token_ids, dtype=np.int64)
        total_phones_len = len(flat_phone_meta)

        for global_p_idx, meta in enumerate(flat_phone_meta):
            w_idx = meta["word_idx"]
            ph = meta["phone"]
            target_tids = meta["tids"]
            frames = phone_frames.get(global_p_idx, [])

            # Kiểm tra đồng hóa âm tắc cuối từ khi đọc nối liền sang phụ âm từ kế tiếp (ví dụ: "let me")
            is_linked_unreleased_stop = False
            if meta["is_word_final"] and ph in ("t", "d", "p", "k") and (global_p_idx + 1 < total_phones_len):
                next_meta = flat_phone_meta[global_p_idx + 1]
                next_frames = phone_frames.get(global_p_idx + 1, [])
                if next_meta["phone"] not in VOWEL_PHONES and frames and next_frames:
                    gap_sec = (min(next_frames) - max(frames)) * 0.02
                    if gap_sec <= 0.06:
                        is_linked_unreleased_stop = True

            target_tids_set = set(target_tids)
            if is_linked_unreleased_stop and "ʔ" in self.vocab:
                target_tids_set.add(self.vocab["ʔ"])
                target_tids = sorted(target_tids_set)

            competitor_tids = np.array(
                [tid for tid in eng_tids_np if tid not in target_tids_set],
                dtype=np.int64,
            )

            frame_gops: List[float] = []
            best_competitor_tokens: List[str] = []

            for f in frames:
                p_target = float(np.max(log_probs_np[f, target_tids]))
                comp_probs = log_probs_np[f, competitor_tids]
                max_comp_idx = int(np.argmax(comp_probs))
                p_competitor = float(comp_probs[max_comp_idx])
                best_comp_tid = int(competitor_tids[max_comp_idx])
                best_competitor_tokens.append(self.id_to_token.get(best_comp_tid, ""))

                gop_val = p_target - p_competitor
                if is_linked_unreleased_stop:
                    gop_val = max(gop_val, -0.8)
                frame_gops.append(gop_val)

            if not frames or not frame_gops:
                raw_gop = -10.0
                acc_score = 0.0
                status = "missing"
                time_range = (0.0, 0.0)
                detected_competitor = "silence"
            else:
                raw_gop = float(np.mean(frame_gops))
                acc_score = self._calibrate_gop(raw_gop, ph)
                status = "correct" if acc_score >= 75 else ("fair" if acc_score >= 50 else "poor")
                time_range = (
                    round(min(frames) * 0.02, 2),
                    round((max(frames) + 1) * 0.02, 2),
                )
                detected_competitor = (
                    max(set(best_competitor_tokens), key=best_competitor_tokens.count)
                    if best_competitor_tokens
                    else ""
                )

            phone_item = {
                "phone": ph,
                "raw_gop": round(raw_gop, 3),
                "accuracy_score": acc_score,
                "status": status,
                "time_range": time_range,
                "_detected_substitute": detected_competitor if acc_score < 60 else None,
            }
            evaluated_words[w_idx]["phones"].append(phone_item)
            total_phone_scores.append(acc_score)

        # Tính điểm từng từ (trọng số 1.3x cho phụ âm cuối từ) & thu thập biên thời gian của từng từ
        word_spans: List[Tuple[float, float]] = []
        for w in evaluated_words:
            phones = w["phones"]
            if phones:
                weights = []
                scores = []
                valid_starts = []
                valid_ends = []
                for idx, p in enumerate(phones):
                    is_final_coda = (idx == len(phones) - 1) and (p["phone"] in CRITICAL_CODA_CONSONANTS)
                    weights.append(1.3 if is_final_coda else 1.0)
                    scores.append(p["accuracy_score"])
                    t_start, t_end = p["time_range"]
                    if t_end > t_start:
                        valid_starts.append(t_start)
                        valid_ends.append(t_end)

                w["score"] = round(float(np.average(scores, weights=weights)), 1)
                w["status"] = "correct" if w["score"] >= 75 else ("fair" if w["score"] >= 50 else "poor")
                if valid_starts and valid_ends:
                    word_spans.append((min(valid_starts), max(valid_ends)))

        overall_score = round(float(np.mean(total_phone_scores)), 1) if total_phone_scores else 0.0

        # --- Tính toán Completeness & Fluency dựa trên nhịp độ và độ ngập ngừng (Pause Analysis) ---
        words_count = len(target_words)
        total_phones_count = len(flat_phone_meta)
        syllables_est = max(
            sum(1 for m in flat_phone_meta if m["phone"] in VOWEL_PHONES),
            total_phones_count / 2.5,
        )

        # Thời lượng nói thực tế (loại bỏ khoảng lặng đầu/cuối file ghi âm)
        if word_spans:
            active_duration = max(word_spans[-1][1] - word_spans[0][0], 0.5)
        else:
            active_duration = max(duration_sec, 0.5)

        speech_rate = round(syllables_est / active_duration, 2)

        # Phân tích khoảng nghỉ giữa các từ liên tiếp:
        # - Khoảng nghỉ tự nhiên (ngắt câu/lấy hơi): 0.15s - 0.55s -> không phạt
        # - Ngập ngừng nhẹ (hesitation): 0.55s - 1.0s -> phạt nhẹ
        # - Ngập ngừng lâu / đứt quãng (long pause/stutter): > 1.0s -> phạt nặng
        pause_penalty = 0.0
        total_long_pause_time = 0.0
        for i in range(1, len(word_spans)):
            gap = word_spans[i][0] - word_spans[i - 1][1]
            if gap > 1.0:
                pause_penalty += 6.0 + (gap - 1.0) * 5.0
                total_long_pause_time += gap
            elif gap > 0.55:
                pause_penalty += (gap - 0.55) * 6.0

        # Tốc độ phát âm chuẩn (speaking rate score): đạt tối ưu trong khoảng 3.2 - 5.5 âm tiết/giây
        if speech_rate < 3.2:
             pace_score = (speech_rate / 3.2) * 100.0
        elif speech_rate <= 5.8:
            pace_score = 100.0
        else:
            # Đọc quá nhanh / nuốt chữ (> 5.8 sps)
            pace_score = max(75.0, 100.0 - (speech_rate - 5.8) * 8.0)

        # Tỷ lệ thời gian chết (silence ratio) trong câu nói
        silence_ratio = total_long_pause_time / active_duration
        silence_penalty = silence_ratio * 35.0

        raw_fluency = pace_score - pause_penalty - silence_penalty
        fluency = round(float(np.clip(raw_fluency, 15.0, 100.0)), 1)

        valid_words = [w for w in evaluated_words if w["score"] >= 45.0]
        completeness = round(len(valid_words) / max(words_count, 1) * 100, 1)

        return {
            "overall_score": overall_score,
            "fluency_score": fluency,
            "completeness_score": completeness,
            "speech_rate_sps": speech_rate,
            "duration_seconds": round(duration_sec, 2),
            "words": evaluated_words,
        }