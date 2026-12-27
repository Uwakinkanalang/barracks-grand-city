"""Puts Google GNM and its two models next to the studio's own Python. setup.bat runs it; it skips what is already there."""
import hashlib, io, os, sys, tarfile, urllib.request
from pathlib import Path

HOME = Path(os.environ.get('GRAND_CITY_STUDIO', Path.home() / 'GrandCityStudio'))
VERSION = '69a73d4e70c0daacdb2af9e71cc8e52260868781'
MODELS = {'gnm_body.npz': '262c7a3ff1a3b28926b3b251324a58c465eace7a8d1950c9da28f41db3556353', 'gnm_head.npz': '89bfb586614cf9baf7afbbe552877d6e96ea9d1877117fb8d01ebca0b0a2fc44'}


def fetch(url, what):
    print('Downloading', what + '...', flush=True)
    with urllib.request.urlopen(url, timeout=60) as r: return r.read()


def main():
    version = HOME / 'gnm' / 'VERSION.txt'
    if not (version.exists() and version.read_text().strip() == VERSION):
        with tarfile.open(fileobj=io.BytesIO(fetch(f'https://codeload.github.com/google/GNM/tar.gz/{VERSION}', 'Google GNM (53 MB)'))) as pack:
            for m in pack:
                m.name = m.name.partition('/')[2]
                if m.isfile() and (m.name in ('LICENSE', 'gnm/gnm_specs.py') or m.name.startswith('gnm/shape/') and '/assets/' not in m.name and '/textures/' not in m.name): pack.extract(m, HOME / 'gnm', filter='data')
        version.write_text(VERSION)
    (HOME / 'models').mkdir(exist_ok=True)
    for name, code in MODELS.items():
        at = HOME / 'models' / name
        if at.exists() and hashlib.sha256(at.read_bytes()).hexdigest() == code: continue
        data = fetch('https://huggingface.co/google/gnm-v4/resolve/main/v4_0/' + name, 'the model ' + name)
        if hashlib.sha256(data).hexdigest() != code: sys.exit(f'{name} is not the version this studio was tested with. Nothing was saved. Try again later.')
        at.write_bytes(data)
    print('Google GNM is ready in', HOME)


if __name__ == '__main__':
    main()
