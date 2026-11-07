using Npgsql;

internal static class NativeDeliveryAcceptance
{
    internal static async Task RunAsync(NpgsqlConnection cn, long bank, long practice, long coordinator, long student, int skill, long set, long stimulus, string kind)
    {
        var blueprint = await Id(cn, $@"
            INSERT INTO placement_blueprint_versions(code,version_number,bank_id,scope_key,status,schema_version,algorithm_version,coverage_json,routing_json,stopping_policy_json,time_policy_json,release_policy_json,created_by,created_at,updated_at)
            VALUES('synthetic:{kind}',1,{bank},'synthetic:{kind}','Draft',1,'','{{}}','{{}}','{{}}','{{}}','{{}}',{coordinator},now(),now()) RETURNING id
            ");
        await Reject(cn, $"UPDATE placement_blueprint_versions SET status='Published' WHERE id={blueprint}", "BLUEPRINT_INCOMPLETE");
        // These are fixture values, not product defaults or claimed CAT thresholds.
        await Exec(cn, $@"
            UPDATE placement_blueprint_versions SET algorithm_version='synthetic-rule-v1',coverage_json='{{""skillAreaIds"":[{skill}]}}',routing_json='{{""pilotMode"":false}}',stopping_policy_json='{{""minItems"":1,""maxItems"":12}}',time_policy_json='{{""audio"":{{""allowedPlays"":2}}}}',release_policy_json='{{""mode"":""None""}}' WHERE id={blueprint};
            UPDATE placement_blueprint_versions SET status='Published' WHERE id={blueprint};
            ");
        await Reject(cn, $"UPDATE placement_blueprint_versions SET algorithm_version='rewrite' WHERE id={blueprint}", "BLUEPRINT_IMMUTABLE");
        var assessment = await Id(cn, $"INSERT INTO assessments(title,purpose,status,bank_id,created_by) VALUES('Synthetic adaptive holder {kind}','placement','published',{bank},{coordinator}) RETURNING assessment_id");
        await Exec(cn, $"INSERT INTO assessment_delivery_configs(assessment_id,blueprint_version_id,created_at,updated_at) VALUES({assessment},{blueprint},now(),now())");
        var attempt = await Id(cn, $"INSERT INTO assessment_attempts(assessment_id,student_id,status,started_at) VALUES({assessment},{student},'in_progress',now()) RETURNING attempt_id");
        await Exec(cn, $"INSERT INTO attempt_delivery_snapshots(attempt_id,blueprint_version_id,algorithm_version,policy_snapshot_json,progress_revision,created_at,updated_at) VALUES({attempt},{blueprint},'client-supplied','{{\"tampered\":true}}',0,now(),now())");
        Require(Convert.ToString(await Scalar(cn, $"SELECT algorithm_version FROM attempt_delivery_snapshots WHERE attempt_id={attempt}")) == "synthetic-rule-v1", "Snapshot did not retain canonical server policy.");
        await Reject(cn, $"UPDATE attempt_delivery_snapshots SET policy_snapshot_json='{{}}' WHERE attempt_id={attempt}", "DELIVERY_SNAPSHOT_IMMUTABLE");
        var block = await Id(cn, $"INSERT INTO delivery_blocks(assessment_attempt_id,sequence_no,question_set_version_id,policy_snapshot_json,idempotency_key,selected_at,status,revision,created_at,updated_at) VALUES({attempt},1,{set},'{{}}','first',now(),'Allocated',0,now(),now()) RETURNING id");
        await Reject(cn, $"UPDATE delivery_blocks SET status='Delivered' WHERE id={block}", "DELIVERY_INCOMPLETE");
        await Reject(cn, $"INSERT INTO delivery_items(block_id,question_version_id,sequence_no,max_points_snapshot,option_order_json,selection_reason_json,created_at,updated_at) SELECT {block},question_version_id,display_order+1,1,'[\"not-an-option\"]','{{}}',now(),now() FROM question_set_items WHERE set_version_id={set} ORDER BY display_order LIMIT 1", "DELIVERY_OPTIONS_MISMATCH");
        await Exec(cn, $@"
            INSERT INTO delivery_items(block_id,question_version_id,sequence_no,max_points_snapshot,option_order_json,selection_reason_json,created_at,updated_at)
            SELECT {block},i.question_version_id,i.display_order+1,q.max_points,(SELECT jsonb_agg(o.option_key ORDER BY o.display_order DESC) FROM question_version_options o WHERE o.question_version_id=q.id),'{{}}',now(),now()
            FROM question_set_items i JOIN question_content_versions q ON q.id=i.question_version_id WHERE i.set_version_id={set} ORDER BY i.display_order;
            UPDATE delivery_blocks SET status='Delivered' WHERE id={block};
            ");
        await Reject(cn, $"UPDATE delivery_blocks SET question_set_version_id={set}+100000 WHERE id={block}", "DELIVERY_SNAPSHOT_IMMUTABLE");
        await Reject(cn, $"UPDATE delivery_items SET option_order_json='[]' WHERE block_id={block}", "DELIVERY_SNAPSHOT_IMMUTABLE");
        var items = new List<(long Id, long Version)>();
        await using (var cmd = new NpgsqlCommand($"SELECT id,question_version_id FROM delivery_items WHERE block_id={block} ORDER BY sequence_no", cn))
        await using (var rows = await cmd.ExecuteReaderAsync()) while (await rows.ReadAsync()) items.Add((rows.GetInt64(0), rows.GetInt64(1)));
        foreach (var item in items)
        {
            await Exec(cn, $"INSERT INTO delivery_response_drafts(delivery_item_id,response_json,revision,created_at,updated_at) VALUES({item.Id},'{{}}',0,now(),now()); UPDATE delivery_response_drafts SET revision=1 WHERE delivery_item_id={item.Id}");
            var response = await Id(cn, $"INSERT INTO delivery_responses(delivery_item_id,question_version_id,response_payload_json,submitted_at,assistance_flags_json,created_at,updated_at) VALUES({item.Id},{item.Version},'{{}}',now(),'{{}}',now(),now()) RETURNING id");
            await Reject(cn, $"INSERT INTO response_selected_options(response_id,question_version_id,option_key,created_at,updated_at) VALUES({response},{item.Version},'invalid',now(),now())", "23503");
            await Exec(cn, $"INSERT INTO response_selected_options(response_id,question_version_id,option_key,created_at,updated_at) VALUES({response},{item.Version},'a',now(),now())");
            await Reject(cn, $"UPDATE delivery_responses SET response_payload_json='{{\"edited\":true}}' WHERE id={response}", "DELIVERY_RESPONSE_IMMUTABLE");
            await Reject(cn, $"INSERT INTO response_evaluations(response_id,revision_number,grading_policy_version,evaluator_kind,state,earned_points,max_points,feedback_json,is_current,created_at,updated_at) VALUES({response},1,'objective-v1','System','Published',0,1,'{{}}',true,now(),now())", "DELIVERY_SCORE_MISMATCH");
            await Reject(cn, $"INSERT INTO response_evaluations(response_id,revision_number,grading_policy_version,evaluator_kind,state,earned_points,max_points,feedback_json,is_current,created_at,updated_at) VALUES({response},1,'objective-v1','AI','Published',1,1,'{{}}',true,now(),now())", "ck_evaluation_authority");
            await Exec(cn, $"INSERT INTO response_evaluations(response_id,revision_number,grading_policy_version,evaluator_kind,state,earned_points,max_points,feedback_json,is_current,created_at,updated_at) VALUES({response},1,'objective-v1','System','Published',1,1,'{{}}',true,now(),now())");
            await Reject(cn, $"UPDATE delivery_response_drafts SET response_json='{{\"late\":true}}' WHERE delivery_item_id={item.Id}", "DELIVERY_RESPONSE_IMMUTABLE");
            await Reject(cn, $"INSERT INTO delivery_responses(delivery_item_id,question_version_id,response_payload_json,submitted_at,assistance_flags_json,created_at,updated_at) VALUES({item.Id},{item.Version},'{{}}',now(),'{{}}',now(),now())", "23505");
        }
        await Reject(cn, $"INSERT INTO student_content_exposures(student_id,block_id,question_family_id,delivered_at,created_at,updated_at) SELECT {coordinator},{block},family_id,now(),now(),now() FROM question_content_versions WHERE id={items[0].Version}", "DELIVERY_SCOPE_MISMATCH");
        await Exec(cn, $"INSERT INTO student_content_exposures(student_id,block_id,question_family_id,delivered_at,created_at,updated_at) SELECT {student},{block},family_id,now(),now(),now() FROM question_content_versions WHERE id={items[0].Version}");
        if (kind == "Listening")
        {
            await Exec(cn, $"INSERT INTO content_audio_accesses(block_id,stimulus_version_id,request_key,grant_number,status,requested_at,created_at,updated_at) VALUES({block},{stimulus},'failed',1,'Failed',now(),now(),now()),({block},{stimulus},'first',1,'Granted',now(),now(),now()),({block},{stimulus},'second',2,'Granted',now(),now(),now())");
            await Reject(cn, $"INSERT INTO content_audio_accesses(block_id,stimulus_version_id,request_key,grant_number,status,requested_at,created_at,updated_at) VALUES({block},{stimulus},'third',3,'Granted',now(),now(),now())", "DELIVERY_AUDIO_LIMIT");
        }
        await Exec(cn, $"UPDATE delivery_blocks SET status='Submitted',revision=1 WHERE id={block}");
        await Reject(cn, $"UPDATE delivery_blocks SET status='Delivered' WHERE id={block}", "DELIVERY_STATE_CONFLICT");
        await Reject(cn, $"INSERT INTO delivery_blocks(assessment_attempt_id,sequence_no,question_set_version_id,policy_snapshot_json,idempotency_key,selected_at,status,revision,created_at,updated_at) VALUES({attempt},2,{set},'{{}}','first',now(),'Allocated',0,now(),now())", "23505");
        await Exec(cn, $"INSERT INTO result_estimates(attempt_id,revision_number,is_current,schema_version,estimation_status,method_version,estimated_scope_json,evidence_summary_json,created_at,updated_at) VALUES({attempt},1,true,2,'InsufficientEvidence','synthetic-v1','{{}}','{{}}',now(),now())");
        Require(await Scalar(cn, $"SELECT estimated_cefr FROM result_estimates WHERE attempt_id={attempt}") is DBNull, "Unknown estimate acquired a fabricated CEFR.");
        await Reject(cn, $"INSERT INTO result_estimates(attempt_id,revision_number,is_current,schema_version,estimation_status,earned_points,method_version,estimated_scope_json,evidence_summary_json,created_at,updated_at) VALUES({attempt},2,false,2,'Provisional',1,'synthetic-v1','{{}}','{{}}',now(),now())", "ck_estimate_points");
        await Reject(cn, $"INSERT INTO result_estimates(attempt_id,revision_number,is_current,schema_version,estimation_status,estimated_cefr,method_version,estimated_scope_json,evidence_summary_json,created_at,updated_at) VALUES({attempt},2,false,2,'InsufficientEvidence','A1','synthetic-v1','{{}}','{{}}',now(),now())", "ck_estimate_cefr");
        await Reject(cn, $"UPDATE result_estimates SET estimated_cefr='A1' WHERE attempt_id={attempt}", "DELIVERY_EVALUATION_IMMUTABLE");
        var session = await Id(cn, $"INSERT INTO study_sessions(student_id,status,started_at,last_active_at,revision,created_at,updated_at) VALUES({student},'Running',now(),now(),0,now(),now()) RETURNING id");
        await Reject(cn, $"INSERT INTO delivery_blocks(study_session_id,sequence_no,question_set_version_id,policy_snapshot_json,idempotency_key,selected_at,status,revision,created_at,updated_at) VALUES({session},1,{set},'{{}}','foreign-placement',now(),'Allocated',0,now(),now())", "DELIVERY_SCOPE_MISMATCH");
        Console.WriteLine($"PASS: {kind} delivery policy snapshots, exact group/options, server answer-key score, immutable responses/results, idempotency and {(kind == "Listening" ? "shared audio limits" : "purpose isolation")}.");
    }
    private static void Require(bool ok, string message) { if (!ok) throw new InvalidOperationException(message); }
    private static async Task<object?> Scalar(NpgsqlConnection cn, string sql) { await using var cmd = new NpgsqlCommand(sql, cn); return await cmd.ExecuteScalarAsync(); }
    private static async Task<long> Id(NpgsqlConnection cn, string sql) => Convert.ToInt64(await Scalar(cn, sql));
    private static async Task Exec(NpgsqlConnection cn, string sql) { await using var cmd = new NpgsqlCommand(sql, cn); await cmd.ExecuteNonQueryAsync(); }
    private static async Task Reject(NpgsqlConnection cn, string sql, string code)
    {
        try { await Exec(cn, sql); }
        catch (PostgresException e) when (e.SqlState == code || e.MessageText.Contains(code, StringComparison.Ordinal) || e.ConstraintName?.Contains(code, StringComparison.Ordinal) == true) { return; }
        throw new InvalidOperationException("Expected database rejection: " + code);
    }
}
