import io
import os
import threading

import numpy as np
from PIL import Image, ImageOps

from leaf_info import GENERIC, describe

HERE = os.path.dirname(os.path.abspath(__file__))
LEAF_DIR = os.path.join(HERE, 'leaf')
SUFFIX = '_leaf_model.h5'
MIN_CONF = float(os.getenv('LEAF_MIN_CONF', '0.8'))
MIN_MARGIN = float(os.getenv('LEAF_MIN_MARGIN', '0.3'))
MIN_PLANT = float(os.getenv('LEAF_MIN_PLANT', '0.10'))
MAX_SIDE = 1024

MULTI = 'multi'
MULTI_CROPS = {'apple': 'Apple', 'corn': 'Corn', 'pepper': 'Pepper_bell', 'potato': 'Potato',
               'strawberry': 'Strawberry', 'tomato': 'Tomato'}
MULTI_SURE = float(os.getenv('LEAF_MULTI_SURE', '0.80'))
MULTI_CROP_MASS = float(os.getenv('LEAF_MULTI_CROP_MASS', '0.30'))
MULTI_DETECTOR = float(os.getenv('LEAF_MULTI_DETECTOR', '0.50'))
MULTI_NOT_LEAF = float(os.getenv('LEAF_MULTI_NOT_LEAF', '0.50'))

_models = {}
_lock = threading.Lock()


def model_names():
    if not os.path.isdir(LEAF_DIR):
        return []
    return sorted(f[:-len(SUFFIX)] for f in os.listdir(LEAF_DIR) if f.endswith(SUFFIX))


def model_name(crop):
    return MULTI if crop in MULTI_CROPS else crop


def crops():
    out = []
    for name in model_names():
        if name == MULTI:
            if read_classes(MULTI):
                out += list(MULTI_CROPS)
        else:
            out.append(name)
    return sorted(out)


def read_classes(crop):
    path = os.path.join(LEAF_DIR, f'{crop}_classes.txt')
    if not os.path.exists(path):
        return []
    with open(path, encoding='utf-8') as f:
        return [line.strip() for line in f if line.strip() and not line.lstrip().startswith('#')]


def load(crop):
    name = model_name(crop)
    with _lock:
        if name not in _models:
            os.environ.setdefault('KERAS_BACKEND', 'torch')
            import keras
            _models[name] = keras.models.load_model(os.path.join(LEAF_DIR, name + SUFFIX), compile=False)
        return _models[name]


def bn_num(n):
    return str(n).translate(str.maketrans('0123456789', '০১২৩৪৫৬৭৮৯'))


def plant_ratio(img):
    hsv = np.asarray(img.resize((128, 128)).convert('HSV'), dtype='float32')
    hue = hsv[..., 0] * 360.0 / 255.0
    sat, val = hsv[..., 1] / 255.0, hsv[..., 2] / 255.0
    plant = (hue >= 30) & (hue <= 170) & (sat >= 0.18) & (val >= 0.15)
    return float(plant.mean())


def make_views(img):
    w, h = img.size
    cw, ch = int(w * 0.8), int(h * 0.8)
    l, t = (w - cw) // 2, (h - ch) // 2
    return [img, ImageOps.mirror(img), img.crop((l, t, l + cw, t + ch))]


def decide(view_probs, plant):
    mean = view_probs.mean(axis=0)
    order = np.argsort(-mean)
    conf, margin = float(mean[order[0]]), float(mean[order[0]] - mean[order[1]])
    agree = len(set(int(v.argmax()) for v in view_probs)) == 1
    if plant < MIN_PLANT:
        return 'not_leaf', mean
    if not agree:
        return 'unsure', mean
    if conf < MIN_CONF or margin < MIN_MARGIN:
        return 'low_conf', mean
    return None, mean


_fm = {}
_det = {}


def _multi_forward(model):
    import keras
    with _lock:
        if 'fm' not in _fm:
            gap = next(l for l in model.layers if l.__class__.__name__ == 'GlobalAveragePooling2D')
            _fm['fm'] = keras.Model(model.input, [gap.output, model.output])
        return _fm['fm']


def _detector():
    if 'd' not in _det:
        f = os.path.join(LEAF_DIR, 'multi_detector.npz')
        _det['d'] = np.load(f) if os.path.exists(f) else None
    return _det['d']


