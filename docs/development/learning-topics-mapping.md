# Bảng ánh xạ nhãn → chủ điểm (lát 2.1)

Ngày 2026-12-12. Số liệu lấy từ DB chung trong một phiên `READ ONLY` rồi rollback: chỉ tên nhãn, key và số đếm, không đọc nội dung
câu hỏi hay câu học sinh nói. Danh sách chủ điểm là danh sách đã chốt ở mục 6.1 của `learning-profile-mechanism-plan.md`,
thêm `vocab.other` và `reading.other` cho nhãn mới.

- **Ngân hàng câu hỏi:** 461 nhãn trên 1.509 câu (Ngữ pháp 209 / 612, Từ vựng 223 / 654, Đọc hiểu 29 / 243). Khớp số đếm ngày 2026-12-11.
- **Lỗi khi nói (tag Gemini cũ):** 63 tag ngữ pháp và từ vựng trên 77 lỗi, cộng 10 lỗi phát âm ở 6 âm.
- 167 key nhãn mà các câu tự học đang mang đều còn trong bảng nhãn, không có key mồ côi. Sổ chưa có dòng nào mang `DetailTag`.

## Quy tắc xếp

1. Mỗi nhãn, theo kỹ năng của câu, vào đúng một chủ điểm. Code so theo key chuẩn hóa (`CatalogDetailLabel.ToKey`), nên khác hoa thường,
   dấu hay khoảng trắng vẫn khớp.
2. Nhãn dạng "Nhóm: chi tiết" xếp theo phần trước dấu hai chấm. Ví dụ "Past simple: questions" vào thì quá khứ, không vào câu hỏi;
   "Detail: reason" vào tìm chi tiết.
3. Nhãn ngữ pháp mà điểm học là từ vựng thì vào chủ điểm từ vựng ("Word forms: ...", "Phrasal verbs",
   "Dependent prepositions: specialise in", "Verbs: raise / rise", "Telling the time"). Dòng sổ vẫn ghi kỹ năng thật của câu.
4. Âm không cần bảng: `pronunciation:/θ/` hay `sound./θ/` thành `sound./θ/`.
5. Nhãn chưa có trong bảng vào `grammar.other`, `vocab.other` hoặc `reading.other` (âm đọc không ra thành `sound.other`).
   Câu không có nhãn thì không có chủ điểm. Một mã chủ điểm gửi thẳng (prompt mới ở lát 2.2) được giữ nguyên.

## Cần bạn chọn

Những nhãn dưới đây xếp được hai cách. Cột "Mình xếp" là bản trong code; muốn đổi thì chỉ cần sửa một dòng trong bảng.

| Nhãn (số câu) | Mình xếp | Cách khác |
|---|---|---|
| Conditional inversion (15), Inverted conditionals: should (3) | `grammar.inversion-emphasis` | `grammar.conditionals-wishes` |
| Past perfect and past simple (14), Past perfect (2), Past perfect continuous (1) | `grammar.past` (tên chủ điểm có "quá khứ hoàn thành") | `grammar.perfect` |
| Future perfect (2), Future perfect continuous (3) | `grammar.future` | `grammar.perfect` |
| Future in the past passive (3), Present perfect passive (1), Past continuous passive (2) | `grammar.passive-reported` | chủ điểm thì tương ứng |
| Verb be: questions (2), Be: Where questions (3), Present simple: questions (7), Past simple: questions (1) | theo nhóm (to be, thì) | `grammar.questions` |
| As if + past simple (1), It's (high) time + past simple (2) | `grammar.conditionals-wishes` | `grammar.inversion-emphasis` (giả định) |
| Would rather / would sooner (1) | `grammar.modals` | `grammar.conditionals-wishes` |
| Too ... to, Enough ... to, Too / enough, enough after adjective, Result clauses: too / enough (7 câu) | `grammar.adjectives-comparison` | `grammar.clauses-linking` |
| Adjectives: bored / boring (Ngữ pháp, 1), Adjectives: -ed and -ing (Từ vựng, 4) | `vocab.word-forms` | `grammar.adjectives-comparison` |
| Vocabulary (34 câu placement, nhãn chung) | `vocab.word-choice` | `vocab.other` |
| Word meaning: character (17) | `vocab.word-choice` | `vocab.theme.people` |
| Detail: attitude (1), Detail: opinion (2), Detail: result (1), Detail: purpose of comparison (1) | `reading.detail` | `reading.inference`, `reading.sequence-cause`, `reading.main-idea` |
| Lỗi nói `asking-price` (1) | `grammar.questions` | `grammar.other` (bản nháp) |
| Lỗi nói `verb-tense-usage` (1), không biết thì nào | `grammar.other` | một chủ điểm thì |
| Lỗi nói `verb-choice` (Gemini ghi là Ngữ pháp, 1) | `vocab.word-choice` | `grammar.other` |

