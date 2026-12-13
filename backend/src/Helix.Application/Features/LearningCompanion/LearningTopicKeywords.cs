namespace Helix.Application.Features.LearningCompanion;

/// <summary>
/// The topic of a label the reviewed table (<see cref="LearningTopicLabels"/>) does not know yet, read from its words: a label added to the
/// question bank later, or a rule tag Gemini wrote on a speaking mistake before the extraction prompt picked topic codes, still lands in a
/// topic instead of "other". The group of a "Group: detail" label decides first, then the whole label; within each, the first rule with
/// a matching word or phrase wins, so the order of the rules matters. Applied to the reviewed labels, the rules agree with the table on at
/// least 95% of them (<c>LearningTopicsTests</c>): a fair guess for a new label, never a review of one.
/// </summary>
internal static class LearningTopicKeywords
{
    private const string Grammar = CompanionSkills.Grammar;
    private const string Vocabulary = CompanionSkills.Vocabulary;
    private const string Reading = CompanionSkills.Reading;

    private static readonly Dictionary<string, (string Topic, string[] Words)[]> Rules = new()
    {
        [Grammar] =
        [
            ("vocab.phrasal-verbs", ["phrasal verb", "phrasal verbs"]),
            ("vocab.word-forms", ["word form", "word forms", "word formation", "suffix", "suffixes", "prefix", "prefixes"]),
            ("vocab.dependent-prepositions", ["dependent preposition", "dependent prepositions"]),
            ("vocab.collocations", ["collocation", "collocations"]),
            ("vocab.idioms", ["idiom", "idioms"]),
            ("vocab.word-choice", ["word choice", "verb choice"]),
            ("vocab.theme.everyday", ["telling the time"]),
            ("grammar.inversion-emphasis",
                ["lest", "inversion", "inverted", "cleft", "subjunctive", "fronting", "no sooner", "emphasis", "emphatic"]),
            ("grammar.conditionals-wishes",
                ["conditional", "conditionals", "wish", "wishes", "if only", "unless", "provided that", "as if", "as though", "it s time",
                    "high time"]),
            ("grammar.passive-reported", ["passive", "reported", "reporting", "indirect speech", "causative"]),
            ("grammar.modals",
                ["modal", "modals", "can", "could", "must", "mustn t", "should", "might", "may", "ought", "have to", "has to", "had better",
                    "need to", "needn t", "deduction", "ability", "obligation", "permission", "would rather", "polite", "request", "requests"]),
            ("grammar.future", ["future", "will", "going to", "shall"]),
            ("grammar.perfect", ["present perfect", "since", "already", "yet", "ever"]),
            ("grammar.past",
                ["past", "used to", "was", "were", "irregular verb", "irregular verbs", "regular verb", "regular verbs", "ed"]),
            ("grammar.present", ["present", "third person", "agreement", "s es"]),
            ("grammar.questions", ["question", "questions", "tag", "tags", "short answer", "short answers", "how many", "how much", "wh"]),
            ("grammar.clauses-linking",
                ["relative", "clause", "clauses", "linking", "linker", "linkers", "conjunction", "conjunctions", "connector", "connectors",
                    "although", "though", "despite", "in spite", "whereas", "however", "because", "concession", "contrast", "purpose",
                    "so that", "until", "such", "so", "whatever", "whoever", "whomever", "whom", "whose", "which", "who"]),
            ("grammar.verb-patterns",
                ["gerund", "gerunds", "infinitive", "infinitives", "ing", "verb pattern", "verb patterns", "imperative", "imperatives",
                    "let s", "it takes", "want", "complementation", "verb phrase"]),
            ("grammar.sentence-structure", ["word order", "sentence structure", "omission", "omitted", "missing", "fragment", "run on"]),
            ("grammar.pronouns-possessives", ["pronoun", "pronouns", "possessive", "possessives", "reflexive"]),
            ("grammar.adjectives-comparison",
                ["adjective", "adjectives", "adverb", "adverbs", "comparative", "comparatives", "comparison", "superlative", "superlatives",
                    "as as", "too", "enough", "frequency"]),
            ("grammar.nouns-articles",
                ["article", "articles", "noun", "nouns", "plural", "plurals", "singular", "countable", "uncountable", "quantifier",
                    "quantifiers", "determiner", "determiners", "demonstrative", "demonstratives", "some", "any", "much", "many", "few",
                    "little", "this", "that", "these", "those", "neither", "either", "both", "each", "every"]),
            ("grammar.prepositions", ["preposition", "prepositions", "in on at"]),
            ("grammar.be-have-there", ["be", "am", "is", "are", "have", "has"]),
            ("grammar.sentence-structure", ["sentence", "subject"]),
        ],
        [Vocabulary] =
        [
            ("vocab.phrasal-verbs", ["phrasal"]),
            ("vocab.idioms", ["idiom", "idioms", "idiomatic", "proverb", "proverbs", "saying", "sayings"]),
            ("vocab.collocations",
                ["collocation", "collocations", "make do", "do make", "fixed phrase", "fixed phrases", "compound noun", "compound nouns"]),
            ("vocab.dependent-prepositions", ["dependent preposition", "dependent prepositions", "preposition", "prepositions"]),
            ("vocab.word-forms",
                ["word form", "word forms", "word formation", "suffix", "suffixes", "prefix", "prefixes", "part of speech",
                    "parts of speech", "ed and ing"]),
            ("vocab.theme.everyday",
                ["colour", "colours", "color", "colors", "number", "numbers", "time", "times", "day", "days", "week", "month", "months",
                    "date", "dates", "hobby", "hobbies", "sport", "sports", "leisure", "routine", "routines", "everyday", "shape", "shapes",
                    "polite words", "greeting", "greetings"]),
            ("vocab.theme.people",
                ["family", "job", "jobs", "occupation", "occupations", "profession", "professions", "body", "feeling", "feelings", "emotion",
                    "emotions", "personality", "appearance", "people", "relationship", "relationships", "character"]),
            ("vocab.theme.home-school",
                ["home", "house", "furniture", "room", "rooms", "school", "classroom", "education", "household", "objects"]),
            ("vocab.theme.food-shopping",
                ["food", "drink", "drinks", "meal", "meals", "cooking", "kitchen", "restaurant", "shopping", "shop", "shops", "money",
                    "price", "prices", "clothes", "clothing", "fashion", "tableware", "cutlery"]),
            ("vocab.theme.places-travel",
                ["place", "places", "city", "town", "travel", "transport", "holiday", "holidays", "tourism", "directions", "country",
                    "countries", "trip", "hotel"]),
            ("vocab.theme.nature",
                ["weather", "animal", "animals", "pet", "pets", "nature", "environment", "environmental", "climate", "plant", "plants",
                    "season", "seasons"]),
            ("vocab.theme.work-health-tech",
                ["work", "workplace", "business", "career", "health", "illness", "medicine", "hospital", "technology", "computer",
                    "computers", "internet", "science", "media"]),
            ("vocab.word-choice",
                ["synonym", "synonyms", "antonym", "antonyms", "opposite", "opposites", "confusing", "confused", "meaning", "word choice",
                    "formal", "informal", "register", "choice", "similar", "same", "different", "word", "words", "vocabulary", "verb",
                    "verbs", "adjective", "adjectives", "noun", "nouns", "adverb", "adverbs"]),
        ],
        [Reading] =
        [
            ("reading.main-idea", ["main idea", "purpose", "gist", "title", "summary", "conclusion"]),
            ("reading.inference", ["inference", "infer", "imply", "implied", "attitude", "opinion", "tone"]),
            ("reading.sequence-cause", ["sequence", "order", "cause", "effect", "result", "reason"]),
            ("reading.vocab-in-context", ["vocabulary", "word", "words", "context", "refer", "reference"]),
            ("reading.detail", ["detail", "details", "specific", "information", "fact", "facts", "scanning", "true false"]),
        ],
    };

