#!/usr/bin/env python3
"""Write the Kaggle notebook that runs section 2.6."""
import json
from pathlib import Path

def md(text):
    return {"cell_type": "markdown", "metadata": {}, "source": text.splitlines(keepends=True)}

def code(text):
    return {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [], "source": text.splitlines(keepends=True)}

cells = [
    md("# Thực nghiệm mục 2.6\nChạy mã nguồn thật trên dữ liệu công khai và giả lập. Không cần database, LLM hay Internet.\n\nTrước khi chạy: Add Input dataset chứa `experiment-26-bundle.zip`, rồi bấm Run All."),
    code("""import glob, os, shutil, zipfile
work = '/kaggle/working/exp26'
bundle = glob.glob('/kaggle/input/**/experiment-26-bundle.zip', recursive=True)
if bundle:
    zipfile.ZipFile(bundle[0]).extractall(work)
else:  # Kaggle đã tự giải nén
    marker = glob.glob('/kaggle/input/**/experiment/section-2.6/run_26.py', recursive=True)[0]
    shutil.copytree(marker.split('/experiment/section-2.6/')[0], work, dirs_exist_ok=True)
os.chdir(work)
!node -v"""),
    md("## Chạy toàn bộ\nKết quả được in theo đúng số mục trong báo cáo."),
    code("!python experiment/section-2.6/run_26.py /kaggle/working/ket-qua"),
    md("## Hình Pareto (mục 2.6.2.2)"),
    code("from IPython.display import Image\nImage('/kaggle/working/ket-qua/pareto.png')"),
]
nb = {"cells": cells, "metadata": {"kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"}, "language_info": {"name": "python"}}, "nbformat": 4, "nbformat_minor": 5}
out = Path(__file__).resolve().parent / "thuc-nghiem-2-6.ipynb"
out.write_text(json.dumps(nb, ensure_ascii=False, indent=1), encoding="utf-8")
print(out)