## Tổng theo chủ điểm

Cột "Bản nháp" là số của bộ từ khóa ở mục 6.1. Lệch chủ yếu do quy tắc 2 và các dòng ở mục trên.

| Mã | Tên tiếng Việt | Tên tiếng Anh | Nhãn / câu | Lỗi nói | Bản nháp |
|---|---|---|---|---|---|
| `grammar.be-have-there` | Động từ to be, have, there is / are | To be, have, there is / are | 11 / 38 | 1 | 8 / 32, 1 |
| `grammar.present` | Thì hiện tại, chia động từ theo chủ ngữ | Present tenses and subject-verb agreement | 9 / 35 | 9 | 9 / 31, 9 |
| `grammar.past` | Thì quá khứ (đơn, tiếp diễn, used to, quá khứ hoàn thành) | Past tenses (simple, continuous, used to, past perfect) | 12 / 43 | 1 | 11 / 29, 1 |
| `grammar.perfect` | Thì hiện tại hoàn thành | Present perfect | 10 / 17 | 4 | 16 / 41, 4 |
| `grammar.future` | Nói về tương lai | Talking about the future | 7 / 16 | 0 | 4 / 10, 0 |
| `grammar.questions` | Câu hỏi và câu trả lời ngắn | Questions and short answers | 11 / 19 | 8 | 15 / 32, 7 |
| `grammar.nouns-articles` | Danh từ, mạo từ, lượng từ, this / that | Nouns, articles, quantifiers, this / that | 15 / 38 | 14 | 16 / 39, 14 |
| `grammar.pronouns-possessives` | Đại từ và sở hữu | Pronouns and possessives | 9 / 44 | 0 | 9 / 44, 2 |
| `grammar.prepositions` | Giới từ | Prepositions | 8 / 17 | 5 | 9 / 18, 5 |
| `grammar.adjectives-comparison` | Tính từ, trạng từ và so sánh | Adjectives, adverbs and comparison | 17 / 27 | 1 | 10 / 15, 1 |
| `grammar.modals` | Động từ khuyết thiếu, lời đề nghị lịch sự | Modal verbs and polite requests | 9 / 20 | 7 | 7 / 17, 7 |
| `grammar.verb-patterns` | Mẫu động từ (to V / V-ing), câu mệnh lệnh | Verb patterns (to + verb, verb + -ing) and imperatives | 11 / 48 | 11 | 12 / 50, 11 |
| `grammar.sentence-structure` | Cấu trúc câu (thiếu chủ ngữ, thiếu động từ, trật tự từ) | Sentence structure (missing subject or verb, word order) | 0 / 0 | 5 | 1 / 1, 5 |
| `grammar.conditionals-wishes` | Câu điều kiện, wish | Conditionals and wishes | 15 / 31 | 0 | 17 / 48, 0 |
| `grammar.passive-reported` | Bị động, câu tường thuật | The passive and reported speech | 12 / 19 | 1 | như nhau |
| `grammar.clauses-linking` | Mệnh đề quan hệ, liên từ, câu phức | Relative clauses, linking words and complex sentences | 26 / 79 | 1 | 29 / 84, 1 |
| `grammar.inversion-emphasis` | Đảo ngữ, câu nhấn mạnh, giả định (B2 trở lên) | Inversion, emphasis and the subjunctive (B2 and above) | 16 / 109 | 0 | 16 / 93, 0 |
| `grammar.other` | Ngữ pháp khác | Other grammar | 1 / 2 | 1 | 2 / 3, 1 |
| `vocab.word-choice` | Chọn từ đúng nghĩa, từ dễ nhầm, đồng nghĩa và trái nghĩa | Choosing the right word: meaning, confusing words, synonyms and opposites | 51 / 160 | 5 | 51 / 156, 5 |
| `vocab.collocations` | Kết hợp từ (do / make...) | Collocations (do / make...) | 30 / 137 | 2 | như nhau |
| `vocab.phrasal-verbs` | Cụm động từ | Phrasal verbs | 25 / 61 | 0 | 24 / 60, 0 |
| `vocab.dependent-prepositions` | Giới từ đi kèm (afraid of, interested in...) | Dependent prepositions (afraid of, interested in...) | 14 / 32 | 0 | 13 / 31, 0 |
| `vocab.word-forms` | Từ loại | Word forms | 14 / 26 | 0 | như nhau |
| `vocab.idioms` | Thành ngữ | Idioms | 14 / 23 | 0 | như nhau |
| `vocab.theme.everyday` | Cuộc sống hằng ngày: màu sắc, số, thời gian, sở thích | Everyday life: colours, numbers, time, hobbies | 19 / 38 | 1 | 18 / 41, 0 |
| `vocab.theme.people` | Con người: gia đình, nghề nghiệp, cơ thể, cảm xúc | People: family, jobs, the body, feelings | 16 / 49 | 0 | như nhau |
| `vocab.theme.home-school` | Nhà và trường học | Home and school | 10 / 29 | 0 | 12 / 31, 0 |
| `vocab.theme.food-shopping` | Ăn uống, mua sắm, quần áo | Food, shopping and clothes | 15 / 46 | 0 | 13 / 44, 0 |
| `vocab.theme.places-travel` | Nơi chốn, đi lại | Places and travel | 10 / 24 | 0 | 9 / 23, 0 |
| `vocab.theme.nature` | Thời tiết, động vật, môi trường | Weather, animals and the environment | 9 / 30 | 0 | như nhau |
| `vocab.theme.work-health-tech` | Công việc, sức khỏe, công nghệ | Work, health and technology | 6 / 9 | 0 | như nhau |
| `vocab.other` | Từ vựng khác | Other vocabulary | 0 / 0 | 0 | mới |
| `reading.detail` | Tìm chi tiết | Finding details | 19 / 198 | 0 | 15 / 193, 0 |
| `reading.main-idea` | Ý chính, mục đích | Main idea and purpose | 4 / 18 | 0 | 5 / 19, 0 |
| `reading.inference` | Suy luận, thái độ | Inference and attitude | 3 / 13 | 0 | 5 / 16, 0 |
| `reading.sequence-cause` | Trình tự, nguyên nhân và kết quả | Sequence, cause and effect | 2 / 11 | 0 | 3 / 12, 0 |
| `reading.vocab-in-context` | Đoán nghĩa từ trong ngữ cảnh | Words in context | 1 / 3 | 0 | như nhau |
| `reading.other` | Đọc hiểu khác | Other reading | 0 / 0 | 0 | mới |
| `sound./…/` | Âm /…/ (mỗi âm một chủ điểm) | The /…/ sound | | 10 (6 âm) | như nhau |

