#!/usr/bin/env python3
import hashlib,json,sys,zipfile
from pathlib import Path
def main():
    zpath=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/"output/ai-service-kaggle-bundle.zip"
    errors=[]
    if not zpath.exists(): print("BUNDLE_VALID=false\nerror=zip missing"); return 1
    with zipfile.ZipFile(zpath) as z:
        names=set(z.namelist());
        try: manifest=json.loads(z.read("kaggle-manifest.json"))
        except Exception as e: print("BUNDLE_VALID=false\nerror=manifest missing"); return 1
        forbidden=[n for n in names if n.startswith((".env","node_modules/",".git/")) or n.lower().endswith((".log",".db",".sqlite",".dump"))]
        required={"index.js","package.json","services/ai.service.js","services/sisd.service.js","services/pareto-router.service.js","services/evidence-orchestration.service.js","services/differential-masking.service.js","services/grounded-generation.service.js","services/semantic-reanchoring.service.js","kaggle/scripts/package_kaggle_bundle.py","kaggle/scripts/verify_kaggle_bundle.py","kaggle/scripts/run_module_check.js"}
        required.update({"training/scripts/generate_dataset.py","training/scripts/validate_dataset.py","training/scripts/train_qlora.py","training/scripts/evaluate_behavior.py","training/requirements.txt"})
        errors.extend("required_missing:"+n for n in sorted(required-names))
        for entry in manifest.get("files",[]):
            if entry["path"] not in names: errors.append("missing:"+entry["path"]); continue
            if hashlib.sha256(z.read(entry["path"])).hexdigest()!=entry["sha256"]: errors.append("hash:"+entry["path"])
        forbidden += [n for n in names if "secret" in n.lower() or "apikey" in n.lower() or "token" in n.lower()]
        errors.extend("forbidden:"+n for n in forbidden)
        services=sum(n.startswith("services/") for n in names); tests=sum(n.startswith("tests/") for n in names); training=sum(n.startswith("training/") for n in names)
    ok=not errors; print(f"BUNDLE_VALID={'true' if ok else 'false'}\nservices_count={services}\ntests_count={tests}\ntraining_files_count={training}\nforbidden_files_count={len(forbidden)}")
    if errors: print("errors:\n"+"\n".join(errors))
    return 0 if ok else 1
if __name__=="__main__": sys.exit(main())
