"""
One-time setup for the local try-on server. Downloads into
%CODEDFIT_AI_HOME% (default ~/codedfit-ai), about 4.6 GB:

  catvton-src/  CatVTON's model code (CC BY-NC-SA 4.0), from the zhengchong/CatVTON Space
  weights/CatVTON/        mix-48k-1024 attention weights + SCHP body parsers
  weights/sd-inpainting/  Stable Diffusion inpainting UNet + scheduler
  weights/sd-vae-ft-mse/  VAE

Safe to run again: finished files are skipped.
"""
import os
import urllib.request

from huggingface_hub import snapshot_download

HOME = os.environ.get('CODEDFIT_AI_HOME', os.path.join(os.path.expanduser('~'), 'codedfit-ai'))
WEIGHTS = os.path.join(HOME, 'weights')
SRC = os.path.join(HOME, 'catvton-src')

CODE = ['model/SCHP/__init__.py', 'model/SCHP/networks/AugmentCE2P.py', 'model/SCHP/networks/__init__.py',
        'model/SCHP/utils/transforms.py', 'model/attn_processor.py', 'model/pipeline.py', 'model/utils.py', 'utils.py']

for path in CODE:
    dest = os.path.join(SRC, path)
    if not os.path.exists(dest):
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        urllib.request.urlretrieve(f'https://huggingface.co/spaces/zhengchong/CatVTON/raw/main/{path}', dest)
open(os.path.join(SRC, 'model', '__init__.py'), 'a').close()

# Let the pipeline load the VAE from the local folder instead of the Hub.
pipeline = os.path.join(SRC, 'model', 'pipeline.py')
text = open(pipeline, encoding='utf-8').read()
old = 'AutoencoderKL.from_pretrained("stabilityai/sd-vae-ft-mse")'
if old in text:
    text = text.replace(old, 'AutoencoderKL.from_pretrained(os.environ.get("CATVTON_VAE", "stabilityai/sd-vae-ft-mse"))')
    open(pipeline, 'w', encoding='utf-8').write(text)

for repo, folder, patterns in [
    ('zhengchong/CatVTON', 'CatVTON', ['mix-48k-1024/attention/*', 'SCHP/*']),
    ('booksforcharlie/stable-diffusion-inpainting', 'sd-inpainting', ['unet/*', 'scheduler/*', 'model_index.json']),
    ('stabilityai/sd-vae-ft-mse', 'sd-vae-ft-mse', ['config.json', 'diffusion_pytorch_model.safetensors']),
]:
    print('Downloading', repo, '…', flush=True)
    snapshot_download(repo, local_dir=os.path.join(WEIGHTS, folder), allow_patterns=patterns)

print('All model files are in', WEIGHTS)