## Chi tiết từng chủ điểm

Số trong ngoặc là số câu. Nhãn đánh dấu *[NP]* nằm trong ngân hàng Ngữ pháp nhưng vào chủ điểm từ vựng.

### Ngữ pháp

**`grammar.be-have-there`** Động từ to be, have, there is / are: 11 nhãn / 38 câu

There is / There are (9), Verb be: am / is / are (9), Have / has (5), Verb be: negative (5), Be: Where questions (3), Verb be: questions (2), There is: short answers (1), Verb be: am (1), Verb be: these + are (1), Verb be: we + are (1), Verb have (1).

Lỗi nói: `verb-to-be` ×1.

**`grammar.present`** Thì hiện tại, chia động từ theo chủ ngữ: 9 nhãn / 35 câu

Present simple (9), Present continuous: affirmative (8), Present simple: questions (7), Present simple: he / she / it + -s (5), Present simple: negative (2), Present continuous: questions (1), Present simple and continuous (1), Present simple: go (1), Present simple: spelling -ies (1).

Lỗi nói: `present-continuous` ×2, `present-simple-habit` ×2, `subject-verb-agreement` ×2, `present-continuous-field-of-study` ×1, `present-simple-verb` ×1, `subject-verb-agreement-has-have` ×1.

**`grammar.past`** Thì quá khứ (đơn, tiếp diễn, used to, quá khứ hoàn thành): 12 nhãn / 43 câu

