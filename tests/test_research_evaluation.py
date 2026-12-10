"""End-to-end API tests with temporary storage, synthetic fixtures and mocked identity/model calls."""
import json
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

os.environ.setdefault('STORAGE_BACKEND','local')
os.environ.setdefault('LOCAL_STORAGE_ROOT',str(Path(tempfile.gettempdir())/'qai-test-bootstrap'))
from fastapi.testclient import TestClient
from backend import main, evaluation_routes
from backend.evaluation import EvaluationService, report_markdown, validate_reference
from backend.evaluation_schemas import DatasetImport, ReviewCreate
from backend.schemas import SimulationRequest
from backend.services import ResearchBackendService
from backend.storage import LocalJsonStorage, SupabaseStorage
from scripts.evaluate_research import run_harness, DEFAULT_THEMES

FIXTURE = Path(__file__).resolve().parent.parent/'datasets'/'synthetic-evaluation.json'

class EvaluationIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.service=ResearchBackendService(LocalJsonStorage(Path(self.tmp.name)))
        self.evaluator=EvaluationService(self.service)
        self.owner=str(uuid4()); self.reviewer=str(uuid4()); self.other=str(uuid4())
        self.identity=self.owner
        self.study=self.service.save_study({'name':'Synthetic service access'},self.owner)['id']
        self.client=TestClient(main.app)
        main.app.dependency_overrides[main.get_service]=lambda:self.service
        self.addCleanup(main.app.dependency_overrides.clear)
        for module in (main,evaluation_routes):
            mocked=patch.object(module,'require_authenticated_user',side_effect=lambda request:SimpleNamespace(user_id=self.identity))
            mocked.start(); self.addCleanup(mocked.stop)
        self.network=patch('backend.services.openai.OpenAI')
        self.model=self.network.start(); self.addCleanup(self.network.stop)
        self.data=self.evaluator.import_dataset(self.study,self.owner,DatasetImport.model_validate_json(FIXTURE.read_text()).model_dump())
        ids=self.data['interviews']
        self.ref=next(i['id'] for i in ids if i['kind']=='reference')
        self.ai=next(i['id'] for i in ids if i['kind']=='ai')
        comparison=self.client.post('/api/comparisons',json={'transcript_id':self.ref,'simulation_id':self.ai,'study_id':self.study})
        self.assertEqual(comparison.status_code,200,comparison.text)
        result=self.client.post(f'/api/studies/{self.study}/evaluations',json={'comparison_id':comparison.json()['id'],'themes':DEFAULT_THEMES})
        self.assertEqual(result.status_code,200,result.text)
        self.evaluation=result.json(); self.eid=self.evaluation['id']
        self.evidence=self.evaluation['automated_assessment']['themes'][0]['reference_evidence'][0]

    def test_full_review_and_report_roundtrip(self):
        annotation=self.client.post(f'/api/evaluations/{self.eid}/annotations',json={'evidence':self.evidence,'note':'Transport access appears in the reference.'})
        self.assertEqual(annotation.status_code,200,annotation.text)
        code=self.client.post(f'/api/evaluations/{self.eid}/codes',json={'first_order_concept':'Bus costs','second_order_theme':'Travel','aggregate_dimension':'Access barriers','evidence':[self.evidence]})
        self.assertEqual(code.status_code,200,code.text)
        review=self.client.post(f'/api/evaluations/{self.eid}/reviews',json={'target_code_id':code.json()['id'],'decision':'accept','note':'Supported by the selected excerpt.','reviewer_user_id':self.other})
        self.assertEqual(review.status_code,200,review.text)
        self.assertEqual(review.json()['reviewer_user_id'],self.owner)
        judgment=self.client.post(f'/api/evaluations/{self.eid}/reviews',json={'decision':'judgment','scores':{'thematic_coverage':2},'note':'Childcare is missing from the AI fixture.','evidence':[self.evidence]})
        self.assertEqual(judgment.status_code,200,judgment.text)
        report=self.client.get(f'/api/evaluations/{self.eid}/exports/md')
        self.assertEqual(report.status_code,200,report.text)
        self.assertIn('Childcare is missing',report.text)
        self.assertIn('AI-generated material',report.text)
        self.assertIn('No equivalence',report.text)
        export=self.client.get(f'/api/evaluations/{self.eid}/exports/json').json()
        self.assertEqual(len(export['reviews']),2)
        self.assertEqual(len(export['annotations']),1)
        for code in export['codes']:
            for ref in code['evidence']: validate_reference(ref,export['sources'])
        self.assertIn('no-store',report.headers['cache-control'])
        self.model.assert_not_called()

    def test_independent_reviewers_disagree_and_revise_without_erasing_history(self):
        code=self.evaluator.code(self.eid,self.owner,{'first_order_concept':'Bus','second_order_theme':'Travel','aggregate_dimension':'Access','evidence':[self.evidence]})
        self.evaluator.review(self.eid,self.owner,ReviewCreate(target_code_id=code['id'],decision='accept',note='Supported.').model_dump())
        self.evaluator.grant_reviewer(self.study,self.owner,self.reviewer)
        self.identity=self.reviewer
        response=self.client.post(f'/api/evaluations/{self.eid}/reviews',json={'target_code_id':code['id'],'decision':'reject','note':'I interpret this differently.'})
        self.assertEqual(response.status_code,200,response.text)
        workspace=self.client.get(f'/api/evaluations/{self.eid}').json()
        self.assertEqual(len(workspace['disagreements']),1)
        self.assertEqual(len(workspace['reviews']),2)
        self.client.post(f'/api/evaluations/{self.eid}/reviews',json={'target_code_id':code['id'],'decision':'accept','note':'Revised after rereading.'})
        workspace=self.client.get(f'/api/evaluations/{self.eid}').json()
        self.assertEqual(len(workspace['reviews']),3)
        self.assertEqual(len(workspace['current_reviews']),2)
        self.assertEqual(workspace['disagreements'],[])

    def test_permission_boundaries_and_revocation(self):
        self.identity=self.other
        self.assertEqual(self.client.get(f'/api/evaluations/{self.eid}').status_code,403)
        self.assertEqual(self.client.get(f'/api/evaluations/{self.eid}/exports/json').status_code,403)
        self.identity=self.owner
        grant=self.client.post(f'/api/studies/{self.study}/reviewers',json={'reviewer_user_id':self.reviewer})
        self.assertEqual(grant.status_code,200)
        self.identity=self.reviewer
        self.assertEqual(self.client.get(f'/api/evaluations/{self.eid}').status_code,200)
        self.assertEqual(self.client.post(f'/api/studies/{self.study}/datasets/demo',json={}).status_code,403)
        self.assertEqual(self.client.post(f'/api/studies/{self.study}/reviewers',json={'reviewer_user_id':self.other}).status_code,403)
        self.identity=self.owner
        self.assertEqual(self.client.delete(f'/api/studies/{self.study}/reviewers/{self.reviewer}').status_code,200)
        self.identity=self.reviewer
        self.assertEqual(self.client.get(f'/api/evaluations/{self.eid}').status_code,403)

    def test_invalid_reference_and_foreign_code_fail(self):
        invalid={**self.evidence,'quote':'Invented quote'}
        self.assertEqual(self.client.post(f'/api/evaluations/{self.eid}/annotations',json={'evidence':invalid,'note':'Bad'}).status_code,400)
        self.assertEqual(self.client.post(f'/api/evaluations/{self.eid}/reviews',json={'target_code_id':str(uuid4()),'decision':'accept','note':'Foreign code'}).status_code,400)
        self.assertEqual(self.client.post(f'/api/evaluations/{self.eid}/reviews',json={'decision':'judgment','scores':{'thematic_coverage':3},'note':'No evidence'}).status_code,400)

    def test_public_export_blocked_even_with_synthetic_sources(self):
        response=self.client.get(f'/api/evaluations/{self.eid}/exports/json?audience=public')
        self.assertEqual(response.status_code,403)
        private=self.service.get_item('transcripts',self.ref,self.owner)
        private['public_demo_allowed']=False
        self.service.storage.upsert_item('transcripts',private)
        self.assertEqual(self.client.get(f'/api/evaluations/{self.eid}/exports/md?audience=public').status_code,403)

    def test_ai_suggestions_are_reused_from_comparison_and_gioia(self):
        comparison_id=self.evaluation['comparison_id']
        comparison=self.service.get_item('comparisons',comparison_id,self.owner)
        quote=self.evidence['quote']
        comparison['payload']['theme_review']=[{'dimension':'Access','theme':'Travel','first_order_concepts':['Bus costs'],'real_evidence':quote}, {'theme':'Fabrication','ai_evidence':'This quotation does not exist.'}]
        self.service.storage.upsert_item('comparisons',comparison)
        ai_source=self.evaluation['sources'][1]['content']
        self.service.storage.upsert_item('gioia_analyses',{'study_id':self.study,'owner_user_id':self.owner,'simulation_id':self.ai,'markdown':'Legacy retained','payload':{'theme_review':[{'dimension':'Access','theme':'Waiting','first_order_concepts':['Waiting time'],'ai_evidence':ai_source[-30:]}]}})
        result=self.evaluator.create(self.study,self.owner,{'comparison_id':comparison_id,'themes':DEFAULT_THEMES})
        self.assertEqual(len(result['codes']),2)
        self.assertTrue(all(c['origin']=='ai_suggested' for c in result['codes']))
        self.assertEqual(len(result['validation_warnings']),1)
        self.assertEqual(len(result['gioia_analysis_ids']),1)
        self.model.assert_not_called()

    def test_external_comparison_requires_both_source_permissions(self):
        self.client.patch(f'/api/transcripts/{self.ref}/permissions',json={'material_kind':'synthetic','permission_note':'Test-only external reuse authorization.','external_model_allowed':True})
        response=self.client.post('/api/comparisons',json={'transcript_id':self.ref,'simulation_id':self.ai,'study_id':self.study,'assessment_mode':'external'})
        self.assertEqual(response.status_code,404)
        self.model.assert_not_called()
        self.client.patch(f'/api/simulations/{self.ai}/permissions',json={'material_kind':'synthetic','permission_note':'Test-only external reuse authorization.','external_model_allowed':True})
        self.model.return_value.chat.completions.create.return_value=SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps({'theme_review':[{'theme':'Travel','ai_evidence':'Invented quote'}]})))])
        response=self.client.post('/api/comparisons',json={'transcript_id':self.ref,'simulation_id':self.ai,'study_id':self.study,'assessment_mode':'external'})
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json()['payload']['assessment_mode'],'external_ai_suggestions')
        self.assertEqual(len(response.json()['payload']['validation_warnings']),1)

    def test_unauthenticated_api_requests_stay_protected(self):
        from fastapi import HTTPException
        with patch.object(main,'require_authenticated_user',side_effect=HTTPException(401,'Authentication required.')):
            for path in (f'/api/evaluations/{self.eid}',f'/api/evaluations/{self.eid}/exports/json',f'/api/studies/{self.study}/evaluations'):
                self.assertEqual(self.client.get(path).status_code,401)

    def test_two_repetitions_are_independently_saved(self):
        persona=self.service.save_persona({'name':'Synthetic persona','study_id':self.study},self.owner)
        guide=self.service.save_question_guide('Synthetic guide',['How?'],self.owner,self.study)
        with patch('backend.services.simulate_interview',return_value=[{'question':'How?','answer':'Synthetic answer.'}]) as simulate:
            response=self.client.post('/api/simulations',json={'persona_id':persona['id'],'question_guide_id':guide['id'],'study_id':self.study,'repetitions':2,'inputs_authorized':True,'model':'mock-model'})
        self.assertEqual(response.status_code,200,response.text)
        records=response.json()['repetitions']
        self.assertEqual(len(records),2)
        self.assertEqual(simulate.call_count,2)
        self.assertNotEqual(records[0]['id'],records[1]['id'])
        self.assertEqual(records[0]['provenance']['batch_id'],records[1]['provenance']['batch_id'])
        self.assertEqual([r['provenance']['repetition'] for r in records],[1,2])

    def test_direct_transcript_and_file_upload_limits(self):
        with patch.object(self.service,'max_material_bytes',20):
            response=self.client.post('/api/transcripts',json={'study_id':self.study,'name':'Oversized','content':'x'*21})
            self.assertEqual(response.status_code,400)
        with patch.object(main.settings,'max_upload_bytes',20):
            response=self.client.post('/api/transcripts/extract-upload',files={'file':('reference.txt','x'*21,'text/plain')})
            self.assertEqual(response.status_code,413)
        self.assertEqual(self.client.post('/api/transcripts/extract-upload',files={'file':('reference.exe','text','application/octet-stream')}).status_code,415)

    def test_local_persona_and_guide_preparation_do_not_call_models(self):
        persona=self.client.post('/api/personas/extract',json={'text':'Fictional person, practical habits.','suggested_name':'Fictional'})
        self.assertEqual(persona.status_code,200,persona.text)
        self.assertEqual(persona.json()['original_text'],'Fictional person, practical habits.')
        guide=self.client.post('/api/question-guides/extract',json={'text':'1. How do you travel?\n2. What is difficult?'})
        self.assertEqual(guide.status_code,200,guide.text)
        self.assertEqual(guide.json(),['How do you travel?','What is difficult?'])
        unauthorized=self.client.post('/api/question-guides/extract',json={'text':'Private text','improve_with_ai':True})
        self.assertEqual(unauthorized.status_code,400)
        self.model.assert_not_called()

    def test_dataset_import_limits_and_original_counts(self):
        before=len(self.service.list_collection('transcripts',self.owner))
        invalid=json.loads(FIXTURE.read_text()); invalid['origin']='original_28x28'
        response=self.client.post(f'/api/studies/{self.study}/datasets/import',files={'file':('original.json',json.dumps(invalid),'application/json')})
        self.assertEqual(response.status_code,422)
        self.assertEqual(len(self.service.list_collection('transcripts',self.owner)),before)
        with patch.object(self.service,'max_material_bytes',50):
            oversized=self.client.post(f'/api/studies/{self.study}/datasets/import',files={'file':('large.json','x'*51,'application/json')})
        self.assertEqual(oversized.status_code,413)
        self.model.assert_not_called()

    def test_modify_code_preserves_original(self):
        original={'first_order_concept':'Bus','second_order_theme':'Travel','aggregate_dimension':'Access','evidence':[self.evidence]}
        code=self.evaluator.code(self.eid,self.owner,original)
        replacement={**original,'second_order_theme':'Transport affordability'}
        response=self.client.post(f'/api/evaluations/{self.eid}/reviews',json={'target_code_id':code['id'],'decision':'modify','modified_code':replacement,'note':'More precise wording.'})
        self.assertEqual(response.status_code,200,response.text)
        stored=self.service.storage.get_item('evaluation_codes',code['id'])
        self.assertEqual(stored['second_order_theme'],'Travel')
        self.assertEqual(response.json()['modified_code']['second_order_theme'],'Transport affordability')

    def test_html_export_escapes_research_content(self):
        self.evaluator.annotate(self.eid,self.owner,{'evidence':self.evidence,'note':'<script>alert(1)</script>'})
        response=self.client.get(f'/api/evaluations/{self.eid}/exports/html')
        self.assertEqual(response.status_code,200)
        self.assertNotIn('<script>',response.text)
        self.assertIn('&lt;script&gt;',response.text)

    def test_frozen_sources_do_not_drift_after_edits(self):
        original=self.evaluation['sources'][0]['content']
        transcript=self.service.get_item('transcripts',self.ref,self.owner); transcript['content']='Changed text'
        self.service.storage.upsert_item('transcripts',transcript)
        current=self.client.get(f'/api/evaluations/{self.eid}').json()
        self.assertEqual(current['sources'][0]['content'],original)
        validate_reference(self.evidence,current['sources'])

    def test_legacy_records_remain_readable_and_default_private(self):
        legacy=self.service.storage.upsert_item('transcripts',{'owner_user_id':self.owner,'study_id':self.study,'name':'Legacy','content':'Legacy private text','source_type':'text'})
        response=self.client.get('/api/transcripts',params={'study_id':self.study})
        self.assertEqual(response.status_code,200,response.text)
        row=next(i for i in response.json() if i['id']==legacy['id'])
        self.assertFalse(row['external_model_allowed'])
        self.assertEqual(row['material_kind'],'private')

