using Helix.Application.Features.AiPractice.Common;
using Helix.Application.Features.QuestionCatalog;

namespace Helix.Application.Features.LearningCompanion;

/// <summary>A shared learning topic: the name a weak point has, whichever activity found it.</summary>
/// <param name="Code">Stable code (<c>grammar.past</c>, <c>sound./θ/</c>). It is stored with the data, so it is never renamed.</param>
/// <param name="Skill">The skill the topic belongs to (<see cref="CompanionSkills"/>).</param>
public sealed record LearningTopic(string Code, string Skill, string NameVi, string NameEn);

/// <summary>
/// The topics every activity names its weak points with (learning-profile plan, sections 3.2 and 6.1), so a question-bank label, a
/// self-study label and a mistake Gemini found while the student spoke count toward the same topic. The list is kept in code, like
/// <see cref="EvidenceSources"/>; labels map to it through the reviewed table in <see cref="LearningTopicLabels"/>.
/// </summary>
public static class LearningTopics
{
    public const string GrammarOther = "grammar.other";
    public const string VocabularyOther = "vocab.other";
    public const string ReadingOther = "reading.other";

    /// <summary>A pronunciation mistake whose sound cannot be read from its tag.</summary>
    public const string SoundOther = "sound.other";

    private const string SoundPrefix = "sound./";
    private const string PronunciationTagPrefix = "pronunciation:/";
    private const int MaxPhoneLength = 4;

    private static readonly string[] TopicSkills =
        [CompanionSkills.Grammar, CompanionSkills.Vocabulary, CompanionSkills.Reading, CompanionSkills.Pronunciation];

