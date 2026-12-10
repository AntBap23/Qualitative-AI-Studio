"""Authenticated evaluation endpoints. The app supplies its existing service dependency."""
import json
from typing import Literal
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import Response
from backend.auth import require_authenticated_user
from backend.evaluation import EvaluationService, report_markdown
from backend.evaluation_schemas import AnnotationCreate, CodeCreate, DatasetImport, EvaluationCreate, ReviewerGrant, ReviewCreate


def make_evaluation_router(get_service):
    router = APIRouter(prefix="/api")

    def evaluator(service=Depends(get_service)):
        return EvaluationService(service)

    @router.get('/studies/{study_id}/evaluations')
    def list_evaluations(study_id: str, request: Request, service=Depends(evaluator)):
        return service.list_evaluations(study_id, require_authenticated_user(request).user_id)

    @router.post('/studies/{study_id}/evaluations')
    def create_evaluation(study_id: str, data: EvaluationCreate, request: Request, service=Depends(evaluator)):
        return service.create(study_id, require_authenticated_user(request).user_id, data.model_dump())

    @router.get('/evaluations/{evaluation_id}')
    def get_evaluation(evaluation_id: str, request: Request, service=Depends(evaluator)):
        return service.workspace(evaluation_id, require_authenticated_user(request).user_id)

    @router.post('/evaluations/{evaluation_id}/annotations')
    def add_annotation(evaluation_id: str, data: AnnotationCreate, request: Request, service=Depends(evaluator)):
        return service.annotate(evaluation_id, require_authenticated_user(request).user_id, data.model_dump())

    @router.post('/evaluations/{evaluation_id}/codes')
    def add_code(evaluation_id: str, data: CodeCreate, request: Request, service=Depends(evaluator)):
        return service.code(evaluation_id, require_authenticated_user(request).user_id, data.model_dump())

    @router.post('/evaluations/{evaluation_id}/reviews')
    def add_review(evaluation_id: str, data: ReviewCreate, request: Request, service=Depends(evaluator)):
        return service.review(evaluation_id, require_authenticated_user(request).user_id, data.model_dump())

    @router.post('/studies/{study_id}/reviewers')
    def grant_reviewer(study_id: str, data: ReviewerGrant, request: Request, service=Depends(evaluator)):
        return service.grant_reviewer(study_id, require_authenticated_user(request).user_id, str(data.reviewer_user_id))

    @router.delete('/studies/{study_id}/reviewers/{reviewer_user_id}')
    def revoke_reviewer(study_id: str, reviewer_user_id: str, request: Request, service=Depends(evaluator)):
        study = service.study_access(study_id, require_authenticated_user(request).user_id, owner_only=True)
        study['reviewer_user_ids'] = [r for r in study.get('reviewer_user_ids', []) if r != reviewer_user_id]
        service.storage.upsert_item('studies', study)
        return {'reviewer_user_ids': study['reviewer_user_ids']}

    @router.get('/studies/{study_id}/datasets')
    def list_datasets(study_id: str, request: Request, service=Depends(evaluator)):
        user_id = require_authenticated_user(request).user_id
        study = service.study_access(study_id, user_id)
        return service.research.list_collection('evaluation_datasets', study['owner_user_id'], study_id)

    @router.post('/studies/{study_id}/datasets/import')
    async def import_dataset(study_id: str, request: Request, file: UploadFile = File(...), service=Depends(evaluator)):
        user_id = require_authenticated_user(request).user_id
        service.study_access(study_id, user_id, owner_only=True)
        if not (file.filename or '').lower().endswith('.json'):
            raise HTTPException(415, 'Import a JSON dataset manifest.')
        raw = await file.read(service.research.max_material_bytes + 1)
        if len(raw) > service.research.max_material_bytes:
            raise HTTPException(413, 'Dataset exceeds the configured upload limit.')
        try:
            data = DatasetImport.model_validate_json(raw)
        except ValueError as exc:
            # Do not echo private input in validation errors.
            raise HTTPException(422, 'Invalid dataset manifest. Check provenance, permissions, counts and content limits.') from exc
        return service.import_dataset(study_id, user_id, data.model_dump())

    @router.post('/studies/{study_id}/datasets/demo')
    def demo_dataset(study_id: str, request: Request, service=Depends(evaluator)):
        from pathlib import Path
        manifest = Path(__file__).resolve().parent.parent / 'datasets' / 'synthetic-evaluation.json'
        data = DatasetImport.model_validate_json(manifest.read_text(encoding='utf-8'))
        if data.origin != 'synthetic':
            raise HTTPException(400, 'Demo material must be synthetic.')
        return service.import_dataset(study_id, require_authenticated_user(request).user_id, data.model_dump())

    @router.get('/evaluations/{evaluation_id}/exports/{file_type}')
    def export(evaluation_id: str, file_type: Literal['md', 'json', 'html'], request: Request,
               audience: Literal['private', 'public'] = 'private', service=Depends(evaluator)):
        workspace = service.export(evaluation_id, require_authenticated_user(request).user_id, audience)
        filename = f'evaluation-{evaluation_id}.{file_type}'
        if file_type == 'json':
            body, media = json.dumps(workspace, indent=2, ensure_ascii=False), 'application/json'
        elif file_type == 'html':
            # Editable, self-contained report; escape research text to prevent active content.
            import html
            body = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Research evaluation report</title><body><pre style="white-space:pre-wrap;max-width:90ch;margin:3rem auto;font:16px/1.6 system-ui">' + html.escape(report_markdown(workspace)) + '</pre></body></html>'
            media = 'text/html'
        else:
            body, media = report_markdown(workspace), 'text/markdown'
        return Response(body, media_type=media, headers={'Content-Disposition': f'attachment; filename="{filename}"', 'Cache-Control':'no-store'})

    return router