Past perfect and past simple (14), Past simple (8), Past continuous (4), Past simple: irregular verbs (4), Used to (3), Past perfect (2), Past simple and past continuous (2), Past simple: regular verbs (2), Past perfect continuous (1), Past simple: negative (1), Past simple: questions (1), Past simple: was / were (1).

Lỗi nói: `past-simple` ×1.

**`grammar.perfect`** Thì hiện tại hoàn thành: 10 nhãn / 17 câu

Present perfect and past simple (4), Present perfect vs past simple (3), Present perfect continuous (2), Present perfect: for / since (2), It's the first time + present perfect (1), Present perfect: ever (1), Present perfect: ever / never (1), Present perfect: gone / been (1), Present perfect: just (1), Present perfect: just / already / yet (1).

Lỗi nói: `present-perfect` ×1, `present-perfect-experience` ×1, `present-perfect-first-time` ×1, `present-perfect-tense` ×1.

**`grammar.future`** Nói về tương lai: 7 nhãn / 16 câu

Future forms (5), Future perfect continuous (3), Future: be going to (3), Future perfect (2), Future: will (1), Present continuous for the future (1), Was to have + past participle (1).

**`grammar.questions`** Câu hỏi và câu trả lời ngắn: 11 nhãn / 19 câu

Question words (9), How many (1), How much with be (1), Question tags (1), Question words: how old (1), Question words: who (1), Questions with do (1), Short answers with be (1), Short answers with can (1), Short answers with does (1), Short answers: does / doesn't (1).

Lỗi nói: `question-formation` ×2, `question-word-order` ×2, `asking-price` ×1, `question-structure` ×1, `short-answer-do` ×1, `wh-question-structure` ×1.

**`grammar.nouns-articles`** Danh từ, mạo từ, lượng từ, this / that: 15 nhãn / 38 câu

Plural nouns with -s (9), This / that / these / those (5), Much / many (4), Articles: a / an (3), Irregular plural nouns (3), Some / any (3), Articles: the (2), Demonstratives (2), Articles: the + instrument (1), Few / little / a few / a little (1), Irregular plurals: woman/women (1), Neither of (1), Plural nouns with -es (1), Quantifiers: enough (1), Quantifiers: few (1).

Lỗi nói: `plural-noun` ×3, `article-a-an` ×1, `article-usage` ×1, `articles-a-an` ×1, `noun-clarity` ×1, `noun-usage` ×1, `plural-noun-general` ×1, `quantifier-usage` ×1, `quantifiers-uncountable` ×1, `singular-plural-noun` ×1, `uncountable-noun` ×1, `uncountable-noun-article` ×1.

**`grammar.pronouns-possessives`** Đại từ và sở hữu: 9 nhãn / 44 câu