class ReproducibilityTests(unittest.TestCase):
    def test_synthetic_harness_is_repeatable(self):
        manifest=json.loads(FIXTURE.read_text())
        a=run_harness(manifest,DEFAULT_THEMES); b=run_harness(manifest,DEFAULT_THEMES)
        self.assertEqual(a,b)
        self.assertEqual([r['assessment']['criteria']['thematic_coverage']['ratio'] for r in a['results']],[2/3,1])

    def test_versioned_prompt_history(self):
        from scripts.simulate_interviews import build_messages
        persona={'name':'Fictional','job':'Researcher','personality':'Practical'}
        history=[{'role':'user','content':'Q1'},{'role':'assistant','content':'A1'}]
        self.assertEqual(len(build_messages(persona,'Q2',{'prompt_version':'interview-v1'},history)),2)
        self.assertEqual(len(build_messages(persona,'Q2',{'prompt_version':'interview-v2'},history)),4)

    def test_repeated_runs_keep_full_provenance(self):
        with tempfile.TemporaryDirectory() as root:
            service=ResearchBackendService(LocalJsonStorage(Path(root)))
            study=service.save_study({'name':'Test'},'owner')['id']
            persona=service.save_persona({'name':'Fictional','age':30},'owner')
            persona['study_id']=study; service.storage.upsert_item('personas',persona)
            guide=service.save_question_guide('Guide',['How?'],'owner',study)
            with patch('backend.services.simulate_interview',return_value=[{'question':'How?','answer':'An example.','generation':{'messages':[{'role':'user','content':'Exact prompt'}]}}]):
                result=service.run_simulation(persona['id'],guide['id'],'owner',study_id=study,generation_options={'inputs_authorized':True,'model':'mock-model','prompt_version':'interview-v2'})
            self.assertEqual(result['provenance']['model'],'mock-model')
            self.assertIn('protocol_version',result['provenance'])
            self.assertIn('guide_snapshot',result['provenance'])
            self.assertIn('generated_at',result['provenance'])

    def test_atomic_local_storage_preserves_concurrent_events(self):
        with tempfile.TemporaryDirectory() as root:
            storage=LocalJsonStorage(Path(root))
            with ThreadPoolExecutor(max_workers=6) as executor:
                list(executor.map(lambda number:storage.upsert_item('evaluation_reviews',{'note':str(number)}),range(30)))
            self.assertEqual(len(storage.list_items('evaluation_reviews')),30)

    def test_permission_and_review_models_reject_ambiguous_values(self):
        from pydantic import ValidationError
        for score in (True,2.5,'4'):
            with self.assertRaises(ValidationError):
                ReviewCreate(decision='judgment',scores={'factual_consistency':score},note='Note')
        with self.assertRaises(ValidationError): SimulationRequest(persona_id='x',question_guide_id='y',repetitions=6)

    def test_quality_flags_do_not_claim_verified_hallucinations(self):
        from backend.evaluation import assess
        sources=[{'kind':'reference','source_id':'r','content':'Reference'}, {'kind':'ai','source_id':'a','content':"Q: Tell me?\nA: I am 46 years old. Everyone always agrees. See https://example.invalid/study"}]
        result=assess(sources,[],{'age':30})
        kinds={f['kind'] for f in result['flags']}
        self.assertTrue({'persona_age_inconsistency','unverified_citation','unsupported_claim_candidate'}<=kinds)
        self.assertTrue(all(f['status']=='needs_human_verification' for f in result['flags']))

if __name__=='__main__': unittest.main()
