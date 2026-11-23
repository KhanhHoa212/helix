namespace Helix.Infrastructure.Persistence.Migrations;

internal static class SelfStudyJourneySql
{
    internal const string Guards = """

CREATE FUNCTION catalog_activity_digest(v jsonb) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT encode(sha256(convert_to(jsonb_build_object('content',v-ARRAY['id','created_at','updated_at','review_status','sealed_at','content_hash','is_current_for_selection'],
 'steps',(SELECT jsonb_agg(jsonb_build_object('step',to_jsonb(s)-ARRAY['id','created_at','updated_at'],'setHash',g.content_hash,'stimulusHash',t.content_hash) ORDER BY s.sequence_no)
   FROM learning_activity_steps s LEFT JOIN question_set_versions g ON g.id=s.question_set_version_id LEFT JOIN content_stimulus_versions t ON t.id=s.stimulus_version_id WHERE s.activity_version_id=(v->>'id')::bigint))::text,'UTF8')),'hex')
$$;
CREATE FUNCTION guard_learning_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'LEARNING_ACTIVITY_IMMUTABLE: retire the activity'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.review_status<>'Draft' OR NEW.sealed_at IS NOT NULL OR NEW.is_current_for_selection THEN RAISE EXCEPTION 'LEARNING_ACTIVITY_INCOMPLETE: save a draft first'; END IF;
  RETURN NEW;
 END IF;
 IF (OLD.activity_key,OLD.version_number,OLD.bank_id) IS DISTINCT FROM (NEW.activity_key,NEW.version_number,NEW.bank_id) THEN RAISE EXCEPTION 'LEARNING_ACTIVITY_IMMUTABLE: activity identity is fixed'; END IF;
 IF OLD.sealed_at IS NOT NULL AND (to_jsonb(OLD)-ARRAY['review_status','is_current_for_selection','updated_at']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['review_status','is_current_for_selection','updated_at']) THEN RAISE EXCEPTION 'LEARNING_ACTIVITY_IMMUTABLE: create a successor version'; END IF;
 IF OLD.review_status IN ('Approved','NeedsChanges','Retired') AND NEW.review_status NOT IN (OLD.review_status,'Retired') THEN RAISE EXCEPTION 'LEARNING_ACTIVITY_IMMUTABLE: reviewed content cannot reopen'; END IF;
 IF NEW.review_status='InReview' AND OLD.review_status='Draft' THEN
  IF length(trim(NEW.title))=0 OR NOT EXISTS(SELECT 1 FROM learning_objectives WHERE id=NEW.primary_objective_id AND is_active) OR
   NOT EXISTS(SELECT 1 FROM catalog_banks c JOIN question_banks b ON b.bank_id=c.bank_id WHERE c.bank_id=NEW.bank_id AND c.status='Active' AND b.type='practice') OR
   NOT EXISTS(SELECT 1 FROM learning_activity_steps WHERE activity_version_id=NEW.id AND kind IN ('Practice','Review')) OR jsonb_typeof(NEW.policy_json)<>'object' THEN
   RAISE EXCEPTION 'LEARNING_ACTIVITY_INCOMPLETE: goal, practice steps and an active self-study catalog are required';
  END IF;
  IF EXISTS(SELECT 1 FROM learning_activity_steps s LEFT JOIN question_set_versions g ON g.id=s.question_set_version_id LEFT JOIN content_stimulus_versions v ON v.id=s.stimulus_version_id LEFT JOIN content_stimuli t ON t.id=v.stimulus_id
   WHERE s.activity_version_id=NEW.id AND ((s.kind='Explanation' AND length(trim(s.instruction_text))=0) OR
    (s.kind IN ('Practice','Review') AND (g.bank_id IS DISTINCT FROM NEW.bank_id OR NOT catalog_set_is_eligible(g.id))) OR
    (s.kind='Stimulus' AND t.bank_id IS DISTINCT FROM NEW.bank_id))) THEN RAISE EXCEPTION 'LEARNING_ACTIVITY_INCOMPLETE: steps must use reviewed content from the same catalog'; END IF;
  UPDATE content_stimulus_versions v SET sealed_at=CURRENT_TIMESTAMP WHERE v.sealed_at IS NULL AND EXISTS(SELECT 1 FROM learning_activity_steps WHERE activity_version_id=NEW.id AND stimulus_version_id=v.id);
  NEW.sealed_at=CURRENT_TIMESTAMP; NEW.content_hash=catalog_activity_digest(to_jsonb(NEW));
 END IF;
 IF NEW.review_status='Approved' AND OLD.review_status<>'Approved' THEN
  IF OLD.review_status<>'InReview' OR NEW.sealed_at IS NULL OR NOT EXISTS
    (SELECT 1 FROM (SELECT * FROM learning_activity_review_decisions WHERE activity_version_id=NEW.id ORDER BY created_at DESC,id DESC LIMIT 1) d
       JOIN users u ON u.user_id=d.reviewer_id WHERE d.decision='Approved' AND d.content_hash=NEW.content_hash AND u.role='coordinator' AND u.status='active') THEN RAISE EXCEPTION 'LEARNING_ACTIVITY_INCOMPLETE: keep the matching authorized review'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER learning_activity_guard BEFORE INSERT OR UPDATE OR DELETE ON learning_activity_versions FOR EACH ROW EXECUTE FUNCTION guard_learning_activity();

CREATE FUNCTION guard_learning_activity_step() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_id bigint; old_parent bigint;
BEGIN
 IF TG_OP='DELETE' THEN parent_id=OLD.activity_version_id; ELSE parent_id=NEW.activity_version_id; END IF;
 IF TG_OP='UPDATE' THEN old_parent=OLD.activity_version_id; END IF;
 PERFORM id FROM learning_activity_versions WHERE id IN (parent_id,old_parent) ORDER BY id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM learning_activity_versions WHERE id IN (parent_id,old_parent) AND (sealed_at IS NOT NULL OR review_status<>'Draft')) THEN RAISE EXCEPTION 'LEARNING_ACTIVITY_IMMUTABLE: sealed steps are frozen'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER learning_activity_step_guard BEFORE INSERT OR UPDATE OR DELETE ON learning_activity_steps FOR EACH ROW EXECUTE FUNCTION guard_learning_activity_step();

CREATE FUNCTION guard_learning_activity_review() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE activity learning_activity_versions;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'LEARNING_ACTIVITY_IMMUTABLE: keep review history'; END IF;
 SELECT * INTO activity FROM learning_activity_versions WHERE id=NEW.activity_version_id FOR UPDATE;
 IF activity.review_status IS DISTINCT FROM 'InReview' OR activity.sealed_at IS NULL OR NEW.content_hash<>activity.content_hash OR length(NEW.content_hash)<>64 OR
   NOT EXISTS(SELECT 1 FROM users WHERE user_id=NEW.reviewer_id AND role='coordinator' AND status='active') THEN RAISE EXCEPTION 'LEARNING_ACTIVITY_INCOMPLETE: reviewer and sealed hash must match'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER learning_activity_review_guard BEFORE INSERT OR UPDATE OR DELETE ON learning_activity_review_decisions FOR EACH ROW EXECUTE FUNCTION guard_learning_activity_review();

CREATE FUNCTION catalog_activity_is_eligible(activity_id bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM learning_activity_versions a JOIN catalog_banks c ON c.bank_id=a.bank_id JOIN question_banks b ON b.bank_id=a.bank_id
   JOIN learning_objectives o ON o.id=a.primary_objective_id WHERE a.id=activity_id AND a.review_status='Approved' AND a.is_current_for_selection AND c.status='Active' AND b.type='practice' AND o.is_active
   AND EXISTS(SELECT 1 FROM learning_activity_steps WHERE activity_version_id=a.id AND kind IN ('Practice','Review'))
   AND NOT EXISTS(SELECT 1 FROM learning_activity_steps s WHERE s.activity_version_id=a.id AND s.kind IN ('Practice','Review') AND NOT catalog_set_is_eligible(s.question_set_version_id,false,true)))
$$;

CREATE FUNCTION guard_student_learning_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'LEARNING_PROGRESS_IMMUTABLE: preserve plan history'; END IF;
 IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM users WHERE user_id=NEW.student_id AND role='student' AND status='active') THEN RAISE EXCEPTION 'LEARNING_PROGRESS_SCOPE: plan owner must be an active student'; END IF;
 IF TG_OP='UPDATE' AND (NEW.student_id<>OLD.student_id OR NEW.revision<OLD.revision) THEN RAISE EXCEPTION 'LEARNING_PROGRESS_IMMUTABLE: owner and progress revision are fixed'; END IF;
 IF NEW.status='Completed' AND EXISTS(SELECT 1 FROM student_plan_steps WHERE plan_id=NEW.id AND status IN ('Queued','InProgress')) THEN RAISE EXCEPTION 'LEARNING_PROGRESS_INCOMPLETE: finish or skip pending steps'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER student_learning_plan_guard BEFORE INSERT OR UPDATE OR DELETE ON student_learning_plans FOR EACH ROW EXECUTE FUNCTION guard_student_learning_plan();

CREATE FUNCTION guard_student_plan_step() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_plan student_learning_plans;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'LEARNING_PROGRESS_IMMUTABLE: preserve assigned steps'; END IF;
 SELECT * INTO owner_plan FROM student_learning_plans WHERE id=NEW.plan_id FOR UPDATE;
 IF TG_OP='INSERT' THEN
  IF owner_plan.status IS DISTINCT FROM 'Active' OR NEW.status<>'Queued' OR NOT catalog_activity_is_eligible(NEW.activity_version_id) THEN RAISE EXCEPTION 'LEARNING_PROGRESS_SCOPE: queue an eligible activity in an active plan'; END IF;
 ELSE
  IF NEW.plan_id<>OLD.plan_id OR (OLD.status<>'Queued' AND (NEW.activity_version_id,NEW.sequence_no,NEW.review_of_step_id) IS DISTINCT FROM (OLD.activity_version_id,OLD.sequence_no,OLD.review_of_step_id)) THEN RAISE EXCEPTION 'LEARNING_PROGRESS_IMMUTABLE: started steps keep their activity version'; END IF;
  IF OLD.status IN ('Completed','Skipped') AND to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN RAISE EXCEPTION 'LEARNING_PROGRESS_IMMUTABLE: finished progress is preserved'; END IF;
  IF OLD.status='Queued' AND NEW.status NOT IN ('Queued','InProgress','Skipped') OR OLD.status='InProgress' AND NEW.status NOT IN ('InProgress','Completed','Skipped') THEN RAISE EXCEPTION 'LEARNING_PROGRESS_SCOPE: invalid step transition'; END IF;
 END IF;
 IF NEW.review_of_step_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM student_plan_steps WHERE id=NEW.review_of_step_id AND plan_id=NEW.plan_id AND status IN ('Completed','Skipped') AND sequence_no<NEW.sequence_no) THEN RAISE EXCEPTION 'LEARNING_PROGRESS_SCOPE: review must reference an earlier finished step of the same plan'; END IF;
 IF NEW.status='InProgress' AND (TG_OP='INSERT' OR OLD.status='Queued') THEN
  IF owner_plan.status<>'Active' OR NOT catalog_activity_is_eligible(NEW.activity_version_id) THEN RAISE EXCEPTION 'LEARNING_PROGRESS_SCOPE: active plan and eligible activity are required'; END IF;
  NEW.started_at=CURRENT_TIMESTAMP;
 END IF;
 IF NEW.status='Skipped' AND OLD.status='InProgress' AND EXISTS(SELECT 1 FROM delivery_blocks WHERE plan_step_id=NEW.id AND status IN ('Allocated','Delivered')) THEN RAISE EXCEPTION 'LEARNING_PROGRESS_INCOMPLETE: resolve the open block before skipping'; END IF;
 IF NEW.status='Completed' AND OLD.status='InProgress' THEN
  IF EXISTS(SELECT 1 FROM learning_activity_steps s WHERE s.activity_version_id=NEW.activity_version_id AND s.kind IN ('Practice','Review') AND NOT EXISTS
    (SELECT 1 FROM delivery_blocks d WHERE d.plan_step_id=NEW.id AND d.activity_step_id=s.id AND d.status='Submitted')) THEN RAISE EXCEPTION 'LEARNING_PROGRESS_INCOMPLETE: finish assigned practice before completing the step'; END IF;
  NEW.completed_at=CURRENT_TIMESTAMP;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER student_plan_step_guard BEFORE INSERT OR UPDATE OR DELETE ON student_plan_steps FOR EACH ROW EXECUTE FUNCTION guard_student_plan_step();

CREATE FUNCTION guard_study_session_progress() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE planned student_plan_steps;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'LEARNING_PROGRESS_IMMUTABLE: preserve study sessions'; END IF;
 IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM users WHERE user_id=NEW.student_id AND role='student' AND status='active') THEN RAISE EXCEPTION 'LEARNING_PROGRESS_SCOPE: active student required'; END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW.student_id,NEW.plan_id,NEW.started_at) IS DISTINCT FROM (OLD.student_id,OLD.plan_id,OLD.started_at) OR NEW.revision<OLD.revision THEN RAISE EXCEPTION 'LEARNING_PROGRESS_IMMUTABLE: preserve session owner, plan and start'; END IF;
  IF NEW.current_plan_step_id IS DISTINCT FROM OLD.current_plan_step_id AND EXISTS(SELECT 1 FROM delivery_blocks WHERE study_session_id=NEW.id AND status IN ('Allocated','Delivered')) THEN RAISE EXCEPTION 'LEARNING_PROGRESS_INCOMPLETE: finish the open block before switching steps'; END IF;
  IF OLD.status='Completed' AND NEW.status<>'Completed' THEN RAISE EXCEPTION 'LEARNING_PROGRESS_IMMUTABLE: completed sessions cannot reopen'; END IF;
 END IF;
 IF NEW.current_plan_step_id IS NOT NULL THEN
  SELECT * INTO planned FROM student_plan_steps WHERE id=NEW.current_plan_step_id;
  IF planned.plan_id IS DISTINCT FROM NEW.plan_id OR (NEW.status IN ('Running','Paused') AND planned.status<>'InProgress') THEN RAISE EXCEPTION 'LEARNING_PROGRESS_SCOPE: current step must belong to this plan and be in progress'; END IF;
 END IF;
 IF NEW.status='Completed' THEN
  IF EXISTS(SELECT 1 FROM delivery_blocks WHERE study_session_id=NEW.id AND status IN ('Allocated','Delivered')) THEN RAISE EXCEPTION 'LEARNING_PROGRESS_INCOMPLETE: keep unfinished answers open'; END IF;
  NEW.completed_at=COALESCE(NEW.completed_at,CURRENT_TIMESTAMP);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER study_session_progress_guard BEFORE INSERT OR UPDATE OR DELETE ON study_sessions FOR EACH ROW EXECUTE FUNCTION guard_study_session_progress();

CREATE FUNCTION guard_study_activity_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE activity learning_activity_versions; step learning_activity_steps; planned student_plan_steps; session_row study_sessions;
BEGIN
 IF NEW.activity_step_id IS NULL THEN
  IF NEW.plan_step_id IS NOT NULL THEN RAISE EXCEPTION 'LEARNING_PROGRESS_SCOPE: plan step needs an activity step'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO session_row FROM study_sessions WHERE id=NEW.study_session_id FOR UPDATE;
 SELECT * INTO planned FROM student_plan_steps WHERE id=session_row.current_plan_step_id;
 SELECT * INTO step FROM learning_activity_steps WHERE id=NEW.activity_step_id;
 SELECT * INTO activity FROM learning_activity_versions WHERE id=planned.activity_version_id;
 IF session_row.status IS DISTINCT FROM 'Running' OR planned.status IS DISTINCT FROM 'InProgress' OR planned.plan_id IS DISTINCT FROM session_row.plan_id OR
    step.activity_version_id IS DISTINCT FROM planned.activity_version_id OR step.kind NOT IN ('Practice','Review') OR step.question_set_version_id IS DISTINCT FROM NEW.question_set_version_id OR
    activity.sealed_at IS NULL OR activity.review_status NOT IN ('Approved','Retired') THEN RAISE EXCEPTION 'LEARNING_PROGRESS_SCOPE: deliver only the pinned activity step of this session'; END IF;
 NEW.plan_step_id=planned.id; NEW.policy_snapshot_json=activity.policy_json;
 RETURN NEW;
END $$;
-- Runs before the general delivery guard so it can validate the canonical lesson policy.
CREATE TRIGGER a_study_activity_delivery_guard BEFORE INSERT ON delivery_blocks FOR EACH ROW EXECUTE FUNCTION guard_study_activity_delivery();

""";
}
