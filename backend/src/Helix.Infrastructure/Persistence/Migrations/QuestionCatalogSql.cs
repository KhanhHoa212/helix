namespace Helix.Infrastructure.Persistence.Migrations;

// SQL for the new, unapplied catalog migrations only. No legacy history is reconstructed.
internal static class QuestionCatalogSql
{
    // This migration is still unapplied. Support the restored 44-source baseline and the
    // audited 47-row shared baseline, retaining the three intentionally removed AI entries.
    internal const string RequireBaseline = """
        DO $baseline$
        BEGIN
          IF EXISTS (SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" NOT IN ('20260908133013_InitialCreate','20260908144633_AddRefreshTokenSecurityFields_AddUserStatusPending','20260912093704_AddSessionMaterialsAndSubmissionIdempotency','20260912094417_EnforceStrictAssignmentDeadlinePolicy','20260912095023_AddSessionOverlapGuard','20260912095654_IdentifySessionOverlapConflict','20260912100953_AddLearningProfile','20260912105814_AssignMentorPerSession','20260912143353_UpdateLearningProfileFields','20260913084900_AddAuditLogs','20260913092844_LimitAssignmentSubmissionFiles','20260913095440_OptimizeAuditLogsIndex','20260913150000_AddClassScheduleSlots','20260914152000_AddExpiredToRefreshTokenRevokedReason','20260915140140_AddAssessments','20260915171245_AddCefrLevelToResults','20260916164625_AddListeningAndStaging','20260921084131_AddUserActivationToken','20260925081127_AddUserAccountLockoutFields','20260925093055_AddUserPasswordResetTokenFields','20260929104857_AddAssignmentExercises','20260929160938_AddStudentImportApproval','20260930020822_AddCancelledImportBatchStatus','20260930023217_AddOutboxEmailJobs','20260930102850_AddAssignmentFileDeletionQueue','20261002054515_AdvanceExerciseAggregateVersions','20261003120546_AddSessionAssignmentLinkAndSessionTitle','20261003122426_AddExerciseTemplatesAndAssetOperationLogs','20261003131006_AddAssignmentIdempotencyAndTemplateProcessingStartedAt','20261003164623_AddMaterialLibraryFolders','20261006090234_AddBulkImportRequests','20261007032758_AddUsersEmailLowerIndex','20261013155411_AddCourseAttendancePolicy','20261016162000_AddUsersTrgmIndexes','20261018094728_AddOutboxEmailClaimLease','20261019091157_AddAiPracticeEntities','20261023153236_AddSessionAndSubmissionNotificationTypes','20261024152833_AddAiPracticeSessions','20261026152936_AddSchoolTimetableConfiguration','20261026163322_AddAiObservability','20261026170628_AddLearningTwinCore','20261028094930_AddMonitoringReports','20261101030000_RequireManualAttendanceConfirmation','20261101135552_AddImportPerRowReview','20261102104116_AddMaterialLifecycle','20261102104803_AddSessionMaterialPlacement','20261102122658_AddAssignmentSchedulingAndAttendanceExports')) THEN
            RAISE EXCEPTION 'DATABASE_BASELINE_MISMATCH: an unreviewed migration is present';
          END IF;
          IF (SELECT count(*) FROM "__EFMigrationsHistory" WHERE "MigrationId" IN ('20260908133013_InitialCreate','20260908144633_AddRefreshTokenSecurityFields_AddUserStatusPending','20260912093704_AddSessionMaterialsAndSubmissionIdempotency','20260912094417_EnforceStrictAssignmentDeadlinePolicy','20260912095023_AddSessionOverlapGuard','20260912095654_IdentifySessionOverlapConflict','20260912100953_AddLearningProfile','20260912105814_AssignMentorPerSession','20260912143353_UpdateLearningProfileFields','20260913084900_AddAuditLogs','20260913092844_LimitAssignmentSubmissionFiles','20260913095440_OptimizeAuditLogsIndex','20260913150000_AddClassScheduleSlots','20260914152000_AddExpiredToRefreshTokenRevokedReason','20260915140140_AddAssessments','20260915171245_AddCefrLevelToResults','20260916164625_AddListeningAndStaging','20260921084131_AddUserActivationToken','20260925081127_AddUserAccountLockoutFields','20260925093055_AddUserPasswordResetTokenFields','20260929104857_AddAssignmentExercises','20260929160938_AddStudentImportApproval','20260930020822_AddCancelledImportBatchStatus','20260930023217_AddOutboxEmailJobs','20260930102850_AddAssignmentFileDeletionQueue','20261002054515_AdvanceExerciseAggregateVersions','20261003120546_AddSessionAssignmentLinkAndSessionTitle','20261003122426_AddExerciseTemplatesAndAssetOperationLogs','20261003131006_AddAssignmentIdempotencyAndTemplateProcessingStartedAt','20261003164623_AddMaterialLibraryFolders','20261006090234_AddBulkImportRequests','20261007032758_AddUsersEmailLowerIndex','20261013155411_AddCourseAttendancePolicy','20261016162000_AddUsersTrgmIndexes','20261018094728_AddOutboxEmailClaimLease','20261023153236_AddSessionAndSubmissionNotificationTypes','20261024152833_AddAiPracticeSessions','20261026152936_AddSchoolTimetableConfiguration','20261028094930_AddMonitoringReports','20261101030000_RequireManualAttendanceConfirmation','20261101135552_AddImportPerRowReview','20261102104116_AddMaterialLifecycle','20261102104803_AddSessionMaterialPlacement','20261102122658_AddAssignmentSchedulingAndAttendanceExports'))<>44
             OR (SELECT count(*) FROM "__EFMigrationsHistory") NOT IN (44,47) THEN
            RAISE EXCEPTION 'DATABASE_BASELINE_INCOMPLETE: apply all restored predecessor migrations first';
          END IF;
        END $baseline$;
        """ + RetainedMigrationHistory.SchemaGuard;
    internal const string LegacyBackfill = """
        INSERT INTO catalog_banks(bank_id,status,managed_by,created_at,updated_at)
                        SELECT b.bank_id,'Draft',b.owner_id,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
                        FROM question_banks b JOIN users u ON u.user_id=b.owner_id
                        WHERE u.role='coordinator' AND b.type IN ('placement','practice');
        
                        INSERT INTO question_families(code,protected_purpose,created_at,updated_at)
                        SELECT 'legacy-question:'||q.question_id,CASE WHEN b.type='placement' THEN 'Placement' ELSE 'None' END,
                            CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
                        FROM questions q JOIN question_banks b ON b.bank_id=q.bank_id;
        
                        INSERT INTO content_stimuli(stimulus_key,bank_id,kind,status,created_at,updated_at)
                        SELECT 'legacy-audio:'||question_id,bank_id,'Listening','Draft',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
                        FROM questions WHERE audio_storage_key IS NOT NULL;
        
                        INSERT INTO content_stimulus_versions(stimulus_id,title,content_format,body_schema_version,sealed_at,stimulus_key,version_number,kind,audio_storage_key,transcript,content_hash,created_at,updated_at)
                        SELECT s.id,'Legacy audio '||q.question_id,'PlainText',1,CURRENT_TIMESTAMP,'legacy-audio:'||q.question_id,1,'Listening',q.audio_storage_key,q.audio_transcript,
                            encode(sha256(convert_to(q.audio_storage_key||COALESCE(q.audio_transcript,''),'UTF8')),'hex'),CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
                        FROM questions q JOIN content_stimuli s ON s.stimulus_key='legacy-audio:'||q.question_id WHERE q.audio_storage_key IS NOT NULL;
        
                        INSERT INTO question_content_versions(question_id,bank_id,sealed_at,is_current_for_selection,skill_area_id,version_number,family_id,stimulus_version_id,type,prompt,instructions,target_cefr,
                            legacy_course_level,payload_schema_version,payload_json,grading_policy_version,max_points,explanation_json,
                            origin_kind,content_hash,review_status,eligibility_status,created_by,created_at,updated_at)
                        SELECT q.question_id,q.bank_id,CURRENT_TIMESTAMP,false,q.skill_area_id,1,f.id,stim.id,CASE q.type WHEN 'single_choice' THEN 'SingleChoice' ELSE 'MultipleChoice' END,
                            q.content,'',NULL,q.level,1,
                            jsonb_build_object('legacyQuestionId',q.question_id,'legacyVisibility',q.visibility,'allowedPlays',q.allowed_plays,
                                'originalCreatedAt',q.created_at,'originalUpdatedAt',q.updated_at,'provenance','legacy_reconstructed'),
                            'legacy-objective-v1',q.points,'{}'::jsonb,'LegacyReconstructed',
                            encode(sha256(convert_to(jsonb_build_object('id',q.question_id,'prompt',q.content,'level',q.level,'skill',q.skill_area_id,'points',q.points,
                                'options',(SELECT jsonb_agg(jsonb_build_object('id',o.option_id,'content',o.content,'correct',o.is_correct,'order',o.display_order) ORDER BY o.display_order,o.option_id)
                                    FROM question_options o WHERE o.question_id=q.question_id))::text,'UTF8')),'hex'),
                            'LegacyUnreviewed','Unvalidated',q.created_by,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
                        FROM questions q JOIN question_families f ON f.code='legacy-question:'||q.question_id
                        LEFT JOIN content_stimulus_versions stim ON stim.stimulus_key='legacy-audio:'||q.question_id AND stim.version_number=1;
        
                        INSERT INTO question_version_options(question_version_id,option_key,content,is_correct,display_order,legacy_option_id,created_at,updated_at)
                        SELECT v.id,'legacy:'||o.option_id,o.content,o.is_correct,
                            (ROW_NUMBER() OVER(PARTITION BY o.question_id ORDER BY o.display_order,o.option_id)-1)::integer,
                            o.option_id,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
                        FROM question_options o JOIN question_content_versions v ON v.question_id=o.question_id AND v.version_number=1;
        """;
    internal const string Guards = """
        CREATE FUNCTION catalog_question_digest(v jsonb) RETURNS text LANGUAGE sql STABLE AS $$
         SELECT encode(sha256(convert_to(jsonb_build_object(
           'content',v-ARRAY['id','created_at','updated_at','review_status','eligibility_status','sealed_at','is_current_for_selection','content_hash'],
           'options',(SELECT jsonb_agg(jsonb_build_object('key',option_key,'content',content,'correct',is_correct,'position',display_order) ORDER BY display_order) FROM question_version_options WHERE question_version_id=(v->>'id')::bigint),
           'objectives',(SELECT jsonb_agg(jsonb_build_object('id',objective_id,'primary',is_primary) ORDER BY objective_id) FROM question_objectives WHERE question_version_id=(v->>'id')::bigint),
           'topics',(SELECT jsonb_agg(topic_id ORDER BY topic_id) FROM question_topics WHERE question_version_id=(v->>'id')::bigint),
           'stimulus_hash',(SELECT content_hash FROM content_stimulus_versions WHERE id=(v->>'stimulus_version_id')::bigint)
         )::text,'UTF8')),'hex')
        $$;
        
        CREATE FUNCTION catalog_validate_question(v question_content_versions) RETURNS void LANGUAGE plpgsql AS $$
        DECLARE n integer; correct integer;
        BEGIN
         SELECT count(*),count(*) FILTER(WHERE is_correct) INTO n,correct FROM question_version_options WHERE question_version_id=v.id;
         IF v.target_cefr IS NULL OR length(trim(v.prompt))=0 OR n<2 OR n>8 OR
            EXISTS(SELECT 1 FROM question_version_options WHERE question_version_id=v.id AND (length(trim(content))=0 OR length(trim(option_key))=0)) OR
            (v.type='SingleChoice' AND correct<>1) OR (v.type='MultipleChoice' AND correct<1) OR v.type NOT IN ('SingleChoice','MultipleChoice') OR
            (SELECT count(*) FROM question_objectives WHERE question_version_id=v.id AND is_primary)<>1 OR
            NOT EXISTS(SELECT 1 FROM question_topics qt JOIN content_topics t ON t.id=qt.topic_id WHERE qt.question_version_id=v.id AND t.is_active) OR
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
        
        CREATE FUNCTION guard_catalog_stimulus_version() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
         IF TG_OP='DELETE' THEN RAISE EXCEPTION 'CONTENT_SOURCE_IMMUTABLE: retire the stimulus instead'; END IF;
         IF TG_OP='INSERT' AND NEW.sealed_at IS NOT NULL THEN RAISE EXCEPTION 'CONTENT_SOURCE_IMMUTABLE: create a draft before sealing'; END IF;
         IF TG_OP='UPDATE' AND OLD.sealed_at IS NOT NULL AND to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN
           RAISE EXCEPTION 'CONTENT_SOURCE_IMMUTABLE: create a successor stimulus version';
         END IF;
         IF NOT EXISTS(SELECT 1 FROM content_stimuli WHERE id=NEW.stimulus_id AND stimulus_key=NEW.stimulus_key AND kind=NEW.kind) THEN
           RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: stimulus identity and kind must match';
         END IF;
         IF NEW.sealed_at IS NOT NULL THEN
           NEW.content_hash=encode(sha256(convert_to((to_jsonb(NEW)-ARRAY['id','content_hash','created_at','updated_at','sealed_at'])::text,'UTF8')),'hex');
         END IF;
         RETURN NEW;
        END $$;
        CREATE TRIGGER stimulus_version_guard BEFORE INSERT OR UPDATE OR DELETE ON content_stimulus_versions FOR EACH ROW EXECUTE FUNCTION guard_catalog_stimulus_version();
        
        CREATE FUNCTION guard_catalog_question_version() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
         IF TG_OP='DELETE' THEN RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: retire the version instead'; END IF;
         IF TG_OP='INSERT' THEN
           IF NEW.review_status<>'Draft' OR NEW.sealed_at IS NOT NULL OR NEW.is_current_for_selection THEN RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: store a draft before review'; END IF;
           RETURN NEW;
         END IF;
         IF OLD.sealed_at IS NOT NULL AND (to_jsonb(OLD)-ARRAY['review_status','eligibility_status','updated_at','is_current_for_selection']) IS DISTINCT FROM
            (to_jsonb(NEW)-ARRAY['review_status','eligibility_status','updated_at','is_current_for_selection']) THEN
           RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: create a successor version';
         END IF;
         IF OLD.review_status IN ('Approved','Retired','NeedsChanges','LegacyUnreviewed') AND NEW.review_status NOT IN (OLD.review_status,'Retired') THEN
           RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: reviewed content cannot be reopened';
         END IF;
         IF NEW.review_status='InReview' AND OLD.review_status='Draft' THEN
           PERFORM catalog_validate_question(NEW);
           UPDATE content_stimulus_versions SET sealed_at=CURRENT_TIMESTAMP WHERE id=NEW.stimulus_version_id AND sealed_at IS NULL;
           NEW.sealed_at=CURRENT_TIMESTAMP;
           NEW.content_hash=catalog_question_digest(to_jsonb(NEW));
         END IF;
         IF NEW.review_status='Approved' AND OLD.review_status<>'Approved' THEN
           IF OLD.review_status<>'InReview' OR NEW.sealed_at IS NULL THEN RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: submit for review first'; END IF;
           PERFORM catalog_validate_question(NEW);
           IF NOT EXISTS(SELECT 1 FROM (SELECT * FROM question_review_decisions WHERE question_version_id=NEW.id ORDER BY created_at DESC,id DESC LIMIT 1) d
             JOIN users u ON u.user_id=d.reviewer_id WHERE d.decision='Approved' AND d.content_hash=NEW.content_hash AND u.role='coordinator' AND u.status='active') THEN
             RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: keep the latest matching authorized review';
           END IF;
         END IF;
         IF NEW.review_status='NeedsChanges' AND OLD.review_status<>'InReview' AND OLD.review_status<>'NeedsChanges' THEN
           RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: only an in-review version can be returned';
         END IF;
         RETURN NEW;
        END $$;
        CREATE TRIGGER question_version_guard BEFORE INSERT OR UPDATE OR DELETE ON question_content_versions FOR EACH ROW EXECUTE FUNCTION guard_catalog_question_version();
        
        CREATE FUNCTION guard_catalog_question_child() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE parent_id bigint; old_parent bigint;
        BEGIN
         IF TG_OP='DELETE' THEN parent_id=OLD.question_version_id; ELSE parent_id=NEW.question_version_id; END IF;
         IF TG_OP='UPDATE' THEN old_parent=OLD.question_version_id; END IF;
         PERFORM id FROM question_content_versions WHERE id IN (parent_id,old_parent) ORDER BY id FOR UPDATE;
         IF EXISTS(SELECT 1 FROM question_content_versions WHERE id IN (parent_id,old_parent) AND (sealed_at IS NOT NULL OR review_status<>'Draft')) THEN
           RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: reviewed options and tags are frozen';
         END IF;
         IF TG_OP='DELETE' THEN RETURN OLD; END IF;
         RETURN NEW;
        END $$;
        CREATE TRIGGER question_options_guard BEFORE INSERT OR UPDATE OR DELETE ON question_version_options FOR EACH ROW EXECUTE FUNCTION guard_catalog_question_child();
        CREATE TRIGGER question_objectives_guard BEFORE INSERT OR UPDATE OR DELETE ON question_objectives FOR EACH ROW EXECUTE FUNCTION guard_catalog_question_child();
        CREATE TRIGGER question_topics_guard BEFORE INSERT OR UPDATE OR DELETE ON question_topics FOR EACH ROW EXECUTE FUNCTION guard_catalog_question_child();
        
        CREATE FUNCTION guard_catalog_review() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE actual_hash text; sealed timestamptz; parent_status text;
        BEGIN
         IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: review decisions are append-only'; END IF;
         SELECT content_hash,sealed_at,review_status INTO actual_hash,sealed,parent_status FROM question_content_versions WHERE id=NEW.question_version_id FOR UPDATE;
         IF (NEW.decision IN ('Approved','NeedsChanges') AND parent_status<>'InReview') OR
           (NEW.decision='Retired' AND parent_status<>'Retired') OR sealed IS NULL OR NEW.content_hash IS DISTINCT FROM actual_hash OR length(NEW.content_hash)<>64 OR
           NOT EXISTS(SELECT 1 FROM users WHERE user_id=NEW.reviewer_id AND role='coordinator' AND status='active') THEN
           RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: reviewer and sealed content hash must match';
         END IF;
         RETURN NEW;
        END $$;
        CREATE TRIGGER catalog_review_guard BEFORE INSERT OR UPDATE OR DELETE ON question_review_decisions FOR EACH ROW EXECUTE FUNCTION guard_catalog_review();
        
        CREATE FUNCTION guard_catalog_source() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
         IF TG_OP='UPDATE' AND TG_TABLE_NAME='source_document_versions' AND
           (to_jsonb(OLD)-ARRAY['extraction_status','updated_at']) IS NOT DISTINCT FROM (to_jsonb(NEW)-ARRAY['extraction_status','updated_at']) THEN RETURN NEW; END IF;
         RAISE EXCEPTION 'CONTENT_SOURCE_IMMUTABLE: retain source and family history';
        END $$;
        CREATE TRIGGER source_document_guard BEFORE UPDATE OR DELETE ON source_document_versions FOR EACH ROW EXECUTE FUNCTION guard_catalog_source();
        CREATE TRIGGER source_segment_guard BEFORE UPDATE OR DELETE ON source_segments FOR EACH ROW EXECUTE FUNCTION guard_catalog_source();
        CREATE TRIGGER family_guard BEFORE UPDATE OR DELETE ON question_families FOR EACH ROW EXECUTE FUNCTION guard_catalog_source();
        
        CREATE FUNCTION guard_catalog_stimulus_identity() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
         IF TG_OP='UPDATE' AND (NEW.bank_id,NEW.kind,NEW.origin_stimulus_id,NEW.stimulus_key) IS DISTINCT FROM (OLD.bank_id,OLD.kind,OLD.origin_stimulus_id,OLD.stimulus_key) THEN
           RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: stimulus identity is fixed';
         END IF;
         IF NEW.origin_stimulus_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM content_stimuli WHERE id=NEW.origin_stimulus_id AND bank_id=NEW.bank_id) THEN
           RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: derived stimulus cannot change catalog';
         END IF;
         RETURN NEW;
        END $$;
        CREATE TRIGGER stimulus_identity_guard BEFORE INSERT OR UPDATE ON content_stimuli FOR EACH ROW EXECUTE FUNCTION guard_catalog_stimulus_identity();
        
        CREATE FUNCTION guard_managed_catalog() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
         IF NOT EXISTS(SELECT 1 FROM question_banks b JOIN users owner ON owner.user_id=b.owner_id JOIN users manager ON manager.user_id=NEW.managed_by
           WHERE b.bank_id=NEW.bank_id AND b.type IN ('placement','practice') AND owner.role='coordinator' AND manager.role='coordinator' AND manager.status='active') THEN
           RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: only Coordinator-owned banks can be managed catalogs';
         END IF;
         RETURN NEW;
        END $$;
        CREATE TRIGGER managed_catalog_guard BEFORE INSERT OR UPDATE ON catalog_banks FOR EACH ROW EXECUTE FUNCTION guard_managed_catalog();
        
        CREATE FUNCTION guard_catalog_legacy_identity() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
         IF TG_TABLE_NAME='questions' THEN
           IF NEW.bank_id<>OLD.bank_id AND EXISTS(SELECT 1 FROM question_content_versions WHERE question_id=OLD.question_id) THEN RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: versioned questions cannot change banks'; END IF;
         ELSE
           IF (NEW.type,NEW.owner_id) IS DISTINCT FROM (OLD.type,OLD.owner_id) AND
              (EXISTS(SELECT 1 FROM catalog_banks WHERE bank_id=OLD.bank_id) OR EXISTS(SELECT 1 FROM question_content_versions WHERE bank_id=OLD.bank_id)) THEN
             RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: versioned bank purpose and ownership are fixed';
           END IF;
         END IF;
         RETURN NEW;
        END $$;
        CREATE TRIGGER legacy_question_bank_guard BEFORE UPDATE ON questions FOR EACH ROW EXECUTE FUNCTION guard_catalog_legacy_identity();
        CREATE TRIGGER legacy_bank_purpose_guard BEFORE UPDATE ON question_banks FOR EACH ROW EXECUTE FUNCTION guard_catalog_legacy_identity();
        CREATE FUNCTION guard_catalog_taxonomy() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE cyclic boolean;
        BEGIN
         PERFORM pg_advisory_xact_lock(72491001);
         IF TG_TABLE_NAME='learning_objectives' THEN
           IF NEW.parent_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM learning_objectives WHERE id=NEW.parent_id AND skill_area_id=NEW.skill_area_id) THEN
             RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: objective parent must have the same skill';
           END IF;
           WITH RECURSIVE ancestors AS (
             SELECT id,parent_id FROM learning_objectives WHERE id=NEW.parent_id
             UNION SELECT p.id,p.parent_id FROM learning_objectives p JOIN ancestors a ON p.id=a.parent_id
           ) SELECT EXISTS(SELECT 1 FROM ancestors WHERE id=NEW.id) INTO cyclic;
           IF TG_OP='UPDATE' AND (NEW.code,NEW.skill_area_id) IS DISTINCT FROM (OLD.code,OLD.skill_area_id) AND
             EXISTS(SELECT 1 FROM question_objectives qo JOIN question_content_versions q ON q.id=qo.question_version_id WHERE qo.objective_id=OLD.id AND q.sealed_at IS NOT NULL) THEN
             RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: referenced objective identity is fixed';
           END IF;
         ELSE
           WITH RECURSIVE ancestors AS (
             SELECT id,parent_id FROM content_topics WHERE id=NEW.parent_id
             UNION SELECT p.id,p.parent_id FROM content_topics p JOIN ancestors a ON p.id=a.parent_id
           ) SELECT EXISTS(SELECT 1 FROM ancestors WHERE id=NEW.id) INTO cyclic;
           IF TG_OP='UPDATE' AND NEW.code<>OLD.code AND EXISTS(SELECT 1 FROM question_topics qt JOIN question_content_versions q ON q.id=qt.question_version_id WHERE qt.topic_id=OLD.id AND q.sealed_at IS NOT NULL) THEN
             RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: referenced topic identity is fixed';
           END IF;
         END IF;
         IF NEW.parent_id=NEW.id OR cyclic THEN RAISE EXCEPTION 'CATALOG_TAXONOMY_CYCLE: choose a parent outside the descendant chain'; END IF;
         RETURN NEW;
        END $$;
        CREATE TRIGGER learning_objective_tree_guard BEFORE INSERT OR UPDATE ON learning_objectives FOR EACH ROW EXECUTE FUNCTION guard_catalog_taxonomy();
        CREATE TRIGGER content_topic_tree_guard BEFORE INSERT OR UPDATE ON content_topics FOR EACH ROW EXECUTE FUNCTION guard_catalog_taxonomy();
        """;
}