Subject pronouns (23), Possessive adjectives (11), Object pronouns (3), Possessive 's (2), Possessive adjectives: our (1), Possessive pronouns (1), Possessive pronouns: mine (1), Reflexive pronouns (1), Subject pronouns: we (1).

**`grammar.prepositions`** Giới từ: 8 nhãn / 17 câu

Prepositions of time (6), Prepositions of place: in (3), Prepositions of place (2), Prepositions: at home (2), Prepositions of place: under (1), Prepositions of time: in / on / at (1), Prepositions of transport (1), Prepositions: next to (1).

Lỗi nói: `preposition-time` ×2, `preposition-usage` ×2, `unnecessary-preposition` ×1.

**`grammar.adjectives-comparison`** Tính từ, trạng từ và so sánh: 17 nhãn / 27 câu

Adverbs of frequency (3), Superlatives (3), As ... as (2), Comparatives: long adjectives (2), Comparatives: short adjectives (2), Enough ... to (2), Frequency adverbs: never (2), Too ... to (2), Adverbs of frequency: position (1), Adverbs of manner (1), Comparative adverbs (1), enough after adjective (1), Irregular comparatives: better (1), Result clauses: too / enough (1), Superlatives: the most (1), Too / enough (1), Twice as ... as (1).

Lỗi nói: `adjective-form` ×1.

**`grammar.modals`** Động từ khuyết thiếu, lời đề nghị lịch sự: 9 nhãn / 20 câu

Can: ability (7), Modal deduction (4), Modal verbs: must / mustn't (2), Modals of past deduction (2), Modal verbs: should (1), Modals of deduction (1), Modals: don't have to (1), Needn't have + past participle (1), Would rather / would sooner (1).

Lỗi nói: `modal-verb-usage` ×2, `modal-verb-base-form` ×1, `modal-verb-should` ×1, `modal-verbs` ×1, `polite-request` ×1, `polite-request-negative` ×1.

**`grammar.verb-patterns`** Mẫu động từ (to V / V-ing), câu mệnh lệnh: 11 nhãn / 48 câu

Verb patterns (33), Imperatives (5), It takes ... to (2), Advanced verb patterns (1), Have difficulty + -ing (1), Let's + base verb (1), Remember + -ing (1), Verb patterns: forget / remember / stop (1), Verb patterns: gerund / infinitive (1), Verb patterns: verb + -ing (1), Verb patterns: want + to (1).

Lỗi nói: `infinitive-verb` ×2, `gerund-after-prefer` ×1, `infinitive-after-want-to` ×1, `infinitive-verb-form` ×1, `infinitive-verb-structure` ×1, `verb-complementation` ×1, `verb-pattern` ×1, `verb-phrase-construction` ×1, `want-someone-to` ×1, `want-to-infinitive` ×1.

**`grammar.sentence-structure`** Cấu trúc câu (thiếu chủ ngữ, thiếu động từ, trật tự từ): 0 nhãn / 0 câu

Lỗi nói: `sentence-structure` ×2, `missing-verb` ×1, `subject-omission` ×1, `subject-pronoun-omission` ×1.

**`grammar.conditionals-wishes`** Câu điều kiện, wish: 15 nhãn / 31 câu

Second and third conditionals (7), Third conditional (5), Second conditional (4), Conditionals: were to (2), First conditional (2), It's (high) time + past simple (2), As if + past simple (1), Conditional conjunctions (1), Conditionals: provided that (1), Formal conditionals: were to (1), If only / wish about the past (1), Mixed conditionals (1), Wish + past simple (1), Wish + would (1), Zero conditional (1).

**`grammar.passive-reported`** Bị động, câu tường thuật: 12 nhãn / 19 câu

Passive voice: past simple (4), Future in the past passive (3), Past continuous passive (2), Reported questions (2), Causative: have something done (1), Get passive (1), Passive of make (1), Passive reporting structures (1), Passive voice with modals (1), Passive voice: present simple (1), Present perfect passive (1), Reported speech: statements (1).

Lỗi nói: `passive-voice-purpose` ×1.

