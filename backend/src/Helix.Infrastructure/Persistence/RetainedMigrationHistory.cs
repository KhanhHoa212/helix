namespace Helix.Infrastructure.Persistence;

/// <summary>
/// Historical AI migration sources were intentionally removed. Preserve their real history rows
/// and data; never manufacture empty Migration classes to impersonate the lost source.
/// Only this audited footprint is accepted. Every other unknown migration still fails closed.
/// </summary>
internal static class RetainedMigrationHistory
{
    internal static readonly string[] Ids =
    [
        "20261019091157_AddAiPracticeEntities",
        "20261026163322_AddAiObservability",
        "20261026170628_AddLearningTwinCore",
    ];
    internal const string SchemaGuard = """
        DO $retained$
        BEGIN
          IF to_regclass('public."__EFMigrationsHistory"') IS NULL THEN RETURN; END IF;
          IF NOT EXISTS (SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" IN ('20261019091157_AddAiPracticeEntities','20261026163322_AddAiObservability','20261026170628_AddLearningTwinCore')) THEN RETURN; END IF;
          IF (SELECT count(*) FROM "__EFMigrationsHistory" WHERE "MigrationId" IN ('20261019091157_AddAiPracticeEntities','20261026163322_AddAiObservability','20261026170628_AddLearningTwinCore')) <> 3 THEN
            RAISE EXCEPTION 'DATABASE_RETAINED_HISTORY_INCOMPLETE: this deployment requires the complete audited historical AI footprint';
          END IF;
          IF EXISTS (SELECT 1 FROM (VALUES
            ('ai_invocations','id','bigint'),
            ('ai_invocations','request_id','uuid'),
            ('ai_invocations','student_id','bigint'),
            ('ai_invocations','feature','character varying'),
            ('ai_invocations','provider','character varying'),
            ('ai_invocations','model','character varying'),
            ('ai_invocations','prompt_id','character varying'),
            ('ai_invocations','prompt_version','character varying'),
            ('ai_invocations','input_tokens','integer'),
            ('ai_invocations','output_tokens','integer'),
            ('ai_invocations','latency_ms','integer'),
            ('ai_invocations','cost_usd','numeric'),
            ('ai_invocations','status','character varying'),
            ('ai_invocations','error_code','character varying'),
            ('ai_invocations','cache_hit','boolean'),
            ('ai_invocations','created_at','timestamp with time zone'),
            ('ai_practice_sessions','id','bigint'),
            ('ai_practice_sessions','student_id','bigint'),
            ('ai_practice_sessions','scenario_id','character varying'),
            ('ai_practice_sessions','scenario_title','character varying'),
            ('ai_practice_sessions','ai_role','character varying'),
            ('ai_practice_sessions','cefr_level','character varying'),
            ('ai_practice_sessions','target_skill_name','character varying'),
            ('ai_practice_sessions','status','character varying'),
            ('ai_practice_sessions','completed_at','timestamp with time zone'),
            ('ai_practice_sessions','overall_score','integer'),
            ('ai_practice_sessions','summary_feedback_json','jsonb'),
            ('ai_practice_sessions','created_at','timestamp with time zone'),
            ('ai_practice_sessions','updated_at','timestamp with time zone'),
            ('ai_practice_turns','id','bigint'),
            ('ai_practice_turns','session_id','bigint'),
            ('ai_practice_turns','role','character varying'),
            ('ai_practice_turns','content','text'),
            ('ai_practice_turns','audio_storage_key','character varying'),
            ('ai_practice_turns','feedback_json','jsonb'),
            ('ai_practice_turns','suggested_replies_json','jsonb'),
            ('ai_practice_turns','created_at','timestamp with time zone'),
            ('learning_events','id','bigint'),
            ('learning_events','student_id','bigint'),
            ('learning_events','event_type','character varying'),
            ('learning_events','occurred_at','timestamp with time zone'),
            ('learning_events','source_type','character varying'),
            ('learning_events','source_id','character varying'),
            ('learning_events','skill_key','character varying'),
            ('learning_events','correct','boolean'),
            ('learning_events','score','numeric'),
            ('learning_events','duration_ms','integer'),
            ('learning_events','payload_json','jsonb'),
            ('learning_events','idempotency_key','character varying'),
            ('learning_events','created_at','timestamp with time zone'),
            ('question_calibrations','question_id','bigint'),
            ('question_calibrations','elo_difficulty','numeric'),
            ('question_calibrations','attempts','integer'),
            ('question_calibrations','correct_count','integer'),
            ('question_calibrations','updated_at','timestamp with time zone'),
            ('review_items','id','bigint'),
            ('review_items','student_id','bigint'),
            ('review_items','item_type','character varying'),
            ('review_items','item_ref','character varying'),
            ('review_items','skill_key','character varying'),
            ('review_items','prompt','text'),
            ('review_items','answer','text'),
            ('review_items','explanation','text'),
            ('review_items','source_session_id','bigint'),
            ('review_items','state','character varying'),
            ('review_items','stability','numeric'),
            ('review_items','difficulty','numeric'),
            ('review_items','due_at','timestamp with time zone'),
            ('review_items','last_reviewed_at','timestamp with time zone'),
            ('review_items','reps','integer'),
            ('review_items','lapses','integer'),
            ('review_items','created_at','timestamp with time zone'),
            ('review_items','updated_at','timestamp with time zone'),
            ('review_logs','id','bigint'),
            ('review_logs','review_item_id','bigint'),
            ('review_logs','student_id','bigint'),
            ('review_logs','rating','smallint'),
            ('review_logs','reviewed_at','timestamp with time zone'),
            ('review_logs','scheduled_days','integer'),
            ('review_logs','elapsed_days','integer'),
            ('review_logs','stability_before','numeric'),
            ('review_logs','stability_after','numeric'),
            ('review_logs','difficulty_before','numeric'),
            ('review_logs','difficulty_after','numeric'),
            ('review_logs','retrievability','numeric'),
            ('review_logs','source','character varying'),
            ('review_logs','created_at','timestamp with time zone'),
            ('student_ai_memories','Id','bigint'),
            ('student_ai_memories','StudentId','bigint'),
            ('student_ai_memories','EffectiveCefrLevel','character varying'),
            ('student_ai_memories','EffectiveCourseLevel','integer'),
            ('student_ai_memories','CoreProfileJson','jsonb'),
            ('student_ai_memories','SkillMasteryJson','jsonb'),
            ('student_ai_memories','LearningMemoryJson','jsonb'),
            ('student_ai_memories','CreatedAt','timestamp with time zone'),
            ('student_ai_memories','UpdatedAt','timestamp with time zone'),
            ('student_skill_states','id','bigint'),
            ('student_skill_states','student_id','bigint'),
            ('student_skill_states','skill_key','character varying'),
            ('student_skill_states','skill_area_id','integer'),
            ('student_skill_states','grammar_tag','character varying'),
            ('student_skill_states','cefr_level','character varying'),
            ('student_skill_states','mastery_prob','numeric'),
            ('student_skill_states','confidence','numeric'),
            ('student_skill_states','elo_rating','numeric'),
            ('student_skill_states','attempts','integer'),
            ('student_skill_states','correct_count','integer'),
            ('student_skill_states','streak','integer'),
            ('student_skill_states','last_evidence_at','timestamp with time zone'),
            ('student_skill_states','next_review_at','timestamp with time zone'),
            ('student_skill_states','created_at','timestamp with time zone'),
            ('student_skill_states','updated_at','timestamp with time zone')
          ) AS r(table_name,column_name,data_type)
          LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name
          WHERE c.column_name IS NULL OR c.data_type<>r.data_type) THEN
            RAISE EXCEPTION 'DATABASE_RETAINED_SCHEMA_MISMATCH: preserved AI tables differ from the reviewed compatibility contract';
          END IF;
        END $retained$;
        """;
}
