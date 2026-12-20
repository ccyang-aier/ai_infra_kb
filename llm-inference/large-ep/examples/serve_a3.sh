#!/usr/bin/env bash
# A3 single-node reference. Run inside the matching vLLM Ascend container.
set -euo pipefail
: "${MODEL_PATH:?Set MODEL_PATH to the local DeepSeek-V4.1-Flash-1214-w4a8 directory}"
[[ -r "$MODEL_PATH/config.json" ]] || { echo 'Cannot read model config.json' >&2; exit 1; }
export VLLM_USE_V2_MODEL_RUNNER=1
export VLLM_ENGINE_READY_TIMEOUT_S=36000
export PYTORCH_NPU_ALLOC_CONF=expandable_segments:True
export HCCL_BUFFSIZE=1024
export HCCL_OP_EXPANSION_MODE=AIV

options=(
  --host "${HOST:-127.0.0.1}" --port "${PORT:-8900}" --served-model-name dsv41
  --data-parallel-size 4 --tensor-parallel-size 4 --enable-expert-parallel
  --max-model-len 150000 --max-num-seqs 32 --max-num-batched-tokens 8192
  --gpu-memory-utilization 0.9 --block-size 128
  --quantization ascend --safetensors-load-strategy lazy
  --tokenizer-mode deepseek_v41 --reasoning-parser deepseek_v41
  --tool-call-parser deepseek_v41 --enable-auto-tool-choice
  --async-scheduling --no-swa-bounded-replay
  --engram-config '{"cpu_offload":true,"dp_shared_memory":true}'
  --speculative-config '{"method":"dspark","num_speculative_tokens":5}'
  --compilation-config '{"cudagraph_mode":"FULL_DECODE_ONLY"}'
  --additional-config '{"enable_shared_expert_dp":true,"enable_flashcomm1":false,"enable_fused_mc2":1,"enable_cpu_binding":true,"ascend_compilation_config":{"enable_static_kernel":false,"enable_npugraph_ex":true}}'
)
exec vllm serve "$MODEL_PATH" "${options[@]}"
