# Shared by the Blender workshops for surfaces (walls.py, ground.py): stains, slopes and saving. Everything repeats without a seam.
import numpy as np, OpenImageIO as oiio

clamp = lambda v, a=0.0, b=1.0: np.clip(v, a, b); smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(clamp((v - a) / (b - a)))
def lin(c): v = np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055)
lum = lambda c: c @ np.array([.2126, .7152, .0722])
half = lambda v: (v[::2, ::2] + v[1::2, ::2] + v[::2, 1::2] + v[1::2, 1::2]) / 4
grow = lambda v, n: np.max([np.roll(np.roll(v, i, 0), j, 1) for i in (-n, 0, n) for j in (-n, 0, n)], 0)

class Tile:
    """A square of R pixels that is S units wide."""
    def __init__(t, R, S=512): t.R, t.S = R, S; t.fx, t.fy = np.meshgrid(np.fft.fftfreq(R) * R, np.fft.fftfreq(R) * R)
    def noise(t, seed, slope=1.6, lo=1, hi=400, sx=1.0, sy=1.0):
        """Random stains between lo and hi waves per tile, mean 0, spread 1. sx, sy stretch them."""
        f = np.hypot(t.fx * sx, t.fy * sy); amp = np.where((f >= lo) & (f <= hi), np.maximum(f, 1e-3) ** -slope, 0); v = np.fft.ifft2(np.fft.fft2(np.random.default_rng(seed).standard_normal((t.R, t.R))) * amp).real; return (v - v.mean()) / v.std()
    def blur(t, v, r): k = np.exp(-2 * np.pi ** 2 * ((t.fx * r / t.S) ** 2 + (t.fy * r / t.S) ** 2)); return np.fft.ifft2(np.fft.fft2(v) * k).real
    def drip(t, src, reach):
        """What water carries down from every ledge."""
        k = np.exp(-t.S / t.R / reach); out = np.zeros_like(src); run = np.zeros(t.R)
        for y in list(range(t.R)) * 2: run = np.maximum(run * k, src[y]); out[y] = run
        return out
    def slope(t, h, k): return -(np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k * t.R / t.S / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k * t.R / t.S / 2

def save(path, a, how):
    a8 = np.rint(clamp(a) * 255).astype(np.uint8); a8 = a8[..., None] if a8.ndim == 2 else a8; sp = oiio.ImageSpec(a8.shape[1], a8.shape[0], a8.shape[2], 'uint8'); sp.attribute('compression', how); o = oiio.ImageOutput.create(str(path)); assert o.open(str(path), sp), o.geterror(); o.write_image(a8); o.close(); print(path.name, path.stat().st_size // 1024, 'KB')
def passes(path):
    """Everything in an EXR, by channel name."""
    i = oiio.ImageInput.open(str(path)); out = {}
    while True:
        sp = i.spec(); a = np.asarray(i.read_image('float')).reshape(sp.height, sp.width, sp.nchannels); [out.__setitem__(c, a[..., k]) for k, c in enumerate(sp.channelnames)]
        if not i.seek_subimage(i.current_subimage() + 1, 0): break
    i.close(); return out
