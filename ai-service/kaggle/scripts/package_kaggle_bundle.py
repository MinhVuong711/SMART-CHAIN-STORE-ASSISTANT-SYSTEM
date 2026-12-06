#!/usr/bin/env python3
import hashlib,json,os,sys,zipfile
import shutil,subprocess,tempfile
from datetime import datetime,timezone
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]; KAGGLE=ROOT/"kaggle"; OUT=KAGGLE/"output"; ZIP_PATH=OUT/"ai-service-kaggle-bundle.zip"
FORBIDDEN_PARTS={"node_modules",".git","results"}; FORBIDDEN_NAMES={".env",".env.example"}
def forbidden(p):
    try: rel=p.relative_to(ROOT)
    except ValueError: rel=Path("shared")/p.name
    if any(x in FORBIDDEN_PARTS for x in rel.parts) or ("experiment" in rel.parts and "datasets" in rel.parts): return True
    if "training" in rel.parts and ("output" in rel.parts or "artifacts" in rel.parts): return True
    if "kaggle" in rel.parts and "output" in rel.parts: return True
    if p.name in FORBIDDEN_NAMES or p.suffix.lower() in {".log",".db",".sqlite",".dump",".key",".pem"}: return True
    low=p.name.lower()
    return any(x in low for x in ("apikey","api_key","secret","token","checkpoint"))
def main():
    OUT.mkdir(parents=True,exist_ok=True)
    files=[]
    for base in (ROOT/"services",ROOT/"controllers",ROOT/"routes",ROOT/"tests",ROOT/"training",KAGGLE):
        if not base.exists(): continue
        for p in base.rglob("*"):
            if p.is_file() and p != ZIP_PATH and not forbidden(p): files.append(p)
    if not (ROOT/"package.json").exists(): raise SystemExit("package.json missing")
    files += [ROOT/"index.js",ROOT/"package.json",ROOT.parent/"shared"/"auth.middleware.js"]
    lock=ROOT/"package-lock.json"
    if lock.exists(): files.append(lock)
    files=sorted(set(files)); bad=[str(p) for p in files if forbidden(p)]
    for required in (ROOT/"index.js",ROOT/"package.json"):
        if required.exists(): files.append(required)
    files=sorted(set(files))
    if bad: raise SystemExit("Forbidden files detected: "+", ".join(bad))
    entries=[]
    for p in files:
        data=p.read_bytes(); arc=str(p.relative_to(ROOT)).replace(os.sep,"/") if p.is_relative_to(ROOT) else "shared/"+p.name; entries.append({"path":arc,"sha256":hashlib.sha256(data).hexdigest(),"bytes":len(data)})
    manifest={"createdAt":datetime.now(timezone.utc).isoformat(),"files":entries,"production_data_used":False,"secrets_included":False}
    with zipfile.ZipFile(ZIP_PATH,"w",zipfile.ZIP_DEFLATED) as z:
        for p in files: z.write(p,(p.relative_to(ROOT).as_posix() if p.is_relative_to(ROOT) else "shared/"+p.name))
        z.writestr("kaggle-manifest.json",json.dumps(manifest,ensure_ascii=False,indent=2))
    temp=Path(tempfile.mkdtemp(prefix="ai-kaggle-selftest-"))
    try:
        with zipfile.ZipFile(ZIP_PATH) as z: z.extractall(temp)
        npm_cmd="npm.cmd" if os.name=="nt" else "npm"
        npm=subprocess.run([npm_cmd,"ci","--ignore-scripts"],cwd=temp,capture_output=True,text=True)
        if npm.returncode!=0: raise SystemExit("BUNDLE_SELF_TEST_NPM_CI_FAILED\n"+npm.stdout+"\n"+npm.stderr)
        test=subprocess.run([npm_cmd,"test"],cwd=temp,capture_output=True,text=True)
        if test.returncode!=0: raise SystemExit("BUNDLE_SELF_TEST_NPM_TEST_FAILED\n"+test.stdout+"\n"+test.stderr)
        trainer=temp/"training/scripts/train_qlora.py"
        if not trainer.exists() or "trainer.train(" not in trainer.read_text(encoding="utf-8"):
            raise SystemExit("BUNDLE_SELF_TEST_TRAINER_MISSING_REAL_TRAIN")
        dry=subprocess.run([sys.executable,"training/scripts/train_qlora.py","--dry-run"],cwd=temp,capture_output=True,text=True)
        if dry.returncode!=0 or '"status": "DRY_RUN"' not in dry.stdout:
            raise SystemExit("BUNDLE_SELF_TEST_TRAINER_DRY_RUN_FAILED\n"+dry.stdout+"\n"+dry.stderr)
    finally: shutil.rmtree(temp,ignore_errors=True)
    print(json.dumps({"zip":str(ZIP_PATH),"files":len(files),"manifest":"kaggle-manifest.json","selfTest":"PASS"},indent=2))
if __name__=="__main__": main()