    /// <summary>
    /// The fixed topics, in the order they are shown. Each sound is a topic of its own (see <see cref="Find"/>), so sounds are not
    /// listed.
    /// </summary>
    public static readonly IReadOnlyList<LearningTopic> All =
    [
        Grammar("grammar.be-have-there", "Động từ to be, have & there is / are", "To be, have, there is / are"),
        Grammar("grammar.present", "Thì hiện tại & chia động từ (s/es)", "Present tenses and subject-verb agreement"),
        Grammar("grammar.past", "Các thì quá khứ (quá khứ đơn, tiếp diễn...)",
            "Past tenses (simple, continuous, used to, past perfect)"),
        Grammar("grammar.perfect", "Thì hiện tại hoàn thành", "Present perfect"),
        Grammar("grammar.future", "Thì tương lai (will, be going to)", "Talking about the future"),
        Grammar("grammar.questions", "Đặt câu hỏi & trả lời (Do/Does, Wh-)", "Questions and short answers"),
        Grammar("grammar.nouns-articles", "Danh từ, mạo từ (a/an/the) & lượng từ", "Nouns, articles, quantifiers, this / that"),
        Grammar("grammar.pronouns-possessives", "Đại từ & sở hữu (my, his, hers...)", "Pronouns and possessives"),
        Grammar("grammar.prepositions", "Giới từ (in, on, at...)", "Prepositions"),
        Grammar("grammar.adjectives-comparison", "Tính từ, trạng từ & câu so sánh", "Adjectives, adverbs and comparison"),
        Grammar("grammar.modals", "Động từ khuyết thiếu (can, should, must...)", "Modal verbs and polite requests"),
        Grammar("grammar.verb-patterns", "Động từ to V / V-ing & câu mệnh lệnh",
            "Verb patterns (to + verb, verb + -ing) and imperatives"),
        Grammar("grammar.sentence-structure", "Trật tự từ & cấu trúc câu",
            "Sentence structure (missing subject or verb, word order)"),
        Grammar("grammar.conditionals-wishes", "Câu điều kiện (If) & câu ước (wish)", "Conditionals and wishes"),
        Grammar("grammar.passive-reported", "Câu bị động & câu tường thuật", "The passive and reported speech"),
        Grammar("grammar.clauses-linking", "Nối câu (and, because, who, which...)", "Relative clauses, linking words and complex sentences"),
        Grammar("grammar.inversion-emphasis", "Đảo ngữ & câu nhấn mạnh (B2+)",
            "Inversion, emphasis and the subjunctive (B2 and above)"),
        Grammar("grammar.other", "Ngữ pháp khác", "Other grammar"),

        Vocab("vocab.word-choice", "Chọn từ đúng nghĩa & từ dễ nhầm",
            "Choosing the right word: meaning, confusing words, synonyms and opposites"),
        Vocab("vocab.collocations", "Cụm từ đi cùng nhau (do / make...)", "Collocations (do / make...)"),
        Vocab("vocab.phrasal-verbs", "Cụm động từ (Phrasal verbs)", "Phrasal verbs"),
        Vocab("vocab.dependent-prepositions", "Giới từ đi kèm từ (afraid of, interested in...)",
            "Dependent prepositions (afraid of, interested in...)"),
        Vocab("vocab.word-forms", "Từ loại (danh, động, tính, trạng từ)", "Word forms"),
        Vocab("vocab.idioms", "Thành ngữ tiếng Anh", "Idioms"),
        Vocab("vocab.theme.everyday", "Từ vựng đời sống (màu sắc, số, thời gian, sở thích)",
            "Everyday life: colours, numbers, time, hobbies"),
        Vocab("vocab.theme.people", "Từ vựng con người (gia đình, nghề nghiệp, cảm xúc)", "People: family, jobs, the body, feelings"),
        Vocab("vocab.theme.home-school", "Từ vựng nhà cửa & trường học", "Home and school"),
        Vocab("vocab.theme.food-shopping", "Từ vựng ăn uống, mua sắm & quần áo", "Food, shopping and clothes"),
        Vocab("vocab.theme.places-travel", "Từ vựng nơi chốn & đi lại", "Places and travel"),
        Vocab("vocab.theme.nature", "Từ vựng thời tiết, động vật & thiên nhiên", "Weather, animals and the environment"),
        Vocab("vocab.theme.work-health-tech", "Từ vựng công việc, sức khỏe & công nghệ", "Work, health and technology"),
        Vocab("vocab.other", "Từ vựng khác", "Other vocabulary"),

        Read("reading.detail", "Tìm chi tiết trong bài đọc", "Finding details"),
        Read("reading.main-idea", "Tìm ý chính & mục đích bài đọc", "Main idea and purpose"),
        Read("reading.inference", "Hiểu ý ngầm & thái độ người viết", "Inference and attitude"),
        Read("reading.sequence-cause", "Thứ tự sự việc & nguyên nhân – kết quả", "Sequence, cause and effect"),
        Read("reading.vocab-in-context", "Đoán nghĩa từ trong đoạn văn", "Words in context"),
        Read("reading.other", "Đọc hiểu khác", "Other reading"),
    ];

    private static readonly LearningTopic OtherSound = new(SoundOther, CompanionSkills.Pronunciation, "Phát âm khác", "Other pronunciation");
    private static readonly Dictionary<string, LearningTopic> ByCode = All.ToDictionary(t => t.Code, StringComparer.Ordinal);
    private static readonly Dictionary<(string Skill, string Key), string> ByLabel = LabelMap();

    /// <summary>
    /// The topic of a label met in an item of the given skill: a question-bank or self-study label (or its key), a rule tag Gemini wrote on
    /// a speaking mistake, a sound tag (<c>pronunciation:/θ/</c>, <c>sound./θ/</c>), or a topic code itself. A label the table does not
    /// know goes by its words (<see cref="LearningTopicKeywords"/>), and falls into the skill's "other" topic only when none points to a
    /// topic. Null when there is no label, or when the skill has no topics (listening, speaking, writing).
    /// </summary>
    public static string? Of(string? skill, string? rawLabel)
    {
        var label = rawLabel?.Trim();
        if (string.IsNullOrEmpty(label)) return null;
        if (PhoneOf(label) is { } phone) return SoundPrefix + phone + "/";

        var code = label.ToLowerInvariant();
        if (ByCode.ContainsKey(code) || code == SoundOther) return code;

        var name = skill?.Trim();
        var home = TopicSkills.FirstOrDefault(s => s.Equals(name, StringComparison.OrdinalIgnoreCase));
        return home switch
        {
            null => null,
            CompanionSkills.Pronunciation => SoundOther,
            _ => ByLabel.TryGetValue((home, CatalogDetailLabel.ToKey(label)), out var topic)
                ? topic
                : LearningTopicKeywords.Guess(home, label) ?? OtherOf(home),
        };
    }

