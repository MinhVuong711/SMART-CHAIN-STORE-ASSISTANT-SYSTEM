# Kaggle package

## Module Playground CLI

Chạy từng module bằng fixture JSON, không cần backend, database hoặc LLM:

```bash
node kaggle/scripts/run_single_module.js --help
node kaggle/scripts/run_single_module.js sisd --input <file> --out <file>
node kaggle/scripts/run_single_module.js router --input <file> --out <file>
node kaggle/scripts/run_single_module.js evidence --query-profile <file> --route-plan <file> --fixture <file> --out <file>
node kaggle/scripts/run_single_module.js masking --query-profile <file> --evidence <file> --out-dir <folder>
node kaggle/scripts/run_single_module.js generation --query-profile <file> --route-plan <file> --safe-evidence <file> --claim-contract <file> --fixture <file> --out <file>
node kaggle/scripts/run_single_module.js reanchoring --query-profile <file> --safe-evidence <file> --claim-contract <file> --draft-response <file> --out <file>
```

Các cờ bắt buộc được kiểm tra trước khi đọc file; thiếu cờ sẽ in usage và thoát khác 0.

## Windows

Từ thư mục `ai-service` chạy:

```bash
python kaggle/scripts/package_kaggle_bundle.py
python kaggle/scripts/verify_kaggle_bundle.py
```

ZIP được tạo tại `ai-service/kaggle/output/ai-service-kaggle-bundle.zip`.

## Kaggle

1. Upload ZIP thành Kaggle Dataset private và Add Input vào Notebook.
2. Dùng GPU T4/P100 chỉ cho notebook QLoRA. Bật Internet chỉ khi cần tải base model; nếu tắt Internet, gắn model dưới dạng Kaggle Dataset và đổi `MODEL_NAME` thành đường dẫn local.
3. Chạy theo thứ tự: `01_module_pipeline_check.ipynb`, `02_qlora_train.ipynb`, `03_adapter_evaluation.ipynb`.
4. Notebook 01 kiểm tra bundle, Node/NPM, regression và 7 nhóm module bằng fixture; không gọi backend/database/provider.
5. Notebook 02 validate dataset, dry-run trước; training thật chỉ chạy khi người dùng bỏ comment cell training trên GPU.
6. Notebook 03 tạo evaluation report và confusion matrix.

Không upload `.env`, database, token, API key, dữ liệu khách hàng thật, benchmark results hoặc base model lớn vào ZIP. Adapter chỉ hỗ trợ semantic behavior/slot extraction; quyền, Evidence, masking, routing và re-anchoring vẫn do runtime deterministic kiểm soát.
