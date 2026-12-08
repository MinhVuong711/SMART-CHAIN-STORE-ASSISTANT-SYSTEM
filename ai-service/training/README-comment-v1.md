# Train câu nhận xét (comment-v1)

Model chỉ làm một việc: đọc vài nhận định định tính (không có con số) và câu hỏi, rồi viết một câu nhận xét.
Toàn bộ dữ liệu là dữ liệu tổng hợp, không có bản ghi hay số liệu của cửa hàng.

Câu mẫu trong bộ train do luật sinh ra, nên sau khi train model sẽ viết đúng và gọn hơn, nhưng không "sáng tạo" hơn.

## Trên máy có GPU NVIDIA (từ thư mục `ai-service`)

```bash
pip install -r training/requirements.txt
python training/scripts/train_comment.py --dry-run
python training/scripts/train_comment.py --init-adapter training/artifacts/qwen25-retail-unified-v3
```

Nếu không có adapter v3 thì bỏ `--init-adapter`. Trên Windows cần cài thêm `bitsandbytes`.

## Chuyển sang GGUF

```bash
git clone https://github.com/ggml-org/llama.cpp
pip install -r llama.cpp/requirements.txt
python llama.cpp/convert_hf_to_gguf.py training/output/qwen25-retail-comment/merged --outfile qwen25-retail-f16.gguf --outtype f16
# build llama.cpp, rồi:
llama.cpp/build/bin/llama-quantize qwen25-retail-f16.gguf training/ollama/qwen25-retail.gguf Q5_K_M
```

## Đưa vào máy chạy app

Chép file `qwen25-retail.gguf` vào `training/ollama/`, rồi:

```bash
ollama create qwen25-retail-comment -f training/ollama/Modelfile.chat
node training/scripts/evaluate_comment_model.js qwen25-retail-local qwen25-retail-comment
```

Chỉ đổi `LOCAL_LLM_MODEL=qwen25-retail-comment` trong `ai-service/.env` khi kết quả tốt hơn model đang dùng.
Muốn quay lại thì đổi về tên cũ.

## Tạo lại dữ liệu

```bash
node training/scripts/generate_comment_dataset.js
```

100 câu trong `test.jsonl` lấy từ `tests/question-coverage/llm-questions.js` và không nằm trong bộ train.