**`grammar.clauses-linking`** Mệnh đề quan hệ, liên từ, câu phức: 26 nhãn / 79 câu

Participle clauses (24), Concessive clauses (16), Clauses of reason (6), Relative pronouns (5), Linking words: however (2), Purpose: so as not to (2), Relative clauses: where / whose (2), Relative clauses: who / which (2), Result clauses: so / such (2), Such ... that (2), Concession: granted that (1), Concession: much as (1), Contrast: whereas (1), Despite + -ing (1), Given as a preposition (1), Linking words: because / but / so (1), Non-defining relative clauses (1), Preposition + whom (1), Relative adverb: whereby (1), Relative adverbs: reason why (1), So ... as to (1), So ... that (1), So / such (1), Time clauses: until (1), Whatever (1), Whoever / whomever (1).

Lỗi nói: `relative-clause` ×1.

**`grammar.inversion-emphasis`** Đảo ngữ, câu nhấn mạnh, giả định (B2 trở lên): 16 nhãn / 109 câu

Inversion (51), Subjunctive (19), Conditional inversion (15), Inversion after negative adverbials (4), Fronting: such + be (3), Inverted conditionals: should (3), Cleft sentences (2), Inversion after not until (2), Inversion with little (2), Inversion: had it not been for (2), Fixed phrase: suffice it to say (1), Inversion: never before (1), Lest + should (1), No sooner ... than (1), Subjunctive after suggest / insist (1), Subjunctive: be it ever so (1).

**`grammar.other`** Ngữ pháp khác: 1 nhãn / 2 câu

Grammar (2).

Lỗi nói: `verb-tense-usage` ×1.

### Từ vựng

**`vocab.word-choice`** Chọn từ đúng nghĩa, từ dễ nhầm, đồng nghĩa và trái nghĩa: 51 nhãn / 160 câu

Vocabulary (34), Word meaning: advanced (30), Word meaning: character (17), Basic opposites (6), Synonyms: advanced (6), Basic adjectives (5), Confusing words: lend / borrow (4), Word meaning: work (4), Word meaning: feelings (3), Adjectives: ambivalent (2), Adjectives: irreparable (2), Antonyms: basic adjectives (2), Confusing words: considerate (2), Confusing words: effect / affect (2), Confusing words: raise / rise (2), Formal and informal words (2), Verbs: exacerbate (2), Word meaning: people (2), Adjectives: derogatory (1), Adjectives: foolhardy (1), Adjectives: funny (1), Adjectives: impeccable (1), Adjectives: inconsistent (1), Adjectives: innovative (1), Adjectives: sustainable (1), Advice / advise (1), Antonyms: age (1), Antonyms: arrive / leave (1), Formal vocabulary: assist (1), Formal vocabulary: obtain (1), Opposites: fast / slow (1), Opposites: full / empty (1), Opposites: happy / sad (1), Opposites: old / new (1), Opposites: up / down (1), Praise and blame (1), Similar / same / different (1), Synonyms: abundant / plentiful (1), Synonyms: attitude (1), Synonyms: basic adjectives (1), Synonyms: brave / courageous (1), Synonyms: start / begin (1), Synonyms: thorough (1), Synonyms: tiny (1), Verbs: give (1), Verbs: plummet (1), Verbs: raise / rise (1, *[NP]*), Word meaning: community (1), Word meaning: curtail (1), Word meaning: diminish (1), Word meaning: repair (1).

Lỗi nói: `vocabulary-choice` ×2, `word-choice` ×2, `verb-choice` ×1 *(Gemini ghi Ngữ pháp)*.

**`vocab.collocations`** Kết hợp từ (do / make...): 30 nhãn / 137 câu

