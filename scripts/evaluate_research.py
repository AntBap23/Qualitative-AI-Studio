"""Offline harness using synthetic or explicitly permitted manifests; no model calls."""
import argparse
import json
from pathlib import Path

# Permit running as `python scripts/evaluate_research.py` from the repository.
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backend.evaluation import METHOD_VERSION, assess, digest
from backend.evaluation_schemas import DatasetImport

DEFAULT_THEMES = [{"name":"Travel", "terms":["transport","bus"]}, {"name":"Care", "terms":["childcare"]}, {"name":"Waiting", "terms":["wait","weeks"]}]

def run_harness(manifest, themes):
    data = DatasetImport.model_validate(manifest)
    if any(i.material_kind == 'private' for i in data.interviews):
        raise ValueError('The evaluation harness accepts synthetic or explicitly permitted research material only.')
    references = [i for i in data.interviews if i.kind == 'reference']
    generated = [i for i in data.interviews if i.kind == 'ai']
    if not references or not generated:
        raise ValueError('Supply at least one reference and one AI interview.')
    results = []
    for reference in references:
        for ai in generated:
            sources = [{'source_id':reference.name,'kind':'reference','content':reference.content},
                       {'source_id':ai.name,'kind':'ai','content':'Q: Imported AI interview\nA: '+ai.content}]
            results.append({'reference':reference.name,'ai':ai.name,'reference_sha256':digest(reference.content),
                            'ai_sha256':digest(ai.content),'generation_metadata':ai.generation_metadata,
                            'assessment':assess(sources,themes)})
    return {'method_version':METHOD_VERSION,'origin':data.origin,'dataset_label':data.label,'manifest_sha256':digest(manifest),
            'theme_criteria':themes,'reference_count':len(references),'ai_count':len(generated),'pair_count':len(results),
            'limitations':['Synthetic fixture results validate implementation only. They do not measure AI-human equivalence or reproduce the original 28×28 study.'], 'results':results}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dataset',type=Path,default=Path('datasets/synthetic-evaluation.json'))
    parser.add_argument('--themes',type=Path,help='JSON list of theme names and literal terms; use for non-fixture datasets.')
    parser.add_argument('--output',type=Path,required=True,help='Private output path for research data; synthetic output may be shared.')
    args=parser.parse_args()
    manifest=json.loads(args.dataset.read_text(encoding='utf-8'))
    if manifest.get('origin') != 'synthetic' and not args.themes:
        parser.error('Explicit theme criteria are required for research datasets.')
    themes=json.loads(args.themes.read_text(encoding='utf-8')) if args.themes else DEFAULT_THEMES
    from backend.evaluation_schemas import ThemeCriterion
    themes=[ThemeCriterion.model_validate(t).model_dump() for t in themes]
    result=run_harness(manifest,themes)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print(f"Evaluated {result['pair_count']} pairs locally. Results written to {args.output}; no model calls.")

if __name__ == '__main__':
    main()
