import tempfile
import unittest
from unittest.mock import patch
from pydantic import ValidationError
from backend.storage import LocalJsonStorage
from backend.services import ResearchBackendService
from backend.schemas import MaterialPermissions
from backend.evaluation import assess, validate_reference, normalize_suggestions
from backend.evaluation_schemas import ReviewCreate
from pathlib import Path

class CoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.service = ResearchBackendService(LocalJsonStorage(Path(self.tmp.name)))
        self.study = self.service.save_study({'name': 'Synthetic test'}, 'owner')['id']
        self.reference = {'source_id': 'r', 'kind': 'reference', 'content': 'I need transport and childcare.'}
        self.ai = {'source_id': 'a', 'kind': 'ai', 'content': 'Q: What about childcare?\nA: I need transport.'}

    def test_theme_score_does_not_count_question_as_answer(self):
        result = assess([self.reference, self.ai], [{'name':'Travel', 'terms':['transport']}, {'name':'Care', 'terms':['childcare']}])
        self.assertEqual(result['criteria']['thematic_coverage']['ratio'], .5)
        self.assertEqual(result['criteria']['missing_themes']['names'], ['Care'])
        self.assertIsNone(result['criteria']['factual_consistency']['score'])

    def test_no_reference_themes_is_not_perfect_coverage(self):
        result = assess([self.reference, self.ai], [{'name':'Other', 'terms':['office']}])
        self.assertIsNone(result['criteria']['thematic_coverage']['ratio'])

    def test_invalid_quotes_and_foreign_sources_rejected(self):
        for ref in [{'source_id':'r', 'start':0, 'end':1, 'quote':'X'}, {'source_id':'other', 'start':0, 'end':1, 'quote':'I'}]:
            with self.assertRaises(ValueError):
                validate_reference(ref, [self.reference, self.ai])

    def test_invented_ai_quote_is_not_a_code(self):
        codes, warnings = normalize_suggestions({'theme_review':[{'theme':'Travel', 'ai_evidence':'I invented this'}]}, [self.reference, self.ai])
        self.assertEqual(codes, [])
        self.assertEqual(len(warnings), 1)

    def test_authorization_defaults_private(self):
        item = self.service.save_transcript('Reference', 'Private text', 'owner', study_id=self.study)
        self.assertFalse(item['external_model_allowed'])
        self.assertFalse(item['public_demo_allowed'])
        with self.assertRaises(ValidationError):
            MaterialPermissions(external_model_allowed=True)

    def test_private_comparison_never_constructs_model_client(self):
        transcript = self.service.save_transcript('Reference', 'Private text', 'owner', study_id=self.study)
        simulation = self.service.storage.upsert_item('simulations', {'owner_user_id':'owner','study_id':self.study,'responses':[{'question':'Q','answer':'Synthetic'}]})
        with patch('backend.services.openai.OpenAI') as model:
            self.service.run_structured_comparison(transcript['id'], simulation['id'], 'owner', study_id=self.study)
            with self.assertRaises(ValueError):
                self.service.run_structured_comparison(transcript['id'], simulation['id'], 'owner', study_id=self.study, assessment_mode='external')
            model.assert_not_called()

    def test_same_owner_cannot_mix_studies(self):
        other = self.service.save_study({'name':'Other'}, 'owner')['id']
        transcript = self.service.save_transcript('Reference', 'Text', 'owner', study_id=self.study)
        simulation = self.service.storage.upsert_item('simulations', {'owner_user_id':'owner','study_id':other,'responses':[]})
        with self.assertRaises(ValueError):
            self.service.run_structured_comparison(transcript['id'],simulation['id'],'owner',study_id=self.study)

    def test_review_state_validation(self):
        for data in [{'decision':'modify', 'target_code_id':'x', 'note':'Why'}, {'decision':'judgment', 'scores':{'fake':4}, 'note':'Why'}, {'decision':'accept', 'note':'Why'}]:
            with self.assertRaises(ValidationError):
                ReviewCreate(**data)

if __name__ == '__main__':
    unittest.main()
