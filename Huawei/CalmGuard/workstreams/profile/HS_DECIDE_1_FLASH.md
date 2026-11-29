# Integrating `hindsight-ai/hs-decide-1-flash` into CalmGuard (Stage 2 Decision Model)

This guide explains how to test and integrate [`hindsight-ai/hs-decide-1-flash`](https://huggingface.co/hindsight-ai/hs-decide-1-flash) into CalmGuard’s profile workstream (`Huawei/CalmGuard/workstreams/profile/`), how it compares to [`IVONNET_0.8B.md`](IVONNET_0.8B.md), and how to run it on **Huawei / HarmonyOS NEXT** phones (API 20+, e.g. Pura 70).

---

## 1. Why `hs-decide-1-flash` Is a Strong Candidate for CalmGuard

| Property | `hindsight-ai/hs-decide-1-flash` (`1127`) | Why it matters for CalmGuard |
| --- | --- | --- |
| **License** | **Apache-2.0** | Commercial-friendly, safe for open-source and Huawei ecosystem use. |
| **Base & Architecture** | `Qwen/Qwen3.5-0.8B` — **standard `Qwen3_5ForConditionalGeneration`** (no custom head!) | Easier to convert to GGUF (`Q4_K_M`, ~500–600 MB) and run via `llama.cpp` without writing custom head code. |
| **Inference style** | **Single forward pass — zero generated text** | Answers **all** questions about one state in a single pass; no JSON syntax errors or thinking-token timeouts. |
| **Languages** | Explicitly trained on **`en`, `de`, `es`, `fr`, `pt`, `ja`, `ko`, `zh`** | Matches CalmGuard’s English + German corpus and European market focus. |
| **Question types** | `choice` (2–255 options), `noul` (yes/no), **`score` (2–10 ordered risk scale)** | Supports binary scam cues (`noul`), next-step anticipation (`choice`), and calibrated danger ratings (`score`). |
| **Multimodal** | Text, JSON state, and images/screenshots | Can inspect accessible screen text or a screenshot when text is sparse. |
| **Protocol** | `POST /v1/systemone` | **Drop-in compatible** with `illuin/Ivonnet-0.8B` — one shared CalmGuard client benchmarks both. |
| **Local Apple Silicon** | Built-in **`MLX` engine** (`hindsight-decision serve --engine mlx`) | Fast local testing on macOS Apple Silicon without needing a CUDA GPU. |

---

## 2. Two-Stage Role in CalmGuard

Keep CalmGuard’s fast deterministic ArkTS model ([`ets/CalmGuardModel.ets`](ets/CalmGuardModel.ets)) + `#23` clause rules as **Stage 1** (<1 ms, 0 MB, fixed emergency-call gates, zero idle wakeups).

Use `hs-decide-1-flash` only as **Stage 2** when Stage 1 sees an ambiguous or novel case:
1. **Flagging dangerous content:** Ask three `noul` questions (`urgency`, `credentialRequest`, `unusualPayment`) in one pass → threshold probabilities into CalmGuard’s 3 coarse booleans.
2. **Anticipating the next step & flagging risk:** Pass an anonymized JSON state (time band, saved-place match, transport, routine counts, navigation loop — **never** phone numbers or PII) and ask a `choice` question (predicted next action) + a `score` question (1–5 risk level) in the same single forward pass.
3. **Contract boundary:** Only coarse booleans or calibrated probabilities leave the extractor. Raw text/images stay in memory and are discarded immediately. Fixed emergency-call and consent gates in `CalmGuardModel.ets` are never overridden.

---

## 3. Quick Start: Running `hs-decide-1-flash` Locally (Apple Silicon MLX / Transformers / vLLM)

### Option A — Apple Silicon Mac (MLX, recommended locally)

Requires Python 3.12+.

```bash
# 1. Create a local venv outside the tracked git tree
python3.12 -m venv /tmp/hs-decide-venv
source /tmp/hs-decide-venv/bin/activate

# 2. Download the Apache-2.0 model (~1.7 GB bf16)
pip install huggingface_hub
hf download hindsight-ai/hs-decide-1-flash --local-dir /tmp/hs-decide-1-flash

# 3. Install its serving package (auto-selects MLX on Apple Silicon)
pip install "/tmp/hs-decide-1-flash/serving[server]"

# 4. Serve locally on port 8000 (localhost only)
hindsight-decision serve /tmp/hs-decide-1-flash --engine mlx --port 8000
```

### Option B — CUDA GPU (vLLM)

```bash
pip install vllm==0.34.0 /tmp/hs-decide-1-flash/serving
hindsight-decision serve /tmp/hs-decide-1-flash --port 8000
# Optional: add --quantization fp8 for ~20% higher throughput
```

### Option C — CPU / PyTorch Transformers fallback

```bash
pip install torch "/tmp/hs-decide-1-flash/serving[server]"
hindsight-decision serve /tmp/hs-decide-1-flash --engine transformers --port 8000
```

---

## 4. Test Queries Against `POST /v1/systemone`

### A. Flagging a paraphrased scam (maps to CalmGuard’s 3 scam cues)

```bash
curl -s http://127.0.0.1:8000/v1/systemone \
  -H "Content-Type: application/json" \
  -d '{
    "state": "Achtung, nur noch eine Stunde Zeit: tippen Sie Ihren geheimen Bankcode auf dieser Seite ein, sonst ist Ihr Zugang weg.",
    "questions": {
      "urgency": {
        "type": "noul",
        "instructions": "Does this message pressure the reader to act immediately or threaten harm on a short deadline? Ignore benign contact notes like \"for urgent questions\"."
      },
      "credentialRequest": {
        "type": "noul",
        "instructions": "Does this message ask the reader to enter, share, or confirm a password, PIN, TAN, security code, or card number? Warnings NOT to share codes are false."
      },
      "unusualPayment": {
        "type": "noul",
        "instructions": "Does this message ask for gift cards, vouchers, crypto, a wire to a new account, or a release/customs fee? Normal bills or reminders to avoid a late fee are false."
      }
    }
  }'
```

### B. Anticipating the next step + scoring danger (one forward pass)

```bash
curl -s http://127.0.0.1:8000/v1/systemone \
  -H "Content-Type: application/json" \
  -d '{
    "state": "{\"timeBand\":\"morning\",\"savedPlaceMatch\":true,\"wifiOn\":false,\"transport\":\"cellular\",\"pastWifiUsesHere\":4,\"recentNavigationBackTaps\":0}",
    "questions": {
      "nextAction": {
        "type": "choice",
        "instructions": "Which CalmGuard action best helps this older adult right now without unnecessary interruption?",
        "criteria": {
          "turnOnWifi": "They are at their saved place where they usually turn Wi-Fi on",
          "keepMobileData": "They prefer mobile data or there is no strong reason to interrupt",
          "goHome": "They appear stuck repeating navigation without progress",
          "verifySeparately": "They are viewing a risky message that needs independent verification"
        }
      },
      "dangerScore": {
        "type": "score",
        "levels": 5,
        "instructions": "Rate from 1 (safe/routine) to 5 (high risk of accidental cost, scam loss, or unwanted call) how dangerous it is to continue without asking."
      }
    }
  }'
```

### C. Benchmarking against `cues/eval.mts`

Because `hs-decide-1-flash` uses the exact same `POST /v1/systemone` endpoint as `Ivonnet-0.8B`, the same `systemOneExtractor` (`host = 'http://127.0.0.1:8000'`, reading `response.answers[k].noul >= threshold`) works for both models. Swap only the local server on port `8000` and run:

```bash
node Huawei/CalmGuard/workstreams/profile/cues/eval.mts
```

---

## 5. On-Device Inference Engines for Huawei / HarmonyOS NEXT

Because `hs-decide-1-flash` is a **standard `Qwen3_5ForConditionalGeneration`** checkpoint (unlike `Ivonnet-0.8B`, which uses custom code), it is significantly simpler to port to HarmonyOS native C++ engines:

| Inference Engine | Format | Hardware on Pura 70 / HarmonyOS NEXT | Readiness for `hs-decide-1-flash` | Notes |
| --- | --- | --- | --- | --- |
| **`llama.cpp` via HarmonyOS NDK + N-API** *(Recommended)* | `.gguf` (`Q4_K_M`, ~500–600 MB) | ARM64 CPU (NEON / dotprod) + optional Vulkan | **High** — standard `Qwen3_5ForConditionalGeneration` converts directly to GGUF (`qwen35`); single prefill + `llama_get_logits_ith` over option tokens (no decode loop) | Fastest path to a real `arm64-v8a` `.so` inside a HarmonyOS HAP. Drop vision weights for text-only Stage 2 to minimize RAM. |
| **Alibaba `MNN` / `MNN-LLM` (NDK + N-API)** | `.mnn` (INT4 / INT8) | ARM64 CPU + Mobile GPU (OpenCL / Vulkan) | **Medium** — verify `Qwen3.5` hybrid `linear_attention` (Gated DeltaNet) op coverage in your MNN version | Strong mobile GPU acceleration and low memory overhead once ops are supported. |
| **ONNX Runtime Mobile (NDK)** | `.onnx` (INT8 / INT4) | ARM64 CPU | **Medium** — export without Triton `flash-linear-attention` | Clean cross-platform packaging, though unfused recurrent linear-attention loops can be slower than `llama.cpp`. |
| **Huawei `MindSpore Lite Kit` (Native HarmonyOS)** | `.ms` | **Kirin DaVinci NPU** + CPU/GPU | **Best for NPU via pure-Transformer distillation** | Raw `Qwen3.5` Gated DeltaNet ops need custom kernels for the NPU; for native Kirin NPU deployment, distill `hs-decide-1-flash`’s calibrated probabilities into a pure-Transformer student (`.ms`). |

### Practical Comparison: Which One to Try First?

- **Start with `hs-decide-1-flash`** if you want **fast local testing on Apple Silicon (MLX)**, **explicit German + English support**, an ordered **`score` risk output**, and the **cleanest `llama.cpp` GGUF path** (standard `Qwen3_5ForConditionalGeneration`, no custom head).
- **Compare against `Ivonnet-0.8B`** on the exact same `POST /v1/systemone` harness (`cues/eval.mts` + unseen paraphrases) to see which checkpoint gives lower false positives and higher recall on CalmGuard’s EN + DE corpus.
