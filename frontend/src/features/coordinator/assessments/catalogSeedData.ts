import { CATALOG_SKILL_IDS } from "./catalogWorkflowPolicy";
import { catalogApprovalStatus } from "./review/catalogReviewModel";
import {
  ALL_CEFR_BANDS,
  type CatalogBankType,
  type CatalogEntryDto,
  type CatalogQuestionSetVersionDto,
  type CatalogQuestionVersionDto,
  type CatalogSkillAxisKind,
  type CatalogSkillCode,
  type CatalogTaxonomySummaryDto,
  type CefrBand,
  type ContentJobDto,
  type ContentTopicNode,
  type LearningObjectiveNode,
  type PlacementBlueprintConfigDto,
  type SkillGroupSummaryDto,
  type SkillTreeBranchDto,
} from "./types/catalog";

export const CATALOG_SKILL_META: ReadonlyArray<{
  skillAreaId: number;
  skillCode: CatalogSkillCode;
  skillName: string;
  axisKind: CatalogSkillAxisKind;
  itemFormat: "standalone" | "stimulusSet";
}> = [
  {
    skillAreaId: CATALOG_SKILL_IDS.Grammar,
    skillCode: "Grammar",
    skillName: "Grammar",
    axisKind: "objectiveCluster",
    itemFormat: "standalone",
  },
  {
    skillAreaId: CATALOG_SKILL_IDS.Vocabulary,
    skillCode: "Vocabulary",
    skillName: "Vocabulary",
    axisKind: "topic",
    itemFormat: "standalone",
  },
  {
    skillAreaId: CATALOG_SKILL_IDS.Reading,
    skillCode: "Reading",
    skillName: "Reading",
    axisKind: "subskill",
    itemFormat: "stimulusSet",
  },
  {
    skillAreaId: CATALOG_SKILL_IDS.Listening,
    skillCode: "Listening",
    skillName: "Listening",
    axisKind: "subskill",
    itemFormat: "stimulusSet",
  },
] as const;

export const SEED_LEARNING_OBJECTIVES: LearningObjectiveNode[] = [
  // Grammar clusters & specific objectives
  {
    id: 101,
    skillAreaId: 6,
    skillCode: "Grammar",
    code: "GRM-TENSE",
    name: "Tenses & Aspect",
    description: "Present, past, future and aspectual distinctions in context.",
    parentId: null,
    targetCefr: "A2",
    isActive: true,
    children: [
      {
        id: 1011,
        skillAreaId: 6,
        skillCode: "Grammar",
        code: "GRM-TENSE-PRES",
        name: "Present Simple vs. Present Continuous in context",
        description: "Distinguish habitual actions from ongoing events.",
        parentId: 101,
        targetCefr: "A2",
        isActive: true,
      },
      {
        id: 1012,
        skillAreaId: 6,
        skillCode: "Grammar",
        code: "GRM-TENSE-PERF",
        name: "Present Perfect vs. Past Simple for life experience",
        description: "Connect past events to present relevance.",
        parentId: 101,
        targetCefr: "B1",
        isActive: true,
      },
    ],
  },
  {
    id: 102,
    skillAreaId: 6,
    skillCode: "Grammar",
    code: "GRM-COND",
    name: "Conditionals & Wishes",
    description:
      "Real, hypothetical and counterfactual conditional structures.",
    parentId: null,
    targetCefr: "B1",
    isActive: true,
    children: [
      {
        id: 1021,
        skillAreaId: 6,
        skillCode: "Grammar",
        code: "GRM-COND-FIRST",
        name: "First Conditional for realistic future outcomes",
        description:
          "Express likely outcomes using if/unless + present simple.",
        parentId: 102,
        targetCefr: "B1",
        isActive: true,
      },
      {
        id: 1022,
        skillAreaId: 6,
        skillCode: "Grammar",
        code: "GRM-COND-SECOND",
        name: "Second & Third Conditionals in academic discussion",
        description: "Evaluate hypothetical and past counterfactual scenarios.",
        parentId: 102,
        targetCefr: "B2",
        isActive: true,
      },
    ],
  },
  {
    id: 103,
    skillAreaId: 6,
    skillCode: "Grammar",
    code: "GRM-MODAL",
    name: "Modals & Obligation",
    description: "Ability, permission, obligation and degrees of certainty.",
    parentId: null,
    targetCefr: "A2",
    isActive: true,
  },
  {
    id: 104,
    skillAreaId: 6,
    skillCode: "Grammar",
    code: "GRM-CLAUSE",
    name: "Relative & Subordinate Clauses",
    description: "Defining/non-defining relative clauses and connectors.",
    parentId: null,
    targetCefr: "B2",
    isActive: true,
  },

  // Vocabulary objectives (orthogonal to Topic axis)
  {
    id: 201,
    skillAreaId: 7,
    skillCode: "Vocabulary",
    code: "VOC-MEANING",
    name: "Contextual Word Meaning & Usage",
    description:
      "Select accurate lexical items for everyday and academic contexts.",
    parentId: null,
    targetCefr: "A2",
    isActive: true,
  },
  {
    id: 202,
    skillAreaId: 7,
    skillCode: "Vocabulary",
    code: "VOC-COLLOC",
    name: "Collocations & Phrasal Verbs",
    description: "Use natural verb-noun collocations and multi-word verbs.",
    parentId: null,
    targetCefr: "B1",
    isActive: true,
  },
  {
    id: 203,
    skillAreaId: 7,
    skillCode: "Vocabulary",
    code: "VOC-REGISTER",
    name: "Academic & Professional Register",
    description: "Distinguish formal, neutral and informal lexical choices.",
    parentId: null,
    targetCefr: "B2",
    isActive: true,
  },

  // Reading subskills
  {
    id: 301,
    skillAreaId: 3,
    skillCode: "Reading",
    code: "RDG-MAIN",
    name: "Main Idea & Global Purpose",
    description:
      "Identify primary purpose, thesis and overall message of a passage.",
    parentId: null,
    targetCefr: "A2",
    isActive: true,
  },
  {
    id: 302,
    skillAreaId: 3,
    skillCode: "Reading",
    code: "RDG-DETAIL",
    name: "Specific Detail & Scanning",
    description:
      "Locate dates, schedules, requirements and factual details in notices.",
    parentId: null,
    targetCefr: "B1",
    isActive: true,
  },
  {
    id: 303,
    skillAreaId: 3,
    skillCode: "Reading",
    code: "RDG-INFER",
    name: "Inference & Writer Attitude",
    description: "Deduce implied meaning, tone and logical conclusions.",
    parentId: null,
    targetCefr: "B2",
    isActive: true,
  },

  // Listening subskills
  {
    id: 401,
    skillAreaId: 1,
    skillCode: "Listening",
    code: "LIS-MAIN",
    name: "Main Idea & Gist",
    description:
      "Understand the general topic of an announcement or conversation.",
    parentId: null,
    targetCefr: "A2",
    isActive: true,
  },
  {
    id: 402,
    skillAreaId: 1,
    skillCode: "Listening",
    code: "LIS-DETAIL",
    name: "Specific Information & Appointments",
    description:
      "Identify times, locations, changes and key numbers in spoken dialogues.",
    parentId: null,
    targetCefr: "B1",
    isActive: true,
  },
  {
    id: 403,
    skillAreaId: 1,
    skillCode: "Listening",
    code: "LIS-INTENT",
    name: "Speaker Intent & Next Action",
    description:
      "Recognize speaker agreement, hesitation and planned follow-up.",
    parentId: null,
    targetCefr: "B2",
    isActive: true,
  },
];

