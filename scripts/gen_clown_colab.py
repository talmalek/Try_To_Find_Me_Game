import json
import os
import time

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

import torch
from PIL import Image

STYLE_REF_PATH = "/content/style_ref.png"
PROMPT = (
    "Single full-body standing clown holding ONE glossy red balloon on a thin black string in one hand. "
    "Drawn in the EXACT same Franco-Belgian ligne claire / Where's Wally high-angle 3/4 isometric illustration "
    "style as the pedestrians in the reference image: thick clean dark-charcoal comic ink outlines, smooth flat "
    "warm colors, stylized minimal face with tiny dot eyes, small red nose, bright orange curly tuft hair, "
    "colorful yellow-and-blue polka-dot jumpsuit with white ruffled collar, oversized red clown shoes, viewed "
    "from the exact same high aerial 3/4 angle. Isolated cleanly in the center of a completely flat solid pure "
    "white (#FFFFFF) background with generous empty white margin around the entire figure and balloon, zero "
    "ground floor, zero shadow on the white background, zero other objects, zero text, zero borders."
)


def load_pipeline():
    from diffusers import QwenImage21Pipeline

    model_id = "Qwen/Qwen-Image-2.1"
    gpu_name = torch.cuda.get_device_name(0)
    # Force true FP16 Tensor Cores on Tesla T4 (bf16 is emulated/slow on Turing)
    dtype = torch.float16 if "T4" in gpu_name else torch.bfloat16
    vram_gb = torch.cuda.get_device_properties(0).total_memory / 1e9
    print(f"GPU: {gpu_name}, dtype: {dtype}, VRAM: {vram_gb:.1f} GB", flush=True)

    # Try 4-bit NF4 first with model CPU offload on <20GB VRAM
    try:
        from diffusers import PipelineQuantizationConfig

        q_cfg = PipelineQuantizationConfig(
            quant_backend="bitsandbytes_4bit",
            quant_kwargs={
                "load_in_4bit": True,
                "bnb_4bit_quant_type": "nf4",
                "bnb_4bit_compute_dtype": dtype,
            },
        )
        pipe = QwenImage21Pipeline.from_pretrained(
            model_id,
            dtype=dtype,
            quantization_config=q_cfg,
        )
        if vram_gb < 20:
            pipe.enable_model_cpu_offload()
        else:
            pipe.to("cuda")
    except Exception as exc:
        print(f"4-bit load fallback ({exc}); loading with sequential CPU offload", flush=True)
        pipe = QwenImage21Pipeline.from_pretrained(model_id, dtype=dtype)
        pipe.enable_sequential_cpu_offload()

    if hasattr(pipe, "enable_attention_slicing"):
        pipe.enable_attention_slicing()
    if hasattr(pipe, "vae") and hasattr(pipe.vae, "enable_tiling"):
        pipe.vae.enable_tiling()
    if hasattr(pipe, "vae") and hasattr(pipe.vae, "enable_slicing"):
        pipe.vae.enable_slicing()
    return pipe


t0 = time.monotonic()
if "clown_pipe" not in globals():
    clown_pipe = load_pipeline()
    print(f"Pipeline ready in {time.monotonic() - t0:.1f}s", flush=True)
else:
    print("Reusing cached clown_pipe in Colab session", flush=True)

ref_img = Image.open(STYLE_REF_PATH).convert("RGB")
results = []

# 768x768 keeps T4 VRAM comfortable while still 3x larger than final 256px sprite
for idx, seed in enumerate([42, 77], start=1):
    ts = time.monotonic()
    gen = torch.Generator("cpu").manual_seed(seed)
    print(f"Generating candidate v{idx} (seed={seed})...", flush=True)
    img = clown_pipe(
        prompt=PROMPT,
        image=ref_img,
        width=768,
        height=768,
        num_inference_steps=28,
        generator=gen,
    ).images[0]
    out_path = f"/content/clown_v{idx}.png"
    img.save(out_path)
    results.append({"output": out_path, "seed": seed, "elapsed_s": round(time.monotonic() - ts, 1)})
    print(json.dumps(results[-1]), flush=True)

print(f"TOTAL_ELAPSED_S={round(time.monotonic() - t0, 1)}", flush=True)