    /// <summary>The topic with this code, sounds included. Null for a code that names no topic.</summary>
    public static LearningTopic? Find(string? code)
    {
        if (code is null) return null;
        if (ByCode.TryGetValue(code, out var topic)) return topic;
        if (code == SoundOther) return OtherSound;
        var phone = Inside(code, SoundPrefix);
        return phone is not null && IsPhone(phone)
            ? new LearningTopic(code, CompanionSkills.Pronunciation, $"Âm /{phone}/", $"The /{phone}/ sound")
            : null;
    }

    /// <summary>
    /// The general labels of the skill's topics, one per grammar or vocabulary topic ("Past tenses"): what the self-study question writer
    /// may use when no label of the bank names the point it practises. Empty for any other skill.
    /// </summary>
    public static IReadOnlyList<string> GeneralLabels(string? skill) =>
        LearningTopicLabels.General.Where(g => ByCode[g.Topic].Skill == skill).Select(g => g.Label).ToList();

    /// <summary>The general label of one grammar or vocabulary topic (<see cref="GeneralLabels"/>), or null for any other code.</summary>
    public static string? GeneralLabelOf(string? code) =>
        LearningTopicLabels.General.Where(g => g.Topic == code).Select(g => g.Label).FirstOrDefault();

    /// <summary>
    /// Whether the code names a point the student can practise: false for an "other" topic (a label nobody could place) and for no topic.
    /// </summary>
    public static bool IsSpecific(string? code) => code is not null && !code.EndsWith(".other", StringComparison.Ordinal);

    private static string OtherOf(string skill) => skill switch
    {
        CompanionSkills.Grammar => GrammarOther,
        CompanionSkills.Vocabulary => VocabularyOther,
        _ => ReadingOther,
    };

    /// <summary>The sound a tag names: <c>pronunciation:/θ/</c> (a speaking mistake) or <c>sound./θ/</c> (a Fix it ledger row).</summary>
    private static string? PhoneOf(string tag)
    {
        var phone = tag.StartsWith(PronunciationTagPrefix, StringComparison.Ordinal)
            ? MinimalPairBank.PhoneFromTag(tag)
            : Inside(tag, SoundPrefix);
        return phone is not null && IsPhone(phone) ? phone : null;
    }

    /// <summary>What lies between the prefix and a closing slash, or null when the text does not have that shape.</summary>
    private static string? Inside(string text, string prefix) =>
        text.Length > prefix.Length + 1 && text.StartsWith(prefix, StringComparison.Ordinal) && text.EndsWith('/')
            ? text[prefix.Length..^1]
            : null;

    private static bool IsPhone(string phone) =>
        phone.Length is > 0 and <= MaxPhoneLength && !phone.Any(c => char.IsWhiteSpace(c) || c == '/');

    private static Dictionary<(string Skill, string Key), string> LabelMap()
    {
        var map = new Dictionary<(string Skill, string Key), string>();
        foreach (var (skill, topic, labels) in LearningTopicLabels.Bank.Concat(LearningTopicLabels.SpeakingTags))
            foreach (var label in labels)
                map.TryAdd((skill, CatalogDetailLabel.ToKey(label)), topic);
        foreach (var (topic, label) in LearningTopicLabels.General)
            map.TryAdd((All.Single(t => t.Code == topic).Skill, CatalogDetailLabel.ToKey(label)), topic);
        return map;
    }

    private static LearningTopic Grammar(string code, string vi, string en) => new(code, CompanionSkills.Grammar, vi, en);
    private static LearningTopic Vocab(string code, string vi, string en) => new(code, CompanionSkills.Vocabulary, vi, en);
    private static LearningTopic Read(string code, string vi, string en) => new(code, CompanionSkills.Reading, vi, en);
}