export const SEED_CONTENT_TOPICS: ContentTopicNode[] = [
  {
    id: 1,
    code: "TOP-SCHOOL",
    name: "School & Campus Life",
    description:
      "Classroom routines, study schedules, clubs and academic announcements.",
    isActive: true,
  },
  {
    id: 2,
    code: "TOP-DAILY",
    name: "Daily Routines & Family",
    description: "Everyday habits, home life, shopping and personal schedules.",
    isActive: true,
  },
  {
    id: 3,
    code: "TOP-TRAVEL",
    name: "Travel & Cultural Exchange",
    description: "Transport, directions, accommodation and community events.",
    isActive: true,
  },
  {
    id: 4,
    code: "TOP-TECH",
    name: "Digital Life & Technology",
    description:
      "Online learning tools, digital safety and modern communication.",
    isActive: true,
  },
  {
    id: 5,
    code: "TOP-WORK",
    name: "Work & Career Readiness",
    description:
      "Part-time internships, workplace emails, teamwork and interviews.",
    isActive: true,
  },
];

function createInitialQuestions(
  bankType: CatalogBankType,
): CatalogQuestionVersionDto[] {
  const bankId = bankType === "Practice" ? 10 : 20;
  const defaultEligibility =
    bankType === "Placement" ? "Eligible" : "Unvalidated";

  return [
    {
      id: bankId * 100 + 1,
      questionId: bankId * 100 + 1,
      bankId,
      bankType,
      versionNumber: 1,
      supersedesVersionId: null,
      skillAreaId: 6,
      skillCode: "Grammar",
      groupKey: "GRM-TENSE",
      groupName: "Tenses & Aspect",
      type: "SingleChoice",
      prompt:
        "Listen! The school choir ___ in the auditorium for Friday's welcome ceremony.",
      maxPoints: 1,
      targetCefr: "A2",
      reviewStatus: "Approved",
      eligibilityStatus: defaultEligibility,
      originKind: "Manual",
      contentJobId: null,
      sourceDocumentName: null,
      sourceSegmentSnippet: null,
      primaryObjectiveId: 101,
      primaryObjectiveCode: "GRM-TENSE",
      primaryObjectiveName: "Tenses & Aspect",
      secondaryObjectiveIds: [1011],
      topicIds: [1],
      topicNames: ["School & Campus Life"],
      options: [
        {
          id: 1,
          optionKey: "A",
          content: "practices",
          displayOrder: 1,
          isCorrect: false,
        },
        {
          id: 2,
          optionKey: "B",
          content: "is practicing",
          displayOrder: 2,
          isCorrect: true,
        },
        {
          id: 3,
          optionKey: "C",
          content: "practiced",
          displayOrder: 3,
          isCorrect: false,
        },
        {
          id: 4,
          optionKey: "D",
          content: "has practiced",
          displayOrder: 4,
          isCorrect: false,
        },
      ],
      explanation: {
        rationale:
          "The cue 'Listen!' signals an action happening right now at the moment of speaking, which requires the Present Continuous ('is practicing').",
        evidenceQuote: "Listen! ... right now in the auditorium",
        commonMistakeNote:
          "Learners often choose 'practices' because 'choir' is singular, overlooking the immediate time marker.",
      },
      contentHash: "sha256:8f41c3a9b201e7d5",
      sealedAt: "2026-10-24T09:15:00Z",
      createdByUserId: 2,
      createdByName: "Coordinator Linh",
      reviewedByUserId: 2,
      reviewedByName: "Coordinator Linh",
      reviewNotes: "Verified distractor plausibility for A2 learners.",
      updatedAt: "2026-10-24T09:15:00Z",
      linterIssues: [],
    },
    {
      id: bankId * 100 + 2,
      questionId: bankId * 100 + 2,
      bankId,
      bankType,
      versionNumber: 2,
      supersedesVersionId: bankId * 100 + 90,
      skillAreaId: 6,
      skillCode: "Grammar",
      groupKey: "GRM-TENSE",
      groupName: "Tenses & Aspect",
      type: "SingleChoice",
      prompt:
        "Since joining the Hope English club in September, Minh ___ three short stories in English.",
      maxPoints: 1,
      targetCefr: "B1",
      reviewStatus: "Approved",
      eligibilityStatus: defaultEligibility,
      originKind: "AI",
      contentJobId: 501,
      sourceDocumentName: "Hope_Grammar_Module_Unit3.pdf",
      sourceSegmentSnippet:
        "Unit 3 Section B: Use Present Perfect with 'since' + starting point to describe cumulative achievements up to now.",
      primaryObjectiveId: 101,
      primaryObjectiveCode: "GRM-TENSE",
      primaryObjectiveName: "Tenses & Aspect",
      secondaryObjectiveIds: [1012],
      topicIds: [1],
      topicNames: ["School & Campus Life"],
      options: [
        {
          id: 5,
          optionKey: "A",
          content: "wrote",
          displayOrder: 1,
          isCorrect: false,
        },
        {
          id: 6,
          optionKey: "B",
          content: "has written",
          displayOrder: 2,
          isCorrect: true,
        },
        {
          id: 7,
          optionKey: "C",
          content: "is writing",
          displayOrder: 3,
          isCorrect: false,
        },
        {
          id: 8,
          optionKey: "D",
          content: "writes",
          displayOrder: 4,
          isCorrect: false,
        },
      ],
      explanation: {
        rationale:
          "'Since joining... in September' links a past starting point to the present, requiring the Present Perfect ('has written').",
        evidenceQuote: "Since joining the Hope English club in September",
        commonMistakeNote:
          "Students frequently select Past Simple ('wrote') when they see a month name like 'September'.",
      },
      contentHash: "sha256:4a90d112ef83b921",
      sealedAt: "2026-10-26T14:20:00Z",
      createdByUserId: 2,
      createdByName: "Coordinator Linh",
      reviewedByUserId: 2,
      reviewedByName: "Coordinator Linh",
      reviewNotes: null,
      updatedAt: "2026-10-26T14:20:00Z",
      linterIssues: [],
    },
    {
      id: bankId * 100 + 3,
      questionId: bankId * 100 + 3,
      bankId,
      bankType,
      versionNumber: 1,
      supersedesVersionId: null,
      skillAreaId: 6,
      skillCode: "Grammar",
      groupKey: "GRM-COND",
      groupName: "Conditionals & Wishes",
      type: "SingleChoice",
      prompt:
        "If the library ___ open until 8:00 PM on weekdays, more students would finish their group projects on campus.",
      maxPoints: 1,
      targetCefr: "B1",
      reviewStatus: "InReview",
      eligibilityStatus: bankType === "Placement" ? "Pilot" : "Unvalidated",
      originKind: "AI",
      contentJobId: 501,
      sourceDocumentName: "Hope_Grammar_Module_Unit3.pdf",
      sourceSegmentSnippet:
        "Second conditional sentences describe unreal or hypothetical present situations: If + past simple, would + base verb.",
      primaryObjectiveId: 102,
      primaryObjectiveCode: "GRM-COND",
      primaryObjectiveName: "Conditionals & Wishes",
      secondaryObjectiveIds: [1022],
      topicIds: [1],
      topicNames: ["School & Campus Life"],
      options: [
        {
          id: 9,
          optionKey: "A",
          content: "stays",
          displayOrder: 1,
          isCorrect: false,
        },
        {
          id: 10,
          optionKey: "B",
          content: "stayed",
          displayOrder: 2,
          isCorrect: true,
        },
        {
          id: 11,
          optionKey: "C",
          content: "will stay",
          displayOrder: 3,
          isCorrect: false,
        },
        {
          id: 12,
          optionKey: "D",
          content: "had stayed",
          displayOrder: 4,
          isCorrect: false,
        },
      ],
      explanation: {
        rationale:
          "The main clause uses 'would finish', indicating a Second Conditional about a present hypothetical situation, so the if-clause requires Past Simple ('stayed').",
        evidenceQuote: "more students would finish their group projects",
        commonMistakeNote:
          "Check that learners do not mix 'will stay' inside an if-clause.",
      },
      contentHash: "sha256:9c72e105aa301f04",
      sealedAt: "2026-10-28T08:00:00Z",
      createdByUserId: 2,
      createdByName: "Coordinator Linh",
      reviewedByUserId: null,
      reviewedByName: null,
      reviewNotes: null,
      updatedAt: "2026-10-28T08:00:00Z",
      linterIssues: [],
    },
    {
      id: bankId * 100 + 4,
      questionId: bankId * 100 + 4,
      bankId,
      bankType,
      versionNumber: 1,
      supersedesVersionId: null,
      skillAreaId: 7,
      skillCode: "Vocabulary",
      groupKey: "TOP-TRAVEL",
      groupName: "Travel & Cultural Exchange",
      type: "SingleChoice",
      prompt:
        "Passengers taking the early morning shuttle bus to Da Nang Airport should confirm their ___ at least 24 hours in advance.",
      maxPoints: 1,
      targetCefr: "B1",
      reviewStatus: "Approved",
      eligibilityStatus: defaultEligibility,
      originKind: "Import",
      contentJobId: 502,
      sourceDocumentName: "B1_Vocabulary_Core_Bank.xlsx",
      sourceSegmentSnippet:
        "Row 14 · Topic: Travel & Cultural Exchange · Target: reservation",
      primaryObjectiveId: 201,
      primaryObjectiveCode: "VOC-MEANING",
      primaryObjectiveName: "Contextual Word Meaning & Usage",
      secondaryObjectiveIds: [],
      topicIds: [3],
      topicNames: ["Travel & Cultural Exchange"],
      options: [
        {
          id: 13,
          optionKey: "A",
          content: "reservation",
          displayOrder: 1,
          isCorrect: true,
        },
        {
          id: 14,
          optionKey: "B",
          content: "destination",
          displayOrder: 2,
          isCorrect: false,
        },
        {
          id: 15,
          optionKey: "C",
          content: "exhibition",
          displayOrder: 3,
          isCorrect: false,
        },
        {
          id: 16,
          optionKey: "D",
          content: "permission",
          displayOrder: 4,
          isCorrect: false,
        },
      ],
      explanation: {
        rationale:
          "'Confirm a reservation' is the natural collocation when booking a seat on a shuttle or flight in advance.",
        evidenceQuote: "confirm their ... at least 24 hours in advance",
        commonMistakeNote:
          "'Destination' refers to the place you are traveling to, not the booking itself.",
      },
      contentHash: "sha256:7d19f883cb409a12",
      sealedAt: "2026-10-25T10:30:00Z",
      createdByUserId: 2,
      createdByName: "Coordinator Linh",
      reviewedByUserId: 2,
      reviewedByName: "Coordinator Linh",
      reviewNotes: null,
      updatedAt: "2026-10-25T10:30:00Z",
      linterIssues: [],
    },
    {
      id: bankId * 100 + 5,
      questionId: bankId * 100 + 5,
      bankId,
      bankType,
      versionNumber: 1,
      supersedesVersionId: null,
      skillAreaId: 7,
      skillCode: "Vocabulary",
      groupKey: "TOP-TECH",
      groupName: "Digital Life & Technology",
      type: "SingleChoice",
      prompt:
        "Before submitting your slides to the shared folder, please make sure the file format is ___ with the classroom projector system.",
      maxPoints: 1,
      targetCefr: "B2",
      reviewStatus: "Draft",
      eligibilityStatus: "Unvalidated",
      originKind: "AI",
      contentJobId: 503,
      sourceDocumentName: "Digital_Skills_Reader.pdf",
      sourceSegmentSnippet:
        "Always check whether your presentation format is compatible with the room's display software.",
      primaryObjectiveId: 202,
      primaryObjectiveCode: "VOC-COLLOC",
      primaryObjectiveName: "Collocations & Phrasal Verbs",
      secondaryObjectiveIds: [],
      topicIds: [4, 1],
      topicNames: ["Digital Life & Technology", "School & Campus Life"],
      options: [
        {
          id: 17,
          optionKey: "A",
          content: "compatible",
          displayOrder: 1,
          isCorrect: true,
        },
        {
          id: 18,
          optionKey: "B",
          content: "accessible",
          displayOrder: 2,
          isCorrect: false,
        },
        {
          id: 19,
          optionKey: "C",
          content: "responsible",
          displayOrder: 3,
          isCorrect: false,
        },
        {
          id: 20,
          optionKey: "D",
          content: "comparable",
          displayOrder: 4,
          isCorrect: false,
        },
      ],
      explanation: {
        rationale:
          "'Compatible with' means able to work together with another device or software system without conflict.",
        evidenceQuote: "file format is ... with the classroom projector system",
        commonMistakeNote:
          "'Accessible' usually pairs with 'to' (accessible to students), not 'with'.",
      },
      contentHash: null,
      sealedAt: null,
      createdByUserId: 2,
      createdByName: "Coordinator Linh",
      reviewedByUserId: null,
      reviewedByName: null,
      reviewNotes: null,
      updatedAt: "2026-10-29T11:00:00Z",
      linterIssues: [],
    },
  ];
}