Collocations (80), Collocations: do / make (9), Collocations: business (5), Collocations: health (5), Collocations: impact (5), Collocations: work (3), Collocations: denial (2), Collocations: make a decision (2), Collocations: money (2), Collocations: take the bus (2), Collocations: under scrutiny (2), Collocations: weigh the pros and cons (2), Collocations: a talent for (1), Collocations: apply for (1), Collocations: approach a problem (1), Collocations: catch a train (1), Collocations: come into effect (1), Collocations: compliments (1), Collocations: meet a deadline (1), Collocations: pass an exam (1), Collocations: raise awareness (1), Collocations: reputation (1), Collocations: save money (1), Collocations: shift the blame (1), Collocations: staunch supporter (1), Collocations: take part in (1), Collocations: traffic jam (1), Collocations: waste time (1), Compound nouns: side effect (1), Fixed phrases: in case of (1).

Lỗi nói: `collocation` ×1, `verb-collocation` ×1.

**`vocab.phrasal-verbs`** Cụm động từ: 25 nhãn / 61 câu

Phrasal verbs (17), Phrasal verbs: environment (6), Phrasal verbs: take / put (5), Phrasal verbs: figure out (4), Phrasal verbs: turn (3), Phrasal verbs: work (3), Phrasal verbs: call / put (2), Phrasal verbs: come across as (2), Phrasal verbs: health (2), Phrasal verbs: put off (2), Phrasal verbs (1, *[NP]*), Phrasal verbs: break (1), Phrasal verbs: break down (1), Phrasal verbs: come up with (1), Phrasal verbs: deal with (1), Phrasal verbs: family (1), Phrasal verbs: get (1), Phrasal verbs: hurry up (1), Phrasal verbs: lay off (1), Phrasal verbs: look forward to (1), Phrasal verbs: run out of (1), Phrasal verbs: sit down (1), Phrasal verbs: technology (1), Phrasal verbs: turn down (1), Phrasal verbs: wake up (1).

**`vocab.dependent-prepositions`** Giới từ đi kèm (afraid of, interested in...): 14 nhãn / 32 câu

Dependent prepositions (18), Prepositions: in line with (2), Dependent prepositions: afraid of (1), Dependent prepositions: interested in (1), Dependent prepositions: jealous of (1), Dependent prepositions: married to (1), Dependent prepositions: praise for (1), Dependent prepositions: proud of (1), Dependent prepositions: responsibility (1), Dependent prepositions: responsible for (1), Dependent prepositions: result in (1), Dependent prepositions: specialise in (1, *[NP]*), Dependent prepositions: thank for (1), Verbs: concentrate on (1).

**`vocab.word-forms`** Từ loại: 14 nhãn / 26 câu

Word forms: nouns (10), Adjectives: -ed and -ing (4), Adjectives: bored / boring (1, *[NP]*), Word forms: adjectives (1), Word forms: adverbs (1), Word forms: aware (1, *[NP]*), Word forms: friend (1), Word forms: implementation (1, *[NP]*), Word forms: long / length (1), Word forms: play / player (1, *[NP]*), Word forms: population (1, *[NP]*), Word forms: quiet (1, *[NP]*), Word forms: satisfy (1), Word forms: willing (1).

**`vocab.idioms`** Thành ngữ: 14 nhãn / 23 câu

Idioms (6), Idioms: double-edged sword (2), Idioms: secrets (2), Idioms: situations (2), Idioms: weather (2), Idioms: a piece of cake (1), Idioms: courage (1), Idioms: hit the nail on the head (1), Idioms: luck (1), Idioms: once in a blue moon (1), Idioms: sit on the fence (1), Idioms: the ball is in your court (1), Idioms: wishes (1), Idioms: work (1).

**`vocab.theme.everyday`** Cuộc sống hằng ngày: màu sắc, số, thời gian, sở thích: 19 nhãn / 38 câu

Hobbies and sports (10), Daily routine verbs (6), Colours (4), Colours: colours (2), Numbers 1 to 20 (2), Colours: green (1), Days and the week (1), Days of the week (1), Forms: sign (1), Hobbies: play (1), Months and time words (1), Numbers: twenty (1), Polite words: thank you (1), Shapes: round (1), Telling the time (1, *[NP]*), Time words (1), Time words: year (1), Time: months (1), Times of the day (1).