def predict_multi(crop, data):
    model = load(crop)
    import keras

    names = read_classes(MULTI)
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGB')
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    plant = plant_ratio(img)
    x = np.asarray(img.resize((224, 224), Image.BILINEAR), dtype='float32')[None]
    gap_f, probs = _multi_forward(model).predict(x, verbose=0)
    gap_f = keras.ops.convert_to_numpy(gap_f)[0]
    probs = keras.ops.convert_to_numpy(probs)[0]
    if len(names) != len(probs):
        raise ValueError('multi_classes.txt এর ক্লাস সংখ্যা মডেলের সাথে মেলে না')

    idx = [i for i, n in enumerate(names) if n.startswith(MULTI_CROPS[crop] + '___')]
    nl = names.index('not_leaf') if 'not_leaf' in names else None

    def dis(n):
        return n.split('___', 1)[1] if '___' in n else n

    scores = []
    for i in idx:
        d = dis(names[i])
        if d == 'healthy':
            scores.append(float(probs[i]))
        else:
            scores.append(float(sum(probs[j] for j, n in enumerate(names) if n != 'not_leaf' and dis(n) == d)))
    scores = np.array(scores)
    mass = min(1.0, float(scores.sum()))
    q = scores / max(float(scores.sum()), 1e-9)
    order = np.argsort(-q)
    shared = {dis(n) for n in names if '___' in n and dis(n) != 'healthy'
              and sum(1 for m in names if '___' in m and dis(m) == dis(n)) > 1}

    in_domain = None
    det = _detector()
    if det is not None:
        ent = float(-(probs * np.log(probs + 1e-9)).sum())
        feats = np.concatenate([gap_f, probs[:nl] if nl is not None else probs, probs[nl:nl + 1] if nl is not None else [],
                                [ent, float(probs.max())]]).astype('float32')
        z = float(((feats - det['mean']) / det['scale']) @ det['coef'] + det['intercept'])
        in_domain = 1.0 / (1.0 + np.exp(-z))

    reason = None
    if plant < MIN_PLANT or (nl is not None and probs[nl] >= MULTI_NOT_LEAF) or (in_domain is not None and in_domain < MULTI_DETECTOR):
        reason = 'not_leaf'
    elif mass < MULTI_CROP_MASS:
        reason = 'wrong_crop'
    elif float(q[order[0]]) < MULTI_SURE:
        reason = 'low_conf'
    top = [{**describe(names[idx[j]]), 'conf': round(float(q[j]), 4), 'shared': dis(names[idx[j]]) in shared} for j in order[:3]]
    return {'crop': crop, 'classesMissing': False, 'minConf': MULTI_SURE, 'sure': reason is None,
            'reason': reason, 'plant': round(plant, 3), 'cropMatch': round(mass, 3),
            'leafScore': None if in_domain is None else round(float(in_domain), 3), 'top': top}


def predict(crop, data):
    if crop in MULTI_CROPS:
        if crop not in crops():
            raise LookupError(f'{crop} ফসলের পাতার মডেল পাওয়া যায়নি')
        return predict_multi(crop, data)
    if crop not in crops():
        raise LookupError(f'{crop} ফসলের পাতার মডেল পাওয়া যায়নি')
    model = load(crop)
    import keras

    _, h, w, _ = model.input_shape
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert('RGB')
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    plant = plant_ratio(img)

    batch = np.stack([
        keras.ops.convert_to_numpy(keras.ops.image.resize(np.asarray(v, dtype='float32'), (h, w), interpolation='bilinear', antialias=False))
        for v in make_views(img)
    ])
    view_probs = keras.ops.convert_to_numpy(model.predict(batch, verbose=0))
    reason, probs = decide(view_probs, plant)

    names = read_classes(crop)
    missing = len(names) != len(probs)
    top = []
    for i in np.argsort(-probs)[:3]:
        if missing:
            info = {'en': f'class_{i}', 'bn': f'ক্লাস {bn_num(i + 1)}', 'healthy': False, 'advice': GENERIC}
        else:
            info = describe(names[i])
        top.append({**info, 'conf': round(float(probs[i]), 4)})
    return {'crop': crop, 'classesMissing': missing, 'minConf': MIN_CONF, 'sure': reason is None,
            'reason': reason, 'plant': round(plant, 3), 'top': top}