function createInitialQuestionSets(
  bankType: CatalogBankType,
): CatalogQuestionSetVersionDto[] {
  const bankId = bankType === "Practice" ? 10 : 20;
  const defaultEligibility =
    bankType === "Placement" ? "Eligible" : "Unvalidated";

  return [
    {
      id: bankId * 100 + 51,
      questionSetId: bankId * 100 + 51,
      bankId,
      bankType,
      versionNumber: 1,
      supersedesVersionId: null,
      title: "Hope Campus Community Garden Notice (2 Questions)",
      skillAreaId: 3,
      skillCode: "Reading",
      groupKey: "RDG-DETAIL",
      groupName: "Specific Detail & Scanning",
      targetCefr: "B1",
      reviewStatus: "Approved",
      eligibilityStatus: defaultEligibility,
      originKind: "AI",
      contentJobId: 501,
      sourceDocumentName: "Hope_Reading_Notices_Pack.pdf",
      sourceSegmentSnippet:
        "Page 4 · Notice from the Student Sustainability Club",
      primaryObjectiveId: 302,
      primaryObjectiveCode: "RDG-DETAIL",
      primaryObjectiveName: "Specific Detail & Scanning",
      topicIds: [1, 2],
      topicNames: ["School & Campus Life", "Daily Routines & Family"],
      stimulus: {
        id: bankId * 100 + 301,
        stimulusId: 301,
        versionNumber: 1,
        kind: "Reading",
        title: "Notice: Weekend Community Garden Workshop",
        text: "Starting this Saturday, November 14, the Student Sustainability Club will host a weekly gardening workshop behind Dormitory B. Sessions run from 7:30 AM to 9:00 AM so participants can work before the midday heat. Tools and gloves are provided at the greenhouse desk, but students should bring a reusable water bottle and wear closed-toe shoes. Anyone wishing to reserve a vegetable plot for their class must submit the short registration form to Ms. Lan by Thursday at 4:00 PM.",
        wordCount: 79,
        audioUrl: null,
        audioStorageKey: null,
        transcript: null,
        durationSeconds: null,
        allowedPlays: 0,
        targetCefr: "B1",
        reviewStatus: "Approved",
        sourceSegmentRef: "Page 4, Paragraph 1",
      },
      questions: [
        {
          id: bankId * 100 + 511,
          questionId: bankId * 100 + 511,
          bankId,
          bankType,
          versionNumber: 1,
          supersedesVersionId: null,
          skillAreaId: 3,
          skillCode: "Reading",
          groupKey: "RDG-DETAIL",
          groupName: "Specific Detail & Scanning",
          type: "SingleChoice",
          prompt:
            "What are participants asked to bring to the Saturday workshop?",
          maxPoints: 1,
          targetCefr: "B1",
          reviewStatus: "Approved",
          eligibilityStatus: defaultEligibility,
          originKind: "AI",
          contentJobId: 501,
          sourceDocumentName: "Hope_Reading_Notices_Pack.pdf",
          sourceSegmentSnippet:
            "Tools and gloves are provided at the greenhouse desk, but students should bring a reusable water bottle...",
          primaryObjectiveId: 302,
          primaryObjectiveCode: "RDG-DETAIL",
          primaryObjectiveName: "Specific Detail & Scanning",
          secondaryObjectiveIds: [],
          topicIds: [1],
          topicNames: ["School & Campus Life"],
          options: [
            {
              id: 5111,
              optionKey: "A",
              content: "Their own gardening gloves and hand tools",
              displayOrder: 1,
              isCorrect: false,
            },
            {
              id: 5112,
              optionKey: "B",
              content: "A reusable water bottle and closed-toe shoes",
              displayOrder: 2,
              isCorrect: true,
            },
            {
              id: 5113,
              optionKey: "C",
              content: "A printed registration form for Ms. Lan",
              displayOrder: 3,
              isCorrect: false,
            },
            {
              id: 5114,
              optionKey: "D",
              content: "Vegetable seeds from the dormitory office",
              displayOrder: 4,
              isCorrect: false,
            },
          ],
          explanation: {
            rationale:
              "The notice explicitly states that tools and gloves are provided, while students should bring a reusable water bottle and wear closed-toe shoes.",
            evidenceQuote:
              "students should bring a reusable water bottle and wear closed-toe shoes.",
            commonMistakeNote:
              "Option A is a trap because gloves and tools are mentioned in the same sentence, but they are provided by the club.",
          },
          contentHash: "sha256:3102aa99bc12",
          sealedAt: "2026-10-27T10:00:00Z",
          createdByUserId: 2,
          createdByName: "Coordinator Linh",
          reviewedByUserId: 2,
          reviewedByName: "Coordinator Linh",
          reviewNotes: null,
          updatedAt: "2026-10-27T10:00:00Z",
          linterIssues: [],
        },
        {
          id: bankId * 100 + 512,
          questionId: bankId * 100 + 512,
          bankId,
          bankType,
          versionNumber: 1,
          supersedesVersionId: null,
          skillAreaId: 3,
          skillCode: "Reading",
          groupKey: "RDG-DETAIL",
          groupName: "Specific Detail & Scanning",
          type: "SingleChoice",
          prompt: "When is the deadline to request a class vegetable plot?",
          maxPoints: 1,
          targetCefr: "B1",
          reviewStatus: "Approved",
          eligibilityStatus: defaultEligibility,
          originKind: "AI",
          contentJobId: 501,
          sourceDocumentName: "Hope_Reading_Notices_Pack.pdf",
          sourceSegmentSnippet:
            "submit the short registration form to Ms. Lan by Thursday at 4:00 PM.",
          primaryObjectiveId: 302,
          primaryObjectiveCode: "RDG-DETAIL",
          primaryObjectiveName: "Specific Detail & Scanning",
          secondaryObjectiveIds: [],
          topicIds: [1],
          topicNames: ["School & Campus Life"],
          options: [
            {
              id: 5121,
              optionKey: "A",
              content: "Thursday at 4:00 PM",
              displayOrder: 1,
              isCorrect: true,
            },
            {
              id: 5122,
              optionKey: "B",
              content: "Saturday at 7:30 AM",
              displayOrder: 2,
              isCorrect: false,
            },
            {
              id: 5123,
              optionKey: "C",
              content: "Saturday at 9:00 AM",
              displayOrder: 3,
              isCorrect: false,
            },
            {
              id: 5124,
              optionKey: "D",
              content: "Friday at 12:00 PM",
              displayOrder: 4,
              isCorrect: false,
            },
          ],
          explanation: {
            rationale:
              "The final sentence specifies that plot reservation forms must be submitted to Ms. Lan by Thursday at 4:00 PM.",
            evidenceQuote:
              "submit the short registration form to Ms. Lan by Thursday at 4:00 PM.",
            commonMistakeNote:
              "7:30 AM Saturday is the workshop start time, not the registration deadline.",
          },
          contentHash: "sha256:5891cc44de81",
          sealedAt: "2026-10-27T10:00:00Z",
          createdByUserId: 2,
          createdByName: "Coordinator Linh",
          reviewedByUserId: 2,
          reviewedByName: "Coordinator Linh",
          reviewNotes: null,
          updatedAt: "2026-10-27T10:00:00Z",
          linterIssues: [],
        },
      ],
      contentHash: "sha256:set-7721a904f1",
      sealedAt: "2026-10-27T10:00:00Z",
      createdByUserId: 2,
      createdByName: "Coordinator Linh",
      reviewedByUserId: 2,
      reviewedByName: "Coordinator Linh",
      reviewNotes: "Sealed stimulus + 2 member questions together.",
      updatedAt: "2026-10-27T10:00:00Z",
      linterIssues: [],
    },
    {
      id: bankId * 100 + 52,
      questionSetId: bankId * 100 + 52,
      bankId,
      bankType,
      versionNumber: 1,
      supersedesVersionId: null,
      title: "Study Center Audio Announcement: Room Change (2 Questions)",
      skillAreaId: 1,
      skillCode: "Listening",
      groupKey: "LIS-DETAIL",
      groupName: "Specific Information & Appointments",
      targetCefr: "A2",
      reviewStatus: "InReview",
      eligibilityStatus: bankType === "Placement" ? "Pilot" : "Unvalidated",
      originKind: "Manual",
      contentJobId: null,
      sourceDocumentName: null,
      sourceSegmentSnippet: null,
      primaryObjectiveId: 402,
      primaryObjectiveCode: "LIS-DETAIL",
      primaryObjectiveName: "Specific Information & Appointments",
      topicIds: [1],
      topicNames: ["School & Campus Life"],
      stimulus: {
        id: bankId * 100 + 401,
        stimulusId: 401,
        versionNumber: 1,
        kind: "Listening",
        title: "Audio Track: Evening Speaking Club Room Update",
        text: null,
        wordCount: null,
        audioUrl: null,
        audioStorageKey: "catalog/audio/speaking-club-room-update-v1.mp3",
        transcript:
          "Good afternoon, everyone. This is a quick reminder for students attending the A2 Speaking Club this evening. Because Room 204 is being repainted today, our 5:15 PM session will move to the Media Lab on the third floor, right next to the main library. Please bring your conversation worksheet from Tuesday's class.",
        durationSeconds: 38,
        allowedPlays: bankType === "Placement" ? 2 : 0,
        targetCefr: "A2",
        reviewStatus: "InReview",
        sourceSegmentRef: "Studio recording #14",
      },
      questions: [
        {
          id: bankId * 100 + 521,
          questionId: bankId * 100 + 521,
          bankId,
          bankType,
          versionNumber: 1,
          supersedesVersionId: null,
          skillAreaId: 1,
          skillCode: "Listening",
          groupKey: "LIS-DETAIL",
          groupName: "Specific Information & Appointments",
          type: "SingleChoice",
          prompt: "Where will the Speaking Club meet this evening?",
          maxPoints: 1,
          targetCefr: "A2",
          reviewStatus: "InReview",
          eligibilityStatus: bankType === "Placement" ? "Pilot" : "Unvalidated",
          originKind: "Manual",
          contentJobId: null,
          sourceDocumentName: null,
          sourceSegmentSnippet: null,
          primaryObjectiveId: 402,
          primaryObjectiveCode: "LIS-DETAIL",
          primaryObjectiveName: "Specific Information & Appointments",
          secondaryObjectiveIds: [],
          topicIds: [1],
          topicNames: ["School & Campus Life"],
          options: [
            {
              id: 5211,
              optionKey: "A",
              content: "In Room 204 on the second floor",
              displayOrder: 1,
              isCorrect: false,
            },
            {
              id: 5212,
              optionKey: "B",
              content: "In the Media Lab next to the main library",
              displayOrder: 2,
              isCorrect: true,
            },
            {
              id: 5213,
              optionKey: "C",
              content: "In the ground-floor cafeteria",
              displayOrder: 3,
              isCorrect: false,
            },
          ],
          explanation: {
            rationale:
              "The speaker explains that Room 204 is being repainted, so the session will move to the Media Lab on the third floor next to the library.",
            evidenceQuote:
              "our 5:15 PM session will move to the Media Lab on the third floor",
            commonMistakeNote:
              "Room 204 is mentioned first, which can trap listeners who do not wait for the room change.",
          },
          contentHash: "sha256:9012fe31ab",
          sealedAt: "2026-10-28T15:00:00Z",
          createdByUserId: 2,
          createdByName: "Coordinator Linh",
          reviewedByUserId: null,
          reviewedByName: null,
          reviewNotes: null,
          updatedAt: "2026-10-28T15:00:00Z",
          linterIssues: [],
        },
        {
          id: bankId * 100 + 522,
          questionId: bankId * 100 + 522,
          bankId,
          bankType,
          versionNumber: 1,
          supersedesVersionId: null,
          skillAreaId: 1,
          skillCode: "Listening",
          groupKey: "LIS-DETAIL",
          groupName: "Specific Information & Appointments",
          type: "SingleChoice",
          prompt: "What should students bring to the session?",
          maxPoints: 1,
          targetCefr: "A2",
          reviewStatus: "InReview",
          eligibilityStatus: bankType === "Placement" ? "Pilot" : "Unvalidated",
          originKind: "Manual",
          contentJobId: null,
          sourceDocumentName: null,
          sourceSegmentSnippet: null,
          primaryObjectiveId: 402,
          primaryObjectiveCode: "LIS-DETAIL",
          primaryObjectiveName: "Specific Information & Appointments",
          secondaryObjectiveIds: [],
          topicIds: [1],
          topicNames: ["School & Campus Life"],
          options: [
            {
              id: 5221,
              optionKey: "A",
              content: "Their conversation worksheet from Tuesday",
              displayOrder: 1,
              isCorrect: true,
            },
            {
              id: 5222,
              optionKey: "B",
              content: "A headset for the computer lab",
              displayOrder: 2,
              isCorrect: false,
            },
            {
              id: 5223,
              optionKey: "C",
              content: "A signed permission slip",
              displayOrder: 3,
              isCorrect: false,
            },
          ],
          explanation: {
            rationale:
              "At the end of the announcement, the speaker asks students to bring their conversation worksheet from Tuesday's class.",
            evidenceQuote:
              "Please bring your conversation worksheet from Tuesday's class.",
            commonMistakeNote: null,
          },
          contentHash: "sha256:9012fe31ac",
          sealedAt: "2026-10-28T15:00:00Z",
          createdByUserId: 2,
          createdByName: "Coordinator Linh",
          reviewedByUserId: null,
          reviewedByName: null,
          reviewNotes: null,
          updatedAt: "2026-10-28T15:00:00Z",
          linterIssues: [],
        },
      ],
      contentHash: "sha256:set-8841c029d4",
      sealedAt: "2026-10-28T15:00:00Z",
      createdByUserId: 2,
      createdByName: "Coordinator Linh",
      reviewedByUserId: null,
      reviewedByName: null,
      reviewNotes: null,
      updatedAt: "2026-10-28T15:00:00Z",
      linterIssues: [],
    },
  ];
}

