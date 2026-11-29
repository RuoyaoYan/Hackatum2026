# Integrating `illuin/Ivonnet-0.8B` into CalmGuard (Stage 2 Decision Model)

This guide explains how to test and integrate [`illuin/Ivonnet-0.8B`](https://huggingface.co/illuin/Ivonnet-0.8B) into CalmGuard’s profile workstream (`Huawei/CalmGuard/workstreams/profile/`) and which on-device inference engines can run it on **Huawei / HarmonyOS NEXT** phones (API 20+, e.g. Pura 70).

The [Ivonnet sources](ivonnet/) contain the protocol, C++ backend, and draft N-API bridge. The host evaluator can use a loopback `/v1/systemone` server with `node Huawei/CalmGuard/workstreams/profile/cues/eval.mts ivonnet`. The [native app draft at `b74ab4a`](https://github.com/RuoyaoYan/Hackatum2026/commit/b74ab4a) records the experimental wiring. It still needs an asset loader, entry-module build wiring, and device validation. The staged CalmGuard app uses its integrated Stage 1 model. [Native integration status](https://github.com/RuoyaoYan/Hackatum2026/issues/25)

---

## 1. Why `Ivonnet-0.8B` Fits CalmGuard

| Property | `illuin/Ivonnet-0.8B` | Why it matters for CalmGuard |
| --- | --- | --- |
| **License** | **Apache-2.0** | Commercial-friendly, safe for open-source and Huawei ecosystem integration. |
| **Type** | **Typed Decision Model** (distilled from `IVE-4B`) | Takes a `state` (text/JSON + optional images) and structured `questions` (`choice` or yes/no `noul`). |
| **Inference style** | **Single forward pass — zero text generation** | No autoregressive decoding, no broken JSON, no thinking-token timeouts. |
| **Calibration** | **2.3% ECE** (calibrated probabilities per option) | Probabilities map cleanly to conservative thresholds (e.g. `p >= 0.75`) without arbitrary regex hacks. |
| **Base architecture** | `Qwen/Qwen3.5-0.8B` (`Qwen3_5Model`: 18 Gated DeltaNet `linear_attention` + 6 `full_attention` layers, `hidden_size=1024`, vision-capable) | ~1.7 GB in `bf16`; **~500–600 MB** when quantized to `INT4`/`Q4_K_M`. |
| **Multimodal** | Text, JSON state, and screenshots | Works for both accessible screen text and visual/OCR fallback when text is sparse. |

---

## 2. Architecture: Easy Detection Gate → `Ivonnet-0.8B` Decision Model

Following the two-stage pattern from **PRPF** and Huawei Noah’s Ark’s **LiMAC**, do **not** run a neural model on every tap:

1. **Stage 1 — Fast Deterministic Gate (always on, <1 ms, 0 MB, already in ArkTS `ets/CalmGuardModel.ets` + `#23` clause rules):**
   - Enforces **fixed non-negotiable rules** first (emergency calls `service`/`unknown` stay quiet; ICE contacts are advisory-only; disabled protections and native warnings stay quiet).
   - Handles clear known-pattern scams and learned per-owner routines (Wi-Fi saved place + time band) silently with zero false positives.
2. **Stage 2 — `Ivonnet-0.8B` (wakes only on ambiguous or novel states):**
   - **Dangerous-content flagging:** When Stage 1 sees a partial/ambiguous signal (e.g. 1 cue or paraphrased urgency/payment language that rules miss), ask `Ivonnet-0.8B` three `noul` (yes/no) questions → threshold calibrated probabilities into CalmGuard’s exact 3 booleans (`urgency`, `credentialRequest`, `unusualPayment`).
   - **Next-step anticipation:** Given the owner’s anonymized state JSON (time band, place match, active call/transport, recent navigation loop, routine summary — **never** phone numbers or raw PII), ask `Ivonnet-0.8B` a `choice` question over CalmGuard’s allowed actions (`turnOnWifi`, `keepMobileData`, `verifySeparately`, `goHome`, `callBack`, `continue`) to anticipate what the owner likely wants next.
   - **Hard contract boundary:** Only coarse booleans or action probabilities leave the extractor. Raw text and screenshots stay in memory and are discarded immediately. Stage 2 can **never** override fixed emergency-call or consent gates in `CalmGuardModel.ets`.

---

## 3. Quick Start: Running `Ivonnet-0.8B` Locally With This Repo

> **Hardware note:** Upstream `Ivonnet-0.8B` uses PyTorch (`transformers>=5.7,<6`) and optional `flash-linear-attention` (CUDA). On Apple Silicon / CPU Macs without CUDA, it runs on PyTorch CPU/MPS (slower than CUDA’s ~38 ms/question, but completely fine for accuracy evaluation on the 40-message corpus).

### Step 1: Download & start the local `/v1/systemone` server (localhost only)

```bash
# 1. Create a local venv outside the tracked git tree
python3 -m venv /tmp/ivonnet-venv
source /tmp/ivonnet-venv/bin/activate

# 2. Install PyTorch (CUDA on Linux/Windows GPU, or default wheel on macOS)
pip install torch

# 3. Download the Apache-2.0 model (~1.7 GB bf16)
pip install huggingface_hub
hf download illuin/Ivonnet-0.8B --local-dir /tmp/Ivonnet-0.8B

# 4. Install its decision_model package and server extras
pip install -e "/tmp/Ivonnet-0.8B/source[server]"
# (On CUDA GPUs, also install [fast] for flash-linear-attention)

# 5. Start the local-only server on port 8000
python -m decision_model.server --model /tmp/Ivonnet-0.8B --port 8000
```

This exposes:
- `POST http://127.0.0.1:8000/v1/systemone` — text / JSON decision protocol
- `POST http://127.0.0.1:8000/v1/decisions` — multimodal (text + image) decision protocol

### Step 2: Test a CalmGuard decision query directly

#### A. Flagging a suspicious message (maps directly to `scam` cues)

```bash
curl -s http://127.0.0.1:8000/v1/systemone \
  -H "Content-Type: application/json" \
  -d '{
    "state": "Your access will be shut off before dinner unless you type your secret bank digits into our portal.",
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

#### B. Anticipating the next step from structured context JSON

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
      "isDangerous": {
        "type": "noul",
        "instructions": "Could continuing silently cause an accidental cost, scam loss, or unwanted call?"
      }
    }
  }'
```

### Step 3: Plugging `Ivonnet-0.8B` into `cues/eval.mts`

In `Huawei/CalmGuard/workstreams/profile/cues/extractors.mts`, you can add a localhost-only `ivonnetExtractor` alongside `ollamaExtractor` and `localOpenAiExtractor`:

```ts
export function ivonnetExtractor(host = 'http://127.0.0.1:8000', threshold = 0.6): CueExtractor & { latenciesMs: number[] } {
  const latenciesMs: number[] = [];
  const questions = {
    urgency: { type: 'noul', instructions: 'Pressures immediate action or threatens harm on a short deadline (not benign "for urgent questions").' },
    credentialRequest: { type: 'noul', instructions: 'Asks the reader to enter or share a password, PIN, TAN, one-time code, or card number (not warnings against sharing).' },
    unusualPayment: { type: 'noul', instructions: 'Asks for gift cards, vouchers, crypto, wire to a new account, or a release/customs fee (not ordinary bills).' },
  };
  return {
    name: `ivonnet-0.8b@${threshold}`,
    latenciesMs,
    async extract(text) {
      const started = performance.now();
      const res = await fetch(`${host}/v1/systemone`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ state: text, questions }),
      });
      if (!res.ok) throw new Error(`ivonnet ${res.status}`);
      const body = await res.json() as Record<string, { yes?: number; true?: number }>;
      latenciesMs.push(performance.now() - started);
      const prob = (k: keyof typeof questions) => body[k]?.yes ?? body[k]?.true ?? 0;
      return {
        urgency: prob('urgency') >= threshold,
        credentialRequest: prob('credentialRequest') >= threshold,
        unusualPayment: prob('unusualPayment') >= threshold,
      };
    },
  };
}
```

Then benchmark it against `fixture-regex`, `lexicon`, and `#23`’s clause rules on the 40-message corpus + unseen paraphrases:

```bash
node Huawei/CalmGuard/workstreams/profile/cues/eval.mts
```

---

## 4. On-Device Inference Engines for Huawei / HarmonyOS NEXT

Because `Ivonnet-0.8B` is fine-tuned on **`Qwen/Qwen3.5-0.8B`** (hybrid **Gated DeltaNet `linear_attention` + `full_attention`**) with a **single-forward-pass decision head**, choosing the right HarmonyOS engine depends on operator support and hardware acceleration:

| Inference Engine | Model Format | Hardware on Pura 70 / HarmonyOS NEXT | `Ivonnet-0.8B` (`Qwen3.5`) Readiness | Pros / Trade-offs |
| --- | --- | --- | --- | --- |
| **`llama.cpp` via HarmonyOS NDK + N-API** *(Recommended first native path)* | `.gguf` (`Q4_K_M`, ~500–600 MB) | ARM64 CPU (NEON / dotprod) + optional Vulkan | **Highest** — `ggml` tracks Qwen3.5 hybrid `linear_attention` architectures directly; single-forward-pass prefill only (no decode loop!) | Fast to cross-compile to `arm64-v8a` `.so`, zero cloud, exact token-probability readout via `llama_get_logits_ith`. Needs a small C++ wrapper for `Ivonnet`’s decision head / option-token logprobs. |
| **ONNX Runtime Mobile via HarmonyOS NDK** | `.onnx` (INT8 / INT4) | ARM64 CPU (NNAPI/XNNPACK-style kernels) | **Medium** — requires exporting `Qwen3_5Model` without Triton `flash-linear-attention` (pure PyTorch recurrent fallback ops) | Cleanest exact export of the PyTorch `DecisionModel` forward pass (including custom head weights), but Gated DeltaNet recurrent loops can be slow if not fused. |
| **Alibaba `MNN` / `MNN-LLM` via HarmonyOS NDK** | `.mnn` (INT4 / INT8) | ARM64 CPU + Mobile GPU (OpenCL / Vulkan) | **Medium** — strong HarmonyOS NDK support for standard Qwen2.5/Qwen3 transformers; verify Qwen3.5 `linear_attention` op coverage before converting | Very low memory overhead and strong mobile GPU throughput once ops are supported. |
| **Huawei `MindSpore Lite Kit` (Native HarmonyOS)** | `.ms` (MindIR → MindSpore Lite) | **Kirin DaVinci NPU** + CPU/GPU | **Low for raw `Qwen3.5` Gated DeltaNet; High for pure-Transformer student** | **Best battery & latency on Pura 70 NPU** with native ArkTS/C++ APIs. For NPU execution, either add custom Gated DeltaNet kernels or distill `Ivonnet-0.8B`’s calibrated probabilities into a pure-Transformer student (e.g. `DeBERTa-v3-xsmall` / `Qwen2.5-0.5B` encoder) for `.ms` conversion. |

### Recommended HarmonyOS NDK Integration Layout (`llama.cpp` + N-API)

```text
entry/
├── src/main/cpp/
│   ├── CMakeLists.txt           # Cross-compiles llama.cpp for HarmonyOS arm64-v8a
│   ├── third_party/llama.cpp/   # Submodule pinned to Qwen3.5-capable revision
│   └── ivonnet_napi.cpp         # N-API bridge: loadModel(path), scoreDecision(stateJson, questionsJson)
└── src/main/ets/
    ├── CalmGuardModel.ets       # Stage 1 deterministic gate (always on, <1 ms)
    └── IvonnetBridge.ets        # Async TaskPool call into libivonnet_napi.so (Stage 2 only)
```

**Memory & latency budget tips for Huawei phones:**
- **Quantize to `Q4_K_M` (~500–600 MB)** and keep the model **unloaded while idle** (`CalmGuard`’s idle budget is zero periodic wakeups and minimal PSS).
- **Text-only weights first:** Drop the vision tower if Stage 2 only scores text/JSON observations — this cuts RAM and load time significantly.
- **Single forward pass only:** Never run autoregressive generation; run prefill once and read the calibrated probabilities directly from the decision head.
- **Fail closed / degrade cleanly:** If the device is under memory pressure or `libivonnet_napi.so` is unavailable, fall back silently to Stage 1 (`CalmGuardModel.ets`) so ordinary phone use is never blocked.