    // The words of each rule as they are matched: whole words, so "can" is not found in "scan".
    private static readonly Dictionary<string, (string Topic, string[] Words)[]> Matched = Rules.ToDictionary(
        skill => skill.Key,
        skill => skill.Value.Select(rule => (rule.Topic, rule.Words.Select(Words).ToArray())).ToArray(),
        StringComparer.Ordinal);

    /// <summary>The topic the label's words point to, or null when none does (or the skill has no rules: listening, speaking).</summary>
    internal static string? Guess(string? skill, string? label)
    {
        if (skill is null || string.IsNullOrWhiteSpace(label) || !Matched.TryGetValue(skill, out var rules)) return null;

        var colon = label.IndexOf(':');
        string[] parts = colon > 0 ? [label[..colon], label] : [label];
        foreach (var part in parts)
        {
            var text = Words(part);
            foreach (var (topic, words) in rules)
                if (words.Any(word => text.Contains(word, StringComparison.Ordinal)))
                    return topic;
        }
        return null;
    }

    /// <summary>Lower-case letters and digits, one space for any run of other characters, and a space at each end.</summary>
    private static string Words(string text)
    {
        var builder = new System.Text.StringBuilder(text.Length + 2).Append(' ');
        foreach (var ch in text.ToLowerInvariant())
        {
            if (char.IsLetterOrDigit(ch)) builder.Append(ch);
            else if (builder[^1] != ' ') builder.Append(' ');
        }
        if (builder[^1] != ' ') builder.Append(' ');
        return builder.ToString();
    }
}
