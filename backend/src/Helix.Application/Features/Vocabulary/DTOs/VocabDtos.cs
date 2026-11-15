namespace Helix.Application.Features.Vocabulary.DTOs;

public sealed record VocabRulesDto(
    int StudyCoinsPerMinute, int MaxStudyMinutesPerLessonPerDay, int CoinsPerCorrect,
    int PassPercent, int PassBonus, int PerfectBonus, int MaxTestCoins);

public sealed record VocabLessonSummaryDto(
    int List, int Lesson, int WordCount, int BestCorrect, int QuestionCount, int Stars,
    bool DoneToday, int TestCoinsToday, int StudyMinutesToday, int WordsRemembered);

public sealed record VocabListSummaryDto(
    int List, IReadOnlyList<string> PreviewWords, IReadOnlyList<VocabLessonSummaryDto> Lessons,
    int Stars, int WordsRemembered, int WordCount);

public sealed record VocabOverviewDto(
    IReadOnlyList<VocabListSummaryDto> Lists, int WordsRemembered, int WordsSeen, int TotalWords,
    int CoinsToday, int PendingCoins, bool HasDolphin, int? CoinBalance, VocabRulesDto Rules);

public sealed record VocabWordDto(
    string Key, int List, int Lesson, string Word, string Type, string Ipa, string Vi, string En,
    IReadOnlyList<VocabExample> Examples, int CorrectCount, int WrongCount, bool Remembered);

public sealed record VocabLessonDto(int List, int Lesson, IReadOnlyList<VocabWordDto> Words, VocabLessonSummaryDto Summary);

public sealed record VocabStudyStateDto(
    Guid SessionId, int ActiveSeconds, int RewardedMinutes, int SessionCoins, int MinutesLeftToday,
    int CreditedCoins, int PendingCoins, int? CoinBalance);

public sealed record VocabQuestionDto(
    int Id, string Kind, string? Prompt, string? Hint, string? Sentence, string? SentenceVi, string? Speak,
    IReadOnlyList<string> Options);

public sealed record VocabTestDto(
    Guid AttemptId, int List, int Lesson, IReadOnlyList<VocabQuestionDto> Questions,
    int CoinsAlreadyToday, int MaxCoins, DateTimeOffset ExpiresAt);

public sealed record VocabAnswerResultDto(
    int QuestionId, bool Correct, int? CorrectOption, string? CorrectText, VocabWordDto Word,
    int AnsweredCount, int CorrectCount);

public sealed record VocabReviewItemDto(int QuestionId, string Kind, bool Correct, VocabWordDto Word);

public sealed record VocabTestResultDto(
    Guid AttemptId, int List, int Lesson, int Correct, int Total, bool Perfect, bool Passed, int Stars,
    int EarnedCoins, int RawCoins, int CoinsAlreadyToday, bool TooFast, bool Expired, bool DoneForToday,
    int CreditedCoins, int PendingCoins, int? CoinBalance, IReadOnlyList<VocabReviewItemDto> Review);

public sealed record VocabNotebookDto(IReadOnlyList<VocabWordDto> Words, int Remembered, int Learning);
