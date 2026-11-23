import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
async function main(){
const repo=fileURLToPath(new URL('../../../',import.meta.url));
const files=await fs.readdir(repo+'/backend/src/Helix.Infrastructure/Persistence/Migrations');
// This small fixture represents only the baseline before the catalog foundation.
const foundation=files.find(n=>/^\d{14}_AddQuestionCatalogFoundation\.cs$/.test(n));
if(!foundation) throw new Error('Catalog foundation migration not found.');
const known=files.filter(n=>/^\d{14}_.*\.cs$/.test(n)&&!n.endsWith('.Designer.cs')&&n<foundation).map(n=>n.slice(0,-3));
if(!process.argv[2]) throw new Error('Pass the generated catalog SQL path.');
const sql=await fs.readFile(process.argv[2],'utf8');
async function baseline(db){
 await db.exec(`
 CREATE TABLE "__EFMigrationsHistory"("MigrationId" varchar(150) PRIMARY KEY,"ProductVersion" varchar(32) NOT NULL);
 CREATE TABLE users(user_id bigint PRIMARY KEY,role text NOT NULL,status text NOT NULL);
 CREATE TABLE skill_areas(skill_area_id integer PRIMARY KEY,name text NOT NULL);
 CREATE TABLE materials(material_id bigint PRIMARY KEY);
 CREATE TABLE question_banks(bank_id bigint PRIMARY KEY,type text NOT NULL,owner_id bigint REFERENCES users(user_id));
 CREATE TABLE questions(question_id bigint PRIMARY KEY,bank_id bigint REFERENCES question_banks(bank_id),skill_area_id integer REFERENCES skill_areas(skill_area_id),level text,type text,content text,points numeric,visibility text,allowed_plays integer,audio_storage_key text,audio_transcript text,created_by bigint,created_at timestamptz,updated_at timestamptz);
 CREATE TABLE question_options(option_id bigint PRIMARY KEY,question_id bigint REFERENCES questions(question_id),content text,is_correct boolean,display_order integer);
 CREATE TABLE attempt_answers(answer_id bigint PRIMARY KEY,selected_option_ids text,score_awarded numeric);
 CREATE TABLE assessment_results(result_id bigint PRIMARY KEY,total_score numeric,cefr_level text);
 INSERT INTO users VALUES(1,'coordinator','active'),(2,'student','active'),(3,'mentor','active');
 INSERT INTO skill_areas VALUES(1,'Grammar');
 INSERT INTO question_banks VALUES(10,'placement',1),(20,'practice',1),(30,'class',3),(40,'practice',2);
 INSERT INTO questions VALUES(1,10,1,'beginner','single_choice','Old placement',1,'public',2,'audio/source.ogg','Old transcript',1,now(),now()),(2,10,1,'elementary','multiple_choice','Second placement',1,'public',0,NULL,NULL,1,now(),now()),(3,20,1,'beginner','single_choice','Practice',1,'public',0,NULL,NULL,1,now(),now()),(4,30,1,'beginner','single_choice','Class',1,'public',0,NULL,NULL,3,now(),now());
 INSERT INTO question_options SELECT q*10+p,q,CASE p WHEN 1 THEN 'Right' ELSE 'Wrong' END,p=1,p-1 FROM generate_series(1,4) q CROSS JOIN generate_series(1,2) p;
 INSERT INTO attempt_answers VALUES(1,'[11]',1); INSERT INTO assessment_results VALUES(1,1,'a1');
 `);
 for(const id of known) await db.query('INSERT INTO "__EFMigrationsHistory" VALUES($1,$2)',[id,'10.0.4']);
}
const db=await PGlite.create();
try {
 await baseline(db);
 const tables=['questions','question_options','question_banks','attempt_answers','assessment_results'];
 const before={}; for(const table of tables) before[table]=(await db.query(`SELECT * FROM ${table} ORDER BY 1`)).rows;
 await db.exec(sql);
 for(const table of tables) assert.deepEqual((await db.query(`SELECT * FROM ${table} ORDER BY 1`)).rows,before[table]);
 assert.equal((await db.query('SELECT * FROM question_content_versions')).rows.length,4);
 assert.equal((await db.query('SELECT * FROM catalog_banks')).rows.length,2);
 assert.ok((await db.query('SELECT review_status,target_cefr FROM question_content_versions')).rows.every(v=>v.review_status==='LegacyUnreviewed'&&v.target_cefr===null));
 assert.equal((await db.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_name IN ('content_stimuli','question_set_versions','question_set_items','question_set_review_decisions')")).rows[0].n,4);
 await assert.rejects(()=>db.exec("UPDATE question_content_versions SET prompt='tamper' WHERE question_id=1"),/QUESTION_VERSION_IMMUTABLE/);
 console.log('PASS: catalog/group SQL smoke check and unchanged legacy rows. Run --native for full source-chain/concurrency coverage.');
} finally { await db.close(); }
const mismatch=await PGlite.create();
try {
 await baseline(mismatch);
 await mismatch.exec(`INSERT INTO "__EFMigrationsHistory" VALUES('99999999999999_TestOnly','10.0.4')`);
 await assert.rejects(()=>mismatch.exec(sql),/DATABASE_BASELINE_MISMATCH/);
 await mismatch.exec('ROLLBACK');
 assert.equal((await mismatch.query("SELECT to_regclass('public.catalog_banks') n")).rows[0].n,null);
 console.log('PASS: unknown migration history rejected before catalog DDL.');
} finally { await mismatch.close(); }

}
main().catch(error=>{
 console.error('FAIL:',error.message);
 process.exitCode=1;
});