Lỗi nói: `time-expression` ×1.

**`vocab.theme.people`** Con người: gia đình, nghề nghiệp, cơ thể, cảm xúc: 16 nhãn / 49 câu

Jobs (16), Family members (6), Feelings (6), Parts of the body (6), Family: parents (3), Body: legs (2), Feelings: tired (1), Jobs: chef (1), Jobs: pilot (1), Jobs: teacher (1), Parts of the body: eyes (1), Parts of the body: fingers (1), Parts of the body: nose (1), Personality: kind (1), Personality: optimistic (1), Words for personality (1).

**`vocab.theme.home-school`** Nhà và trường học: 10 nhãn / 29 câu

Rooms in a house (12), School objects (9), Education: scholarship (1), Furniture: chair (1), Objects: clock (1), Rooms: bathroom (1), School subjects (1), School verbs: study (1), School: bag (1), School: book (1).

**`vocab.theme.food-shopping`** Ăn uống, mua sắm, quần áo: 15 nhãn / 46 câu

Food and drink (15), Clothes (12), Clothes: hat (3), Shopping: clothes (3), Food groups (2), Money and prices (2), Clothes: shoes (1), Food and drink: tea (1), Food: bread (1), Food: fruit (1), Money verbs (1), Shopping: cost (1), Shopping: on sale (1), Tableware (1), Verbs: eat / drink (1).

**`vocab.theme.places-travel`** Nơi chốn, đi lại: 10 nhãn / 24 câu

Places in town (11), Transport (3), Travel: airport (3), Hotel: room (1), Places: airport (1), Places: cinema (1), Places: zoo (1), Transport: bicycle (1), Transport: bus (1), Travel: ticket (1).

**`vocab.theme.nature`** Thời tiết, động vật, môi trường: 9 nhãn / 30 câu

Weather (11), Animals (8), Environment (3), Animals: dog (2), Animals: fish (2), Animals: bird (1), Animals: elephant (1), Seasons (1), Weather: cold (1).

**`vocab.theme.work-health-tech`** Công việc, sức khỏe, công nghệ: 6 nhãn / 9 câu

Health (4), Health: aches (1), Health: admitted to hospital (1), Health: fever (1), Technology: computers (1), Work vocabulary: salary (1).

### Đọc hiểu

**`reading.detail`** Tìm chi tiết: 19 nhãn / 198 câu

Detail (140), Detail: reason (21), Detail: time (10), Detail: place (5), Detail: numbers (3), Detail: transport (3), Detail: argument (2), Detail: opinion (2), Detail: recommendation (2), Detail: attitude (1), Detail: colour (1), Detail: comparison (1), Detail: instruction (1), Detail: job (1), Detail: price (1), Detail: purpose of comparison (1), Detail: result (1), Detail: season (1), Detail: weather (1).

**`reading.main-idea`** Ý chính, mục đích: 4 nhãn / 18 câu

Main idea (10), Purpose (3), Writer's conclusion (3), Main idea: paragraph (2).

**`reading.inference`** Suy luận, thái độ: 3 nhãn / 13 câu

Inference (8), Attitude (3), Writer's attitude (2).

**`reading.sequence-cause`** Trình tự, nguyên nhân và kết quả: 2 nhãn / 11 câu

Cause and effect (8), Sequence of events (3).

**`reading.vocab-in-context`** Đoán nghĩa từ trong ngữ cảnh: 1 nhãn / 3 câu

Vocabulary in context (3).

### Phát âm

Lỗi nói: `pronunciation:/k/` ×2 → `sound./k/`, `pronunciation:/l/` ×1 → `sound./l/`, `pronunciation:/oʊ/` ×3 → `sound./oʊ/`, `pronunciation:/t/` ×1 → `sound./t/`, `pronunciation:/v/` ×2 → `sound./v/`, `pronunciation:/z/` ×1 → `sound./z/`.
