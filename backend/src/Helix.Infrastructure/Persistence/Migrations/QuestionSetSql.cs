namespace Helix.Infrastructure.Persistence.Migrations;

internal static class QuestionSetSql
{
    internal const string Guards = """
        CREATE FUNCTION catalog_set_digest(v jsonb) RETURNS text LANGUAGE sql STABLE AS $$
         SELECT encode(sha256(convert_to(jsonb_build_object(
           'content',v-ARRAY['id','created_at','updated_at','review_status','eligibility_status','sealed_at','is_current_for_selection','content_hash'],
           'members',(SELECT jsonb_agg(jsonb_build_object('question_version',q.id,'hash',q.content_hash,'position',i.display_order) ORDER BY i.display_order)
             FROM question_set_items i JOIN question_content_versions q ON q.id=i.question_version_id WHERE i.set_version_id=(v->>'id')::bigint),
           'stimulus_hash',(SELECT content_hash FROM content_stimulus_versions WHERE id=(v->>'stimulus_version_id')::bigint)
         )::text,'UTF8')),'hex')
        $$;
        
        CREATE FUNCTION guard_catalog_set() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE member_row question_content_versions;
        BEGIN
         IF TG_OP='DELETE' THEN RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: retire the group instead'; END IF;
         IF TG_OP='INSERT' THEN
           IF NEW.review_status<>'Draft' OR NEW.sealed_at IS NOT NULL OR NEW.is_current_for_selection THEN RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: store a draft group first'; END IF;
           RETURN NEW;
         END IF;
         IF (NEW.set_key,NEW.bank_id,NEW.version_number) IS DISTINCT FROM (OLD.set_key,OLD.bank_id,OLD.version_number) THEN
           RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: group identity is fixed';
         END IF;
         IF OLD.sealed_at IS NOT NULL AND (to_jsonb(OLD)-ARRAY['review_status','eligibility_status','updated_at','is_current_for_selection']) IS DISTINCT FROM
            (to_jsonb(NEW)-ARRAY['review_status','eligibility_status','updated_at','is_current_for_selection']) THEN
           RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: create a successor group';
         END IF;
         IF OLD.review_status IN ('Approved','NeedsChanges','Retired') AND NEW.review_status NOT IN (OLD.review_status,'Retired') THEN
           RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: reviewed groups cannot be reopened';
         END IF;
         IF NEW.review_status='InReview' AND OLD.review_status='Draft' THEN
           IF EXISTS(SELECT q.question_id FROM question_set_items i JOIN question_content_versions q ON q.id=i.question_version_id WHERE i.set_version_id=NEW.id GROUP BY q.question_id HAVING count(*)>1) THEN
             RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: a group cannot contain multiple versions of one question';
           END IF;
           IF length(trim(NEW.title))=0 OR NOT EXISTS(SELECT 1 FROM question_set_items WHERE set_version_id=NEW.id) THEN
             RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: group needs a title and members';
           END IF;
           IF NEW.stimulus_version_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM content_stimulus_versions sv JOIN content_stimuli s ON s.id=sv.stimulus_id
               WHERE sv.id=NEW.stimulus_version_id AND s.bank_id=NEW.bank_id) THEN RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: group stimulus belongs to another catalog'; END IF;
           FOR member_row IN SELECT v.* FROM question_set_items i JOIN question_content_versions v ON v.id=i.question_version_id
               WHERE i.set_version_id=NEW.id ORDER BY v.id FOR UPDATE OF v LOOP
             IF member_row.stimulus_version_id IS DISTINCT FROM NEW.stimulus_version_id THEN RAISE EXCEPTION 'QUESTION_SCOPE_MISMATCH: members must share the group stimulus'; END IF;
             IF member_row.review_status='Draft' THEN UPDATE question_content_versions SET review_status='InReview' WHERE id=member_row.id;
             ELSIF member_row.review_status NOT IN ('InReview','Approved') THEN RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: use a new draft for unreviewed or retired legacy content'; END IF;
           END LOOP;
           NEW.sealed_at=CURRENT_TIMESTAMP;
           NEW.content_hash=catalog_set_digest(to_jsonb(NEW));
         END IF;
         IF NEW.review_status='Approved' AND OLD.review_status<>'Approved' THEN
           IF OLD.review_status<>'InReview' OR NEW.sealed_at IS NULL OR
             EXISTS(SELECT 1 FROM question_set_items i JOIN question_content_versions q ON q.id=i.question_version_id WHERE i.set_version_id=NEW.id AND q.review_status<>'Approved') THEN
             RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: all sealed members must be approved';
           END IF;
           IF NOT EXISTS(SELECT 1 FROM (SELECT * FROM question_set_review_decisions WHERE set_version_id=NEW.id ORDER BY created_at DESC,id DESC LIMIT 1) d
             JOIN users u ON u.user_id=d.reviewer_id WHERE d.decision='Approved' AND d.content_hash=NEW.content_hash AND u.role='coordinator' AND u.status='active') THEN
             RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: keep the latest matching authorized group review';
           END IF;
         END IF;
         IF NEW.review_status='NeedsChanges' AND OLD.review_status NOT IN ('InReview','NeedsChanges') THEN
           RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: only an in-review group can be returned';
         END IF;
         IF NEW.is_current_for_selection AND (NEW.sealed_at IS NULL OR
           EXISTS(SELECT 1 FROM question_set_items i JOIN question_content_versions q ON q.id=i.question_version_id WHERE i.set_version_id=NEW.id
             AND (q.review_status<>'Approved' OR q.eligibility_status NOT IN ('Pilot','Eligible') OR (NEW.eligibility_status='Eligible' AND q.eligibility_status<>'Eligible')))) THEN
           RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: member eligibility must support the group';
         END IF;
         RETURN NEW;
        END $$;
        CREATE TRIGGER question_set_guard BEFORE INSERT OR UPDATE OR DELETE ON question_set_versions FOR EACH ROW EXECUTE FUNCTION guard_catalog_set();
        
        CREATE FUNCTION guard_catalog_set_item() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE parent_id bigint; old_parent bigint;
        BEGIN
         IF TG_OP='DELETE' THEN parent_id=OLD.set_version_id; ELSE parent_id=NEW.set_version_id; END IF;
         IF TG_OP='UPDATE' THEN old_parent=OLD.set_version_id; END IF;
         PERFORM id FROM question_set_versions WHERE id IN (parent_id,old_parent) ORDER BY id FOR UPDATE;
         IF EXISTS(SELECT 1 FROM question_set_versions WHERE id IN (parent_id,old_parent) AND (sealed_at IS NOT NULL OR review_status<>'Draft')) THEN
           RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: sealed group membership is frozen';
         END IF;
         IF TG_OP='DELETE' THEN RETURN OLD; END IF;
         RETURN NEW;
        END $$;
        CREATE TRIGGER question_set_items_guard BEFORE INSERT OR UPDATE OR DELETE ON question_set_items FOR EACH ROW EXECUTE FUNCTION guard_catalog_set_item();
        
        CREATE FUNCTION guard_catalog_set_review() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE actual_hash text; sealed timestamptz; parent_status text;
        BEGIN
         IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'QUESTION_VERSION_IMMUTABLE: group reviews are append-only'; END IF;
         SELECT content_hash,sealed_at,review_status INTO actual_hash,sealed,parent_status FROM question_set_versions WHERE id=NEW.set_version_id FOR UPDATE;
         IF (NEW.decision IN ('Approved','NeedsChanges') AND parent_status<>'InReview') OR
           (NEW.decision='Retired' AND parent_status<>'Retired') OR sealed IS NULL OR NEW.content_hash IS DISTINCT FROM actual_hash OR length(NEW.content_hash)<>64 OR
           NOT EXISTS(SELECT 1 FROM users WHERE user_id=NEW.reviewer_id AND role='coordinator' AND status='active') THEN
           RAISE EXCEPTION 'QUESTION_REVIEW_INCOMPLETE: reviewer and sealed group hash must match';
         END IF;
         RETURN NEW;
        END $$;
        CREATE TRIGGER question_set_reviews_guard BEFORE INSERT OR UPDATE OR DELETE ON question_set_review_decisions FOR EACH ROW EXECUTE FUNCTION guard_catalog_set_review();
        
        CREATE FUNCTION catalog_set_is_eligible(set_id bigint,pilot boolean DEFAULT false,pinned boolean DEFAULT false) RETURNS boolean LANGUAGE sql STABLE AS $$
         SELECT EXISTS(SELECT 1 FROM question_set_versions s JOIN catalog_banks cb ON cb.bank_id=s.bank_id JOIN question_banks b ON b.bank_id=s.bank_id
          WHERE s.id=set_id AND cb.status='Active' AND b.type IN ('placement','practice') AND s.review_status='Approved' AND (s.is_current_for_selection OR pinned)
          AND (s.eligibility_status='Eligible' OR (pilot AND b.type='placement' AND s.eligibility_status='Pilot'))
          AND EXISTS(SELECT 1 FROM question_set_items WHERE set_version_id=s.id)
          AND NOT EXISTS(SELECT 1 FROM question_set_items i JOIN question_content_versions q ON q.id=i.question_version_id JOIN question_families f ON f.id=q.family_id
            WHERE i.set_version_id=s.id AND (q.review_status<>'Approved' OR
              NOT(q.eligibility_status='Eligible' OR (pilot AND b.type='placement' AND q.eligibility_status='Pilot')) OR
              (b.type='placement' AND f.protected_purpose<>'Placement') OR (b.type='practice' AND f.protected_purpose<>'None') OR
              NOT EXISTS(SELECT 1 FROM question_objectives qo JOIN learning_objectives o ON o.id=qo.objective_id WHERE qo.question_version_id=q.id AND qo.is_primary AND o.is_active) OR
              NOT EXISTS(SELECT 1 FROM question_topics qt JOIN content_topics t ON t.id=qt.topic_id WHERE qt.question_version_id=q.id AND t.is_active)))
          AND (s.stimulus_version_id IS NULL OR EXISTS(SELECT 1 FROM content_stimulus_versions sv JOIN content_stimuli st ON st.id=sv.stimulus_id
              WHERE sv.id=s.stimulus_version_id AND sv.sealed_at IS NOT NULL AND st.status IN ('Draft','Active'))))
        $$;
        """;
}
