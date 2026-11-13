namespace Helix.Infrastructure.Persistence.Migrations;

internal static class LearningDeliverySql
{
    internal const string Guards = """

CREATE FUNCTION guard_placement_blueprint() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE skills jsonb; min_items integer; max_items integer;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'BLUEPRINT_IMMUTABLE: retire the policy instead'; END IF;
 IF TG_OP='INSERT' AND (NEW.status<>'Draft' OR NEW.published_at IS NOT NULL) THEN RAISE EXCEPTION 'BLUEPRINT_INCOMPLETE: save a draft first'; END IF;
 IF TG_OP='UPDATE' AND OLD.status<>'Draft' AND
    (to_jsonb(OLD)-ARRAY['status','updated_at']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['status','updated_at']) THEN
   RAISE EXCEPTION 'BLUEPRINT_IMMUTABLE: create a new policy version';
 END IF;
 IF TG_OP='UPDATE' AND OLD.status='Retired' AND NEW.status<>'Retired' THEN RAISE EXCEPTION 'BLUEPRINT_IMMUTABLE: retired policy cannot reopen'; END IF;
 IF NEW.status='Published' AND OLD.status='Draft' THEN
  IF NOT EXISTS(SELECT 1 FROM catalog_banks cb JOIN question_banks b ON b.bank_id=cb.bank_id WHERE cb.bank_id=NEW.bank_id AND cb.status='Active' AND b.type='placement') OR
     length(trim(NEW.code))=0 OR length(trim(NEW.algorithm_version))=0 OR jsonb_typeof(NEW.coverage_json)<>'object' OR
     jsonb_typeof(NEW.coverage_json->'skillAreaIds') IS DISTINCT FROM 'array' OR jsonb_typeof(NEW.routing_json)<>'object' OR
     jsonb_typeof(NEW.stopping_policy_json)<>'object' OR jsonb_typeof(NEW.time_policy_json)<>'object' OR jsonb_typeof(NEW.release_policy_json)<>'object' OR
     NOT(COALESCE(NEW.stopping_policy_json->>'minItems','') ~ '^[1-9][0-9]{0,5}$') OR
     NOT(COALESCE(NEW.stopping_policy_json->>'maxItems','') ~ '^[1-9][0-9]{0,5}$') THEN
    RAISE EXCEPTION 'BLUEPRINT_INCOMPLETE: active placement catalog, skill coverage and explicit policies are required';
  END IF;
  skills=NEW.coverage_json->'skillAreaIds'; min_items=(NEW.stopping_policy_json->>'minItems')::integer; max_items=(NEW.stopping_policy_json->>'maxItems')::integer;
  IF jsonb_array_length(skills)=0 OR max_items<min_items OR
    EXISTS(SELECT 1 FROM jsonb_array_elements_text(skills) s WHERE s!~'^[1-9][0-9]{0,8}$' OR NOT EXISTS(SELECT 1 FROM skill_areas WHERE skill_area_id=CASE WHEN s~'^[1-9][0-9]{0,8}$' THEN s::integer ELSE 0 END)) OR
    (SELECT count(*) FROM jsonb_array_elements_text(skills))<>(SELECT count(DISTINCT s) FROM jsonb_array_elements_text(skills) s) THEN
    RAISE EXCEPTION 'BLUEPRINT_INCOMPLETE: skill coverage and stopping bounds are invalid';
  END IF;
  IF COALESCE(NEW.routing_json->>'pilotMode','false') NOT IN ('true','false') OR
    (NEW.routing_json->>'pilotMode'='true' AND NEW.scope_key NOT LIKE 'pilot:%') THEN RAISE EXCEPTION 'BLUEPRINT_INCOMPLETE: pilot mode needs an explicit pilot scope'; END IF;
  NEW.published_at=CURRENT_TIMESTAMP;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER placement_blueprint_guard BEFORE INSERT OR UPDATE OR DELETE ON placement_blueprint_versions FOR EACH ROW EXECUTE FUNCTION guard_placement_blueprint();


CREATE FUNCTION guard_assessment_delivery_config() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE: policy binding is fixed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM assessments a JOIN placement_blueprint_versions p ON p.bank_id=a.bank_id WHERE a.assessment_id=NEW.assessment_id AND p.id=NEW.blueprint_version_id AND a.purpose='placement' AND p.status='Published') THEN
  RAISE EXCEPTION 'DELIVERY_SCOPE_MISMATCH: bind an assessment to its published placement policy';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER assessment_delivery_config_guard BEFORE INSERT OR UPDATE OR DELETE ON assessment_delivery_configs FOR EACH ROW EXECUTE FUNCTION guard_assessment_delivery_config();

CREATE FUNCTION guard_delivery_attempt_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p placement_blueprint_versions;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE: preserve attempt policy'; END IF;
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(OLD)-ARRAY['progress_revision','updated_at']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['progress_revision','updated_at']) THEN RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE: preserve attempt policy'; END IF;
  IF NEW.progress_revision<OLD.progress_revision THEN RAISE EXCEPTION 'DELIVERY_REVISION_CONFLICT: progress cannot go backwards'; END IF;
  RETURN NEW;
 END IF;
 SELECT p2.* INTO p FROM placement_blueprint_versions p2 JOIN assessment_delivery_configs c ON c.blueprint_version_id=p2.id
   JOIN assessment_attempts t ON t.assessment_id=c.assessment_id JOIN users u ON u.user_id=t.student_id
   WHERE t.attempt_id=NEW.attempt_id AND p2.id=NEW.blueprint_version_id AND p2.status='Published' AND t.status='in_progress' AND u.role='student' AND u.status='active' FOR SHARE OF p2;
 IF p.id IS NULL THEN RAISE EXCEPTION 'DELIVERY_SCOPE_MISMATCH: published policy and active student attempt must match'; END IF;
 NEW.algorithm_version=p.algorithm_version;
 NEW.policy_snapshot_json=jsonb_build_object('schemaVersion',p.schema_version,'coverage',p.coverage_json,'routing',p.routing_json,'stopping',p.stopping_policy_json,'time',p.time_policy_json,'release',p.release_policy_json);
 RETURN NEW;
END $$;
CREATE TRIGGER delivery_attempt_snapshot_guard BEFORE INSERT OR UPDATE OR DELETE ON attempt_delivery_snapshots FOR EACH ROW EXECUTE FUNCTION guard_delivery_attempt_snapshot();

CREATE FUNCTION guard_adaptive_parent_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='assessment_attempts' THEN
  IF EXISTS(SELECT 1 FROM attempt_delivery_snapshots WHERE attempt_id=OLD.attempt_id) AND
    (OLD.assessment_id,OLD.student_id,OLD.started_at) IS DISTINCT FROM (NEW.assessment_id,NEW.student_id,NEW.started_at) THEN RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE: attempt identity is fixed'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM assessment_delivery_configs WHERE assessment_id=OLD.assessment_id) AND
    (OLD.bank_id,OLD.purpose,OLD.is_staged) IS DISTINCT FROM (NEW.bank_id,NEW.purpose,NEW.is_staged) THEN RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE: configured assessment identity is fixed'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER adaptive_attempt_identity_guard BEFORE UPDATE ON assessment_attempts FOR EACH ROW EXECUTE FUNCTION guard_adaptive_parent_identity();
CREATE TRIGGER adaptive_assessment_identity_guard BEFORE UPDATE ON assessments FOR EACH ROW EXECUTE FUNCTION guard_adaptive_parent_identity();

CREATE FUNCTION guard_result_estimate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'DELIVERY_EVALUATION_IMMUTABLE: preserve result revisions'; END IF;
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(OLD)-ARRAY['is_current','updated_at']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['is_current','updated_at']) OR (NOT OLD.is_current AND NEW.is_current) THEN RAISE EXCEPTION 'DELIVERY_EVALUATION_IMMUTABLE: append a result revision'; END IF;
  RETURN NEW;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM attempt_delivery_snapshots WHERE attempt_id=NEW.attempt_id) OR
   (NEW.legacy_result_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM assessment_results WHERE result_id=NEW.legacy_result_id AND attempt_id=NEW.attempt_id)) OR
   length(trim(NEW.method_version))=0 OR jsonb_typeof(NEW.estimated_scope_json)<>'object' OR jsonb_typeof(NEW.evidence_summary_json)<>'object' THEN RAISE EXCEPTION 'DELIVERY_SCOPE_MISMATCH: result must retain its attempt and estimation method'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER result_estimate_guard BEFORE INSERT OR UPDATE OR DELETE ON result_estimates FOR EACH ROW EXECUTE FUNCTION guard_result_estimate();

CREATE FUNCTION guard_learning_delivery_block() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id bigint; bank bigint; bank_type text; pilot boolean=false; snapshot jsonb; set_bank bigint; expected_count integer;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE: preserve delivered context'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'Allocated' OR NEW.delivered_at IS NOT NULL THEN RAISE EXCEPTION 'DELIVERY_STATE_CONFLICT: allocate before delivery'; END IF;
  IF NEW.assessment_attempt_id IS NOT NULL THEN
   SELECT t.student_id,p.bank_id,d.policy_snapshot_json INTO owner_id,bank,snapshot FROM assessment_attempts t
    JOIN attempt_delivery_snapshots d ON d.attempt_id=t.attempt_id JOIN placement_blueprint_versions p ON p.id=d.blueprint_version_id
    WHERE t.attempt_id=NEW.assessment_attempt_id AND t.status='in_progress' FOR UPDATE OF t;
   bank_type='placement'; pilot=COALESCE(snapshot->'routing'->>'pilotMode','false')='true';
  ELSE
   SELECT student_id INTO owner_id FROM study_sessions WHERE id=NEW.study_session_id AND status='Running' FOR UPDATE;
   bank_type='practice'; snapshot=NEW.policy_snapshot_json;
  END IF;
  SELECT s.bank_id INTO set_bank FROM question_set_versions s JOIN question_banks b ON b.bank_id=s.bank_id
    WHERE s.id=NEW.question_set_version_id AND b.type=bank_type FOR SHARE OF s;
  IF owner_id IS NULL OR set_bank IS NULL OR (bank IS NOT NULL AND bank<>set_bank) OR NOT catalog_set_is_eligible(NEW.question_set_version_id,pilot,NEW.study_session_id IS NOT NULL AND (to_jsonb(NEW)->>'activity_step_id') IS NOT NULL) THEN
   RAISE EXCEPTION 'DELIVERY_SCOPE_MISMATCH: active owner, catalog and eligible group must match';
  END IF;
  IF jsonb_typeof(snapshot)<>'object' THEN RAISE EXCEPTION 'DELIVERY_POLICY_REQUIRED: object policy is required'; END IF;
  IF EXISTS(SELECT 1 FROM question_set_versions s JOIN content_stimulus_versions v ON v.id=s.stimulus_version_id WHERE s.id=NEW.question_set_version_id AND v.kind='Listening') AND
    NOT(COALESCE(snapshot->'time'->'audio'->>'allowedPlays','') ~ '^[0-9]{1,4}$') THEN
    RAISE EXCEPTION 'DELIVERY_POLICY_REQUIRED: Listening needs an explicit shared audio policy';
  END IF;
  NEW.policy_snapshot_json=snapshot;
  RETURN NEW;
 END IF;
 IF (to_jsonb(OLD)-ARRAY['status','delivered_at','revision','updated_at']) IS DISTINCT FROM
    (to_jsonb(NEW)-ARRAY['status','delivered_at','revision','updated_at']) THEN RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE: group and policy cannot change'; END IF;
 IF (OLD.status IN ('Submitted','Invalidated') AND NEW.status<>OLD.status) OR
    (OLD.status='Allocated' AND NEW.status NOT IN ('Allocated','Delivered','Invalidated')) OR
    (OLD.status='Delivered' AND NEW.status NOT IN ('Delivered','Submitted','Invalidated')) THEN RAISE EXCEPTION 'DELIVERY_STATE_CONFLICT: invalid block transition'; END IF;
 IF OLD.delivered_at IS NOT NULL AND NEW.delivered_at IS DISTINCT FROM OLD.delivered_at THEN RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE: preserve delivery time'; END IF;
 IF NEW.status='Delivered' AND OLD.status='Allocated' THEN
  SELECT count(*) INTO expected_count FROM question_set_items WHERE set_version_id=NEW.question_set_version_id;
  IF expected_count=0 OR (SELECT count(*) FROM delivery_items WHERE block_id=NEW.id)<>expected_count THEN RAISE EXCEPTION 'DELIVERY_INCOMPLETE: allocate every group member before delivery'; END IF;
  NEW.delivered_at=CURRENT_TIMESTAMP;
 END IF;
 IF NEW.status='Submitted' AND OLD.status='Delivered' AND EXISTS(SELECT 1 FROM delivery_items i WHERE i.block_id=NEW.id AND NOT EXISTS
   (SELECT 1 FROM delivery_responses r JOIN response_evaluations e ON e.response_id=r.id AND e.is_current AND e.state='Published' WHERE r.delivery_item_id=i.id)) THEN
   RAISE EXCEPTION 'DELIVERY_INCOMPLETE: finalize and grade every delivered item first';
 END IF;
 IF NEW.revision<OLD.revision THEN RAISE EXCEPTION 'DELIVERY_REVISION_CONFLICT: progress cannot go backwards'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER learning_delivery_block_guard BEFORE INSERT OR UPDATE OR DELETE ON delivery_blocks FOR EACH ROW EXECUTE FUNCTION guard_learning_delivery_block();

CREATE FUNCTION guard_learning_delivery_item() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE block delivery_blocks; q question_content_versions; actual_keys text[]; supplied_keys text[];
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE: preserve item allocations'; END IF;
 SELECT * INTO block FROM delivery_blocks WHERE id=NEW.block_id FOR UPDATE;
 SELECT * INTO q FROM question_content_versions WHERE id=NEW.question_version_id FOR SHARE;
 IF block.status IS DISTINCT FROM 'Allocated' OR NOT EXISTS(SELECT 1 FROM question_set_items WHERE set_version_id=block.question_set_version_id AND question_version_id=NEW.question_version_id AND display_order+1=NEW.sequence_no) OR
   NEW.max_points_snapshot<>q.max_points THEN RAISE EXCEPTION 'DELIVERY_SCOPE_MISMATCH: allocate the exact sealed group member and points'; END IF;
 SELECT array_agg(option_key ORDER BY option_key) INTO actual_keys FROM question_version_options WHERE question_version_id=q.id;
 SELECT array_agg(s ORDER BY s) INTO supplied_keys FROM jsonb_array_elements_text(NEW.option_order_json) s;
 IF actual_keys IS DISTINCT FROM supplied_keys THEN RAISE EXCEPTION 'DELIVERY_OPTIONS_MISMATCH: option order must be an exact permutation'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER learning_delivery_item_guard BEFORE INSERT OR UPDATE OR DELETE ON delivery_items FOR EACH ROW EXECUTE FUNCTION guard_learning_delivery_item();

CREATE FUNCTION guard_learning_response() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE block_id bigint; block_status text; response_id bigint;
BEGIN
 IF TG_TABLE_NAME='delivery_response_drafts' AND TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_OP<>'INSERT' AND TG_TABLE_NAME<>'delivery_response_drafts' THEN RAISE EXCEPTION 'DELIVERY_RESPONSE_IMMUTABLE: keep submitted answers'; END IF;
 IF TG_OP='UPDATE' AND OLD.delivery_item_id<>NEW.delivery_item_id THEN RAISE EXCEPTION 'DELIVERY_SCOPE_MISMATCH: draft identity is fixed'; END IF;
 SELECT i.block_id INTO block_id FROM delivery_items i WHERE i.id=NEW.delivery_item_id;
 SELECT status INTO block_status FROM delivery_blocks WHERE id=block_id FOR UPDATE;
 IF block_status IS DISTINCT FROM 'Delivered' THEN RAISE EXCEPTION 'DELIVERY_STATE_CONFLICT: answer only the open delivered block'; END IF;
 IF TG_TABLE_NAME='delivery_response_drafts' AND EXISTS(SELECT 1 FROM delivery_responses WHERE delivery_item_id=NEW.delivery_item_id) THEN RAISE EXCEPTION 'DELIVERY_RESPONSE_IMMUTABLE: answer already submitted'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER learning_response_guard BEFORE INSERT OR UPDATE OR DELETE ON delivery_responses FOR EACH ROW EXECUTE FUNCTION guard_learning_response();
CREATE TRIGGER learning_response_draft_guard BEFORE INSERT OR UPDATE OR DELETE ON delivery_response_drafts FOR EACH ROW EXECUTE FUNCTION guard_learning_response();

CREATE FUNCTION guard_learning_selected_option() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE block_id bigint; block_status text; q_type text;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'DELIVERY_RESPONSE_IMMUTABLE: answer selections are append-only'; END IF;
 SELECT i.block_id,q.type INTO block_id,q_type FROM delivery_responses r JOIN delivery_items i ON i.id=r.delivery_item_id JOIN question_content_versions q ON q.id=r.question_version_id WHERE r.id=NEW.response_id;
 SELECT status INTO block_status FROM delivery_blocks WHERE id=block_id FOR UPDATE;
 PERFORM id FROM delivery_responses WHERE id=NEW.response_id FOR UPDATE;
 IF block_status IS DISTINCT FROM 'Delivered' OR EXISTS(SELECT 1 FROM response_evaluations WHERE response_id=NEW.response_id) THEN RAISE EXCEPTION 'DELIVERY_RESPONSE_IMMUTABLE: evaluated selections are frozen'; END IF;
 IF q_type='SingleChoice' AND EXISTS(SELECT 1 FROM response_selected_options WHERE response_id=NEW.response_id) THEN RAISE EXCEPTION 'DELIVERY_OPTIONS_MISMATCH: choose only one option'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER learning_selected_option_guard BEFORE INSERT OR UPDATE OR DELETE ON response_selected_options FOR EACH ROW EXECUTE FUNCTION guard_learning_selected_option();

CREATE FUNCTION guard_learning_evaluation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE block_id bigint; points numeric; policy text; correct_keys text[]; selected_keys text[]; expected numeric; q_id bigint; block_status text;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'DELIVERY_EVALUATION_IMMUTABLE: keep grading history'; END IF;
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(OLD)-ARRAY['is_current','updated_at']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['is_current','updated_at']) OR (NOT OLD.is_current AND NEW.is_current) THEN RAISE EXCEPTION 'DELIVERY_EVALUATION_IMMUTABLE: append a correction'; END IF;
  RETURN NEW;
 END IF;
 SELECT i.block_id,i.max_points_snapshot,q.grading_policy_version,q.id INTO block_id,points,policy,q_id FROM delivery_responses r JOIN delivery_items i ON i.id=r.delivery_item_id JOIN question_content_versions q ON q.id=r.question_version_id WHERE r.id=NEW.response_id;
 SELECT status INTO block_status FROM delivery_blocks WHERE id=block_id FOR UPDATE;
 PERFORM id FROM delivery_responses WHERE id=NEW.response_id FOR UPDATE;
 IF block_status NOT IN ('Delivered','Submitted') OR NEW.max_points<>points OR NEW.grading_policy_version<>policy THEN RAISE EXCEPTION 'DELIVERY_SCOPE_MISMATCH: evaluation policy and allocation must match'; END IF;
 IF NEW.supersedes_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM response_evaluations WHERE id=NEW.supersedes_id AND response_id=NEW.response_id AND NOT is_current AND revision_number<NEW.revision_number) THEN RAISE EXCEPTION 'DELIVERY_SCOPE_MISMATCH: correction must reference the same response'; END IF;
 IF NEW.evaluator_kind='System' AND NEW.state='Published' THEN
  IF policy<>'objective-v1' THEN RAISE EXCEPTION 'DELIVERY_GRADING_POLICY_UNSUPPORTED: use an explicitly implemented grader version'; END IF;
  SELECT COALESCE(array_agg(option_key ORDER BY option_key),ARRAY[]::text[]) INTO correct_keys FROM question_version_options WHERE question_version_id=q_id AND is_correct;
  SELECT COALESCE(array_agg(option_key ORDER BY option_key),ARRAY[]::text[]) INTO selected_keys FROM response_selected_options WHERE response_id=NEW.response_id;
  expected=CASE WHEN correct_keys=selected_keys THEN points ELSE 0 END;
  IF NEW.earned_points IS DISTINCT FROM expected THEN RAISE EXCEPTION 'DELIVERY_SCORE_MISMATCH: objective score must match the sealed answer key'; END IF;
 END IF;
 IF NEW.evaluator_kind='Mentor' AND NOT EXISTS(SELECT 1 FROM users WHERE user_id=NEW.evaluated_by AND role='mentor' AND status='active') THEN RAISE EXCEPTION 'DELIVERY_SCOPE_MISMATCH: human evaluation requires an active mentor'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER learning_evaluation_guard BEFORE INSERT OR UPDATE OR DELETE ON response_evaluations FOR EACH ROW EXECUTE FUNCTION guard_learning_evaluation();

CREATE FUNCTION guard_learning_audio_access() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE block delivery_blocks; granted integer; allowance integer;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE: keep audio access history'; END IF;
 SELECT * INTO block FROM delivery_blocks WHERE id=NEW.block_id FOR UPDATE;
 IF block.status IS DISTINCT FROM 'Delivered' OR NOT EXISTS(SELECT 1 FROM question_set_versions s JOIN content_stimulus_versions v ON v.id=s.stimulus_version_id WHERE s.id=block.question_set_version_id AND v.id=NEW.stimulus_version_id AND v.kind='Listening') THEN RAISE EXCEPTION 'DELIVERY_SCOPE_MISMATCH: audio belongs to this open block'; END IF;
 allowance=(block.policy_snapshot_json->'time'->'audio'->>'allowedPlays')::integer;
 SELECT count(*) INTO granted FROM content_audio_accesses WHERE block_id=NEW.block_id AND stimulus_version_id=NEW.stimulus_version_id AND status='Granted';
 IF NEW.status='Granted' AND (NEW.grant_number<>granted+1 OR (allowance>0 AND granted>=allowance)) THEN RAISE EXCEPTION 'DELIVERY_AUDIO_LIMIT: shared audio policy reached'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER learning_audio_access_guard BEFORE INSERT OR UPDATE OR DELETE ON content_audio_accesses FOR EACH ROW EXECUTE FUNCTION guard_learning_audio_access();

CREATE FUNCTION guard_learning_exposure() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE block delivery_blocks; owner_id bigint;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE: preserve exposure provenance'; END IF;
 SELECT * INTO block FROM delivery_blocks WHERE id=NEW.block_id;
 SELECT student_id INTO owner_id FROM assessment_attempts WHERE attempt_id=block.assessment_attempt_id;
 IF owner_id IS NULL THEN SELECT student_id INTO owner_id FROM study_sessions WHERE id=block.study_session_id; END IF;
 IF block.delivered_at IS NULL OR owner_id IS DISTINCT FROM NEW.student_id OR
  (NEW.question_family_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM delivery_items i JOIN question_content_versions q ON q.id=i.question_version_id WHERE i.block_id=block.id AND q.family_id=NEW.question_family_id)) OR
  (NEW.stimulus_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM question_set_versions s JOIN content_stimulus_versions v ON v.id=s.stimulus_version_id WHERE s.id=block.question_set_version_id AND v.stimulus_id=NEW.stimulus_id)) THEN RAISE EXCEPTION 'DELIVERY_SCOPE_MISMATCH: exposure must reference delivered content and its owner'; END IF;
 NEW.delivered_at=block.delivered_at;
 RETURN NEW;
END $$;
CREATE TRIGGER learning_exposure_guard BEFORE INSERT OR UPDATE OR DELETE ON student_content_exposures FOR EACH ROW EXECUTE FUNCTION guard_learning_exposure();

""";
}
