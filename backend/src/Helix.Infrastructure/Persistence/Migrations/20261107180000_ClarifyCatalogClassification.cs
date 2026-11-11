using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Helix.Infrastructure.Persistence.Migrations;

[DbContext(typeof(ApplicationDbContext))]
[Migration("20261107180000_ClarifyCatalogClassification")]
public sealed class ClarifyCatalogClassification : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE OR REPLACE FUNCTION catalog_validate_question(v question_content_versions) RETURNS void LANGUAGE plpgsql AS $$
        DECLARE n integer; correct integer;
        BEGIN
         SELECT count(*),count(*) FILTER(WHERE is_correct) INTO n,correct FROM question_version_options WHERE question_version_id=v.id;
         IF v.target_cefr IS NULL OR length(trim(v.prompt))=0 OR n<2 OR n>8 OR
            EXISTS(SELECT 1 FROM question_version_options WHERE question_version_id=v.id AND (length(trim(content))=0 OR length(trim(option_key))=0)) OR
            (v.type='SingleChoice' AND correct<>1) OR (v.type='MultipleChoice' AND correct<1) OR v.type NOT IN ('SingleChoice','MultipleChoice') OR
            (SELECT count(*) FROM question_objectives WHERE question_version_id=v.id AND is_primary)<>1 OR
            (NOT EXISTS(SELECT 1 FROM skill_areas skill WHERE skill.skill_area_id=v.skill_area_id AND skill.name='Grammar') AND NOT EXISTS(SELECT 1 FROM question_topics qt JOIN content_topics t ON t.id=qt.topic_id WHERE qt.question_version_id=v.id AND t.is_active)) OR
            NOT EXISTS(SELECT 1 FROM question_objectives qo JOIN learning_objectives o ON o.id=qo.objective_id WHERE qo.question_version_id=v.id AND qo.is_primary AND o.skill_area_id=v.skill_area_id AND o.is_active) OR
            jsonb_typeof(v.explanation_json)<>'object' OR
            NOT EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(v.explanation_json)='object' THEN v.explanation_json ELSE '{}'::jsonb END) e WHERE jsonb_typeof(e.value)='string' AND length(trim(e.value#>>'{}'))>0) OR
            (v.origin_kind IN ('AI','Import') AND v.content_job_id IS NULL) THEN
           RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: check skill, objective, topic, level, answer key, explanation and provenance';
         END IF;
         IF NOT EXISTS(SELECT 1 FROM catalog_banks cb JOIN question_banks b ON b.bank_id=cb.bank_id JOIN question_families f ON f.id=v.family_id
            WHERE cb.bank_id=v.bank_id AND cb.status='Active' AND ((b.type='placement' AND f.protected_purpose='Placement') OR (b.type='practice' AND f.protected_purpose='None'))) THEN
           RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: catalog and protected purpose must match';
         END IF;
         IF v.stimulus_version_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM content_stimulus_versions sv JOIN content_stimuli s ON s.id=sv.stimulus_id
            WHERE sv.id=v.stimulus_version_id AND s.bank_id=v.bank_id AND s.kind=sv.kind AND s.status IN ('Draft','Active')) THEN
           RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: stimulus must belong to the same catalog';
         END IF;
        END $$;
        CREATE OR REPLACE FUNCTION catalog_set_is_eligible(set_id bigint,pilot boolean DEFAULT false,pinned boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE AS $$
         SELECT EXISTS(SELECT 1 FROM question_set_versions s JOIN catalog_banks cb ON cb.bank_id=s.bank_id JOIN question_banks b ON b.bank_id=s.bank_id
          WHERE s.id=set_id AND cb.status='Active' AND b.type IN ('placement','practice') AND s.review_status='Approved' AND (s.is_current_for_selection OR pinned)
          AND (s.eligibility_status='Eligible' OR (pilot AND b.type='placement' AND s.eligibility_status='Pilot'))
          AND EXISTS(SELECT 1 FROM question_set_items WHERE set_version_id=s.id)
          AND NOT EXISTS(SELECT 1 FROM question_set_items i JOIN question_content_versions q ON q.id=i.question_version_id JOIN question_families f ON f.id=q.family_id
            WHERE i.set_version_id=s.id AND (q.review_status<>'Approved' OR
              NOT(q.eligibility_status='Eligible' OR (pilot AND b.type='placement' AND q.eligibility_status='Pilot')) OR
              (b.type='placement' AND f.protected_purpose<>'Placement') OR (b.type='practice' AND f.protected_purpose<>'None') OR
              NOT EXISTS(SELECT 1 FROM question_objectives qo JOIN learning_objectives o ON o.id=qo.objective_id WHERE qo.question_version_id=q.id AND qo.is_primary AND o.is_active) OR
              (NOT EXISTS(SELECT 1 FROM skill_areas skill WHERE skill.skill_area_id=q.skill_area_id AND skill.name='Grammar') AND NOT EXISTS(SELECT 1 FROM question_topics qt JOIN content_topics t ON t.id=qt.topic_id WHERE qt.question_version_id=q.id AND t.is_active))))
          AND (s.stimulus_version_id IS NULL OR EXISTS(SELECT 1 FROM content_stimulus_versions sv JOIN content_stimuli st ON st.id=sv.stimulus_id
              WHERE sv.id=s.stimulus_version_id AND sv.sealed_at IS NOT NULL AND st.status IN ('Draft','Active'))))
        $$;
        INSERT INTO learning_objectives(code, skill_area_id, parent_id, label_en, label_vi, is_active, created_at, updated_at)
        SELECT 'GRM-TENSE-PAST-PERF', skill.skill_area_id, parent.id, 'Past perfect and past simple',
        'Quá khứ hoàn thành và quá khứ đơn', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        FROM skill_areas skill JOIN learning_objectives parent ON parent.skill_area_id=skill.skill_area_id AND parent.code='GRM-TENSE'
        WHERE skill.name='Grammar'
        ON CONFLICT (code) DO NOTHING;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        throw new NotSupportedException("Preserve approved Grammar content and taxonomy references. Use a forward repair migration.");
}