export function buildInitialCatalogEntries(
  bankType: CatalogBankType,
): CatalogEntryDto[] {
  const questions = createInitialQuestions(bankType);
  const sets = createInitialQuestionSets(bankType);

  return [
    ...questions.map(
      (item): CatalogEntryDto => ({
        entryKind: "question",
        id: `q-${item.id}`,
        item,
      }),
    ),
    ...sets.map(
      (set): CatalogEntryDto => ({
        entryKind: "questionSet",
        id: `set-${set.id}`,
        set,
      }),
    ),
  ];
}

function emptyCefrRecord(): Record<CefrBand, number> {
  return {
    PreA1: 0,
    A1: 0,
    A2: 0,
    B1: 0,
    B2: 0,
    C1: 0,
    C2: 0,
  };
}

export function computeTaxonomySummaryFromEntries(
  bankType: CatalogBankType,
  entries: CatalogEntryDto[],
): CatalogTaxonomySummaryDto {
  const archivedCount = entries
    .filter(
      (e) =>
        (e.entryKind === "question"
          ? e.item.reviewStatus
          : e.set.reviewStatus) === "Retired",
    )
    .reduce(
      (n, e) => n + (e.entryKind === "question" ? 1 : e.set.questions.length),
      0,
    );
  entries = entries.filter(
    (e) =>
      (e.entryKind === "question"
        ? e.item.reviewStatus
        : e.set.reviewStatus) !== "Retired",
  );

  const bankId = bankType === "Practice" ? 10 : 20;
  const bankName =
    bankType === "Practice"
      ? "HELIX Self-Study & Adaptive Practice Bank"
      : "HELIX Protected Placement Reference Bank";

  const groupDefinitions: Array<{
    skillCode: CatalogSkillCode;
    skillAreaId: number;
    axisKind: CatalogSkillAxisKind;
    groupKey: string;
    code: string;
    name: string;
    description: string;
    objectiveId: number | null;
    topicId: number | null;
  }> = [
    // Grammar -> by grammar objective cluster
    {
      skillCode: "Grammar",
      skillAreaId: 6,
      axisKind: "objectiveCluster",
      groupKey: "GRM-TENSE",
      code: "GRM-TENSE",
      name: "Tenses & Aspect",
      description:
        "Present, past, future and aspectual distinctions in context.",
      objectiveId: 101,
      topicId: null,
    },
    {
      skillCode: "Grammar",
      skillAreaId: 6,
      axisKind: "objectiveCluster",
      groupKey: "GRM-COND",
      code: "GRM-COND",
      name: "Conditionals & Wishes",
      description:
        "Real, hypothetical and counterfactual conditional structures.",
      objectiveId: 102,
      topicId: null,
    },
    {
      skillCode: "Grammar",
      skillAreaId: 6,
      axisKind: "objectiveCluster",
      groupKey: "GRM-MODAL",
      code: "GRM-MODAL",
      name: "Modals & Obligation",
      description: "Ability, permission, obligation and degrees of certainty.",
      objectiveId: 103,
      topicId: null,
    },
    {
      skillCode: "Grammar",
      skillAreaId: 6,
      axisKind: "objectiveCluster",
      groupKey: "GRM-CLAUSE",
      code: "GRM-CLAUSE",
      name: "Relative & Subordinate Clauses",
      description: "Defining/non-defining relative clauses and connectors.",
      objectiveId: 104,
      topicId: null,
    },
    // Vocabulary -> by topic
    ...SEED_CONTENT_TOPICS.map((topic) => ({
      skillCode: "Vocabulary" as const,
      skillAreaId: 7,
      axisKind: "topic" as const,
      groupKey: topic.code,
      code: topic.code,
      name: topic.name,
      description: topic.description ?? "",
      objectiveId: 201,
      topicId: topic.id,
    })),
    // Reading -> by subskill
    {
      skillCode: "Reading",
      skillAreaId: 3,
      axisKind: "subskill",
      groupKey: "RDG-MAIN",
      code: "RDG-MAIN",
      name: "Main Idea & Global Purpose",
      description:
        "Identify primary purpose, thesis and overall message of a passage.",
      objectiveId: 301,
      topicId: null,
    },
    {
      skillCode: "Reading",
      skillAreaId: 3,
      axisKind: "subskill",
      groupKey: "RDG-DETAIL",
      code: "RDG-DETAIL",
      name: "Specific Detail & Scanning",
      description:
        "Locate dates, schedules, requirements and factual details in notices.",
      objectiveId: 302,
      topicId: null,
    },
    {
      skillCode: "Reading",
      skillAreaId: 3,
      axisKind: "subskill",
      groupKey: "RDG-INFER",
      code: "RDG-INFER",
      name: "Inference & Writer Attitude",
      description: "Deduce implied meaning, tone and logical conclusions.",
      objectiveId: 303,
      topicId: null,
    },
    // Listening -> by subskill
    {
      skillCode: "Listening",
      skillAreaId: 1,
      axisKind: "subskill",
      groupKey: "LIS-MAIN",
      code: "LIS-MAIN",
      name: "Main Idea & Gist",
      description:
        "Understand the general topic of an announcement or conversation.",
      objectiveId: 401,
      topicId: null,
    },
    {
      skillCode: "Listening",
      skillAreaId: 1,
      axisKind: "subskill",
      groupKey: "LIS-DETAIL",
      code: "LIS-DETAIL",
      name: "Specific Information & Appointments",
      description:
        "Identify times, locations, changes and key numbers in spoken dialogues.",
      objectiveId: 402,
      topicId: null,
    },
    {
      skillCode: "Listening",
      skillAreaId: 1,
      axisKind: "subskill",
      groupKey: "LIS-INTENT",
      code: "LIS-INTENT",
      name: "Speaker Intent & Next Action",
      description:
        "Recognize speaker agreement, hesitation and planned follow-up.",
      objectiveId: 403,
      topicId: null,
    },
  ];

  const coreBands: CefrBand[] = ["A1", "A2", "B1", "B2"];

  const skills: SkillTreeBranchDto[] = CATALOG_SKILL_META.map((meta) => {
    const groupsForSkill = groupDefinitions
      .filter((def) => def.skillCode === meta.skillCode)
      .map((def): SkillGroupSummaryDto => {
        const matching = entries.filter((entry) => {
          const code =
            entry.entryKind === "question"
              ? entry.item.skillCode
              : entry.set.skillCode;
          const gKey =
            entry.entryKind === "question"
              ? entry.item.groupKey
              : entry.set.groupKey;
          return (
            code === meta.skillCode &&
            (entry.entryKind === "questionSet"
              ? entry.set.questions.some((q) => q.groupKey === def.groupKey)
              : gKey === def.groupKey)
          );
        });

        const cefrCounts = emptyCefrRecord();
        const approvedCefrCounts = emptyCefrRecord();
        let totalCount = 0;
        let approvedCount = 0;
        let eligibleCount = 0;
        let pilotCount = 0;
        const inReviewCount = 0;
        let draftCount = 0;
        const needsChangesCount = 0;
        let stimulusSetCount = 0;

        for (const entry of matching) {
          if (entry.entryKind === "question") {
            totalCount += 1;
            if (entry.item.targetCefr) cefrCounts[entry.item.targetCefr] += 1;
            if (catalogApprovalStatus(entry.item.reviewStatus) === "Approved") {
              approvedCount += 1;
              if (entry.item.targetCefr)
                approvedCefrCounts[entry.item.targetCefr] += 1;
              if (entry.item.eligibilityStatus === "Eligible")
                eligibleCount += 1;
              else if (entry.item.eligibilityStatus === "Pilot")
                pilotCount += 1;
            } else draftCount += 1;
          } else {
            stimulusSetCount += 1;
            const groupQuestions = entry.set.questions.filter(
              (q) => q.groupKey === def.groupKey,
            );
            const qCount = groupQuestions.length;
            totalCount += qCount;
            for (const q of groupQuestions)
              if (q.targetCefr) cefrCounts[q.targetCefr] += 1;
            if (catalogApprovalStatus(entry.set.reviewStatus) === "Approved") {
              approvedCount += qCount;
              for (const q of groupQuestions)
                if (q.targetCefr) approvedCefrCounts[q.targetCefr] += 1;
              if (entry.set.eligibilityStatus === "Eligible")
                eligibleCount += qCount;
              else if (entry.set.eligibilityStatus === "Pilot")
                pilotCount += qCount;
            } else draftCount += qCount;
          }
        }

        const missingCefrBands = coreBands.filter(
          (band) => approvedCefrCounts[band] === 0,
        );
        const readinessStatus =
          approvedCount >= 5
            ? "ready"
            : approvedCount > 0
              ? "lowCoverage"
              : "empty";

        return {
          id: `${meta.skillCode}:${def.groupKey}`,
          groupKey: def.groupKey,
          skillAreaId: meta.skillAreaId,
          skillCode: meta.skillCode,
          axisKind: def.axisKind,
          code: def.code,
          name: def.name,
          description: def.description,
          objectiveId: def.objectiveId,
          topicId: def.topicId,
          totalCount,
          approvedCount,
          eligibleCount,
          pilotCount,
          inReviewCount,
          draftCount,
          needsChangesCount,
          stimulusSetCount,
          cefrCounts,
          approvedCefrCounts,
          readinessStatus,
          missingCefrBands,
        };
      });

    const totalCount = groupsForSkill.reduce((sum, g) => sum + g.totalCount, 0);
    const approvedCount = groupsForSkill.reduce(
      (sum, g) => sum + g.approvedCount,
      0,
    );
    const needsReviewCount = groupsForSkill.reduce(
      (sum, g) => sum + g.inReviewCount + g.draftCount + g.needsChangesCount,
      0,
    );

    return {
      skillAreaId: meta.skillAreaId,
      skillCode: meta.skillCode,
      skillName: meta.skillName,
      axisKind: meta.axisKind,
      itemFormat: meta.itemFormat,
      stimulusSetCount: new Set(
        entries
          .filter(
            (entry) =>
              entry.entryKind === "questionSet" &&
              entry.set.skillCode === meta.skillCode,
          )
          .map((entry) => entry.id),
      ).size,
      totalCount,
      approvedCount,
      needsReviewCount,
      groups: groupsForSkill,
    };
  });

  let totalItems = 0;
  let approvedCount = 0;
  let eligibleCount = 0;
  let pilotCount = 0;
  const cefrCounts = emptyCefrRecord();
  const approvedCefrCounts = emptyCefrRecord();
  const inReviewCount = 0;
  let draftCount = 0;
  const needsChangesCount = 0;
  let uncategorizedCount = 0;

  for (const entry of entries) {
    const status =
      entry.entryKind === "question"
        ? entry.item.reviewStatus
        : entry.set.reviewStatus;
    const weight =
      entry.entryKind === "question"
        ? 1
        : Math.max(1, entry.set.questions.length);
    const hasTaxonomy =
      entry.entryKind === "question"
        ? Boolean(
            entry.item.primaryObjectiveId && entry.item.topicIds.length > 0,
          )
        : Boolean(
            entry.set.primaryObjectiveId && entry.set.topicIds.length > 0,
          );

    const questions =
      entry.entryKind === "question" ? [entry.item] : entry.set.questions;
    const record = entry.entryKind === "question" ? entry.item : entry.set;
    for (const question of questions) {
      if (question.targetCefr) cefrCounts[question.targetCefr] += 1;
      if (catalogApprovalStatus(status) === "Approved") {
        if (question.targetCefr) approvedCefrCounts[question.targetCefr] += 1;
        if (record.eligibilityStatus === "Eligible") eligibleCount += 1;
        else if (record.eligibilityStatus === "Pilot") pilotCount += 1;
      }
    }
    totalItems += weight;
    if (entry.entryKind === "questionSet")
      uncategorizedCount += entry.set.questions.filter(
        (q) => !q.primaryObjectiveId || !q.topicIds.length || !q.targetCefr,
      ).length;
    else if (!hasTaxonomy || !entry.item.targetCefr)
      uncategorizedCount += weight;
    if (catalogApprovalStatus(status) === "Approved") approvedCount += weight;
    else draftCount += weight;
  }

  return {
    archivedCount,
    bankId,
    bankType,
    bankName,
    protectedPurpose: bankType === "Placement" ? "Placement" : "None",
    totalItems,
    stimulusSetCount: new Set(
      entries
        .filter((entry) => entry.entryKind === "questionSet")
        .map((entry) => entry.id),
    ).size,
    cefrCounts,
    approvedCefrCounts,
    eligibleCount,
    pilotCount,
    approvedCount,
    inReviewCount,
    draftCount,
    needsChangesCount,
    uncategorizedCount,
    studentVisibilityReady: approvedCount >= 4,
    skills,
    objectives: SEED_LEARNING_OBJECTIVES,
    topics: SEED_CONTENT_TOPICS,
  };
}

export function buildSampleAiIngestionJob(
  bankType: CatalogBankType,
  fileName = "Hope_Integrated_Curriculum_Unit4.pdf",
): ContentJobDto {
  return {
    id: 704,
    bankType,
    jobType: "DocumentAiGeneration",
    status: "Review",
    sourceDocumentId: 312,
    sourceFileName: fileName,
    sourceFileSizeBytes: 1_845_200,
    extractionSummary:
      "Scanned 12 pages across 4 sections. Detected Grammar rules (Tenses & Conditionals), Vocabulary lists (Travel & Digital Life), and 1 Reading announcement passage.",
    requestedCefrBands: ["A2", "B1", "B2"],
    requestedSkills: ["Grammar", "Vocabulary", "Reading"],
    totalProposals: 4,
    cleanProposalsCount: 3,
    warningProposalsCount: 1,
    detectedGroupsCount: 3,
    createdAt: "2026-10-30T08:30:00Z",
    completedAt: "2026-10-30T08:31:15Z",
    proposals: [
      {
        proposalId: "prop-1",
        entryKind: "question",
        selected: true,
        disposition: "pending",
        suggestedSkillCode: "Grammar",
        suggestedSkillAreaId: 6,
        suggestedGroupKey: "GRM-TENSE",
        suggestedGroupName: "Tenses & Aspect",
        suggestedObjectiveId: 101,
        suggestedObjectiveCode: "GRM-TENSE",
        suggestedObjectiveName: "Tenses & Aspect",
        suggestedTopicIds: [1],
        suggestedTopicNames: ["School & Campus Life"],
        suggestedCefr: "A2",
        confidencePercent: 94,
        sourcePageOrSection: "Page 2 · Section 1.2 (Present & Past Habits)",
        sourceExcerpt:
          "Use Present Continuous with 'currently' or 'this week' for temporary projects around the present time.",
        questionDraft: {
          bankType,
          skillAreaId: 6,
          skillCode: "Grammar",
          groupKey: "GRM-TENSE",
          type: "SingleChoice",
          prompt:
            "Normally our class meets in Room 102, but this week we ___ in the Science Lab for our poster presentations.",
          maxPoints: 1,
          targetCefr: "A2",
          primaryObjectiveId: 101,
          secondaryObjectiveIds: [1011],
          topicIds: [1],
          options: [
            {
              optionKey: "A",
              content: "meet",
              displayOrder: 1,
              isCorrect: false,
            },
            {
              optionKey: "B",
              content: "are meeting",
              displayOrder: 2,
              isCorrect: true,
            },
            {
              optionKey: "C",
              content: "met",
              displayOrder: 3,
              isCorrect: false,
            },
            {
              optionKey: "D",
              content: "have met",
              displayOrder: 4,
              isCorrect: false,
            },
          ],
          explanation: {
            rationale:
              "'Normally... meets' contrasts a routine with a temporary arrangement ('this week'), which takes Present Continuous ('are meeting').",
            evidenceQuote: "Normally our class meets... but this week",
            commonMistakeNote:
              "Learners may copy 'meets' from the first clause without noticing the contrast marker 'but this week'.",
          },
          originKind: "AI",
          contentJobId: 704,
          sourceDocumentName: fileName,
          sourceSegmentSnippet:
            "Page 2 · Section 1.2: Contrast habitual Present Simple with temporary Present Continuous.",
        },
        linterIssues: [],
      },
      {
        proposalId: "prop-2",
        entryKind: "question",
        selected: true,
        disposition: "pending",
        suggestedSkillCode: "Vocabulary",
        suggestedSkillAreaId: 7,
        suggestedGroupKey: "TOP-TRAVEL",
        suggestedGroupName: "Travel & Cultural Exchange",
        suggestedObjectiveId: 201,
        suggestedObjectiveCode: "VOC-MEANING",
        suggestedObjectiveName: "Contextual Word Meaning & Usage",
        suggestedTopicIds: [3],
        suggestedTopicNames: ["Travel & Cultural Exchange"],
        suggestedCefr: "B1",
        confidencePercent: 89,
        sourcePageOrSection: "Page 5 · Section 2.4 (Field Trip Vocabulary)",
        sourceExcerpt:
          "An itinerary lists the scheduled stops, departure times and activities for a study trip.",
        questionDraft: {
          bankType,
          skillAreaId: 7,
          skillCode: "Vocabulary",
          groupKey: "TOP-TRAVEL",
          type: "SingleChoice",
          prompt:
            "The coordinator emailed the full ___ for Sunday's museum visit so students know when the bus departs from each stop.",
          maxPoints: 1,
          targetCefr: "B1",
          primaryObjectiveId: 201,
          secondaryObjectiveIds: [],
          topicIds: [3, 1],
          options: [
            {
              optionKey: "A",
              content: "itinerary",
              displayOrder: 1,
              isCorrect: true,
            },
            {
              optionKey: "B",
              content: "ingredient",
              displayOrder: 2,
              isCorrect: false,
            },
            {
              optionKey: "C",
              content: "certificate",
              displayOrder: 3,
              isCorrect: false,
            },
            {
              optionKey: "D",
              content: "allowance",
              displayOrder: 4,
              isCorrect: false,
            },
          ],
          explanation: {
            rationale:
              "An 'itinerary' is a detailed plan or schedule for a journey, including stops and departure times.",
            evidenceQuote:
              "so students know when the bus departs from each stop",
            commonMistakeNote: null,
          },
          originKind: "AI",
          contentJobId: 704,
          sourceDocumentName: fileName,
          sourceSegmentSnippet:
            "Page 5 · Section 2.4: An itinerary lists the scheduled stops and departure times.",
        },
        linterIssues: [],
      },
      {
        proposalId: "prop-3",
        entryKind: "question",
        selected: true,
        disposition: "pending",
        suggestedSkillCode: "Vocabulary",
        suggestedSkillAreaId: 7,
        suggestedGroupKey: "TOP-TECH",
        suggestedGroupName: "Digital Life & Technology",
        suggestedObjectiveId: 202,
        suggestedObjectiveCode: "VOC-COLLOC",
        suggestedObjectiveName: "Collocations & Phrasal Verbs",
        suggestedTopicIds: [4],
        suggestedTopicNames: ["Digital Life & Technology"],
        suggestedCefr: "B1",
        confidencePercent: 76,
        sourcePageOrSection: "Page 7 · Section 3.1 (Account Security)",
        sourceExcerpt:
          "Students should back up their project files before updating their laptop operating system.",
        questionDraft: {
          bankType,
          skillAreaId: 7,
          skillCode: "Vocabulary",
          groupKey: "TOP-TECH",
          type: "SingleChoice",
          prompt:
            "Remember to ___ your essay draft to the cloud folder before restarting the computer.",
          maxPoints: 1,
          targetCefr: "B1",
          primaryObjectiveId: 202,
          secondaryObjectiveIds: [],
          topicIds: [4],
          options: [
            {
              optionKey: "A",
              content:
                "back up carefully so no data is lost during the system restart",
              displayOrder: 1,
              isCorrect: true,
            },
            {
              optionKey: "B",
              content: "turn down",
              displayOrder: 2,
              isCorrect: false,
            },
            {
              optionKey: "C",
              content: "give away",
              displayOrder: 3,
              isCorrect: false,
            },
            {
              optionKey: "D",
              content: "look after",
              displayOrder: 4,
              isCorrect: false,
            },
          ],
          explanation: {
            rationale:
              "'Back up' is the phrasal verb meaning to make a spare copy of digital files.",
            evidenceQuote: "essay draft to the cloud folder before restarting",
            commonMistakeNote: null,
          },
          originKind: "AI",
          contentJobId: 704,
          sourceDocumentName: fileName,
          sourceSegmentSnippet:
            "Page 7 · Section 3.1: Students should back up their project files.",
        },
        linterIssues: [
          {
            code: "OPTION_LENGTH_IMBALANCE",
            severity: "warning",
            field: "options",
            i18nKey: "assessments:catalog.linter.optionLengthImbalance",
          },
        ],
      },
      {
        proposalId: "prop-4",
        entryKind: "questionSet",
        selected: true,
        disposition: "pending",
        suggestedSkillCode: "Reading",
        suggestedSkillAreaId: 3,
        suggestedGroupKey: "RDG-DETAIL",
        suggestedGroupName: "Specific Detail & Scanning",
        suggestedObjectiveId: 302,
        suggestedObjectiveCode: "RDG-DETAIL",
        suggestedObjectiveName: "Specific Detail & Scanning",
        suggestedTopicIds: [1, 5],
        suggestedTopicNames: [
          "School & Campus Life",
          "Work & Career Readiness",
        ],
        suggestedCefr: "B1",
        confidencePercent: 92,
        sourcePageOrSection: "Page 10 · Section 4 (Career Fair Announcement)",
        sourceExcerpt:
          "Annual FPT-Hope Career Orientation Day will take place on Friday, December 4 in Hall C from 1:30 PM to 4:30 PM.",
        setDraft: {
          bankType,
          title: "FPT–Hope Career Orientation Day Notice (2 Questions)",
          skillAreaId: 3,
          skillCode: "Reading",
          groupKey: "RDG-DETAIL",
          targetCefr: "B1",
          primaryObjectiveId: 302,
          topicIds: [1, 5],
          stimulus: {
            kind: "Reading",
            title: "Announcement: Annual Career Orientation Day",
            text: "The Annual FPT–Hope Career Orientation Day will take place on Friday, December 4 in Hall C from 1:30 PM to 4:30 PM. Final-year students can join 15-minute mock interview sessions with guest mentors from local technology and hospitality companies. To book an interview slot, upload your one-page resume to the Student Career Portal before Tuesday noon.",
            audioStorageKey: null,
            transcript: null,
            durationSeconds: null,
            allowedPlays: 0,
          },
          questions: [
            {
              bankType,
              skillAreaId: 3,
              skillCode: "Reading",
              groupKey: "RDG-DETAIL",
              type: "SingleChoice",
              prompt:
                "How long is each mock interview session with a guest mentor?",
              maxPoints: 1,
              targetCefr: "B1",
              primaryObjectiveId: 302,
              secondaryObjectiveIds: [],
              topicIds: [5],
              options: [
                {
                  optionKey: "A",
                  content: "15 minutes",
                  displayOrder: 1,
                  isCorrect: true,
                },
                {
                  optionKey: "B",
                  content: "30 minutes",
                  displayOrder: 2,
                  isCorrect: false,
                },
                {
                  optionKey: "C",
                  content: "3 hours",
                  displayOrder: 3,
                  isCorrect: false,
                },
              ],
              explanation: {
                rationale:
                  "The passage states that students can join 15-minute mock interview sessions.",
                evidenceQuote: "join 15-minute mock interview sessions",
              },
            },
            {
              bankType,
              skillAreaId: 3,
              skillCode: "Reading",
              groupKey: "RDG-DETAIL",
              type: "SingleChoice",
              prompt:
                "What must students do before Tuesday at 12:00 PM to reserve an interview slot?",
              maxPoints: 1,
              targetCefr: "B1",
              primaryObjectiveId: 302,
              secondaryObjectiveIds: [],
              topicIds: [5],
              options: [
                {
                  optionKey: "A",
                  content:
                    "Upload a one-page resume to the Student Career Portal",
                  displayOrder: 1,
                  isCorrect: true,
                },
                {
                  optionKey: "B",
                  content:
                    "Visit Hall C in person to sign the attendance sheet",
                  displayOrder: 2,
                  isCorrect: false,
                },
                {
                  optionKey: "C",
                  content: "Email the hospitality company directly",
                  displayOrder: 3,
                  isCorrect: false,
                },
              ],
              explanation: {
                rationale:
                  "To book an interview slot, students must upload their one-page resume to the Student Career Portal before Tuesday noon.",
                evidenceQuote:
                  "upload your one-page resume to the Student Career Portal before Tuesday noon.",
              },
            },
          ],
          originKind: "AI",
          contentJobId: 704,
          sourceDocumentName: fileName,
          sourceSegmentSnippet:
            "Page 10 · Section 4: Career Orientation Day notice.",
        },
        linterIssues: [],
      },
    ],
  };
}

export const INITIAL_PLACEMENT_BLUEPRINT: PlacementBlueprintConfigDto = {
  versionNumber: 3,
  updatedAt: "2026-10-28T09:00:00Z",
  updatedByName: "Coordinator Linh",
  isActive: true,
  timeLimitMinutes: 35,
  totalQuestionsTarget: 24,
  evaluatedSkills: ["Grammar", "Vocabulary", "Reading", "Listening"],
  stage1InitialBand: "A2",
  stage1ItemCount: 8,
  stage2ItemCount: 8,
  stage3ItemCount: 8,
  allowPilotItems: true,
  pilotItemsMaxPerAttempt: 2,
  cooldownDaysBeforeRetake: 30,
  minimumEligibleItemsPerSkillCefr: 5,
  referenceOnlyDisclaimer: true,
};

export { ALL_CEFR_BANDS };
