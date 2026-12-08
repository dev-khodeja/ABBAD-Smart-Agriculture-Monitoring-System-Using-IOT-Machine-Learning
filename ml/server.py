import io, json, os, threading
import torch
import torchvision
import timm
from flask import Flask, request, jsonify
from PIL import Image, ImageOps
from torchvision import transforms

import leaf

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.getenv('MODEL_PATH', os.path.join(HERE, 'ip102_model.pt'))
IMG_SIZE = int(os.getenv('IMG_SIZE', '224'))
PORT = int(os.getenv('ML_PORT', '8000'))
TTA = os.getenv('TTA', '1') == '1'
MULTI_VIEW = os.getenv('MULTI_VIEW', '1') == '1'

ONLY_GROUPS = [g.strip() for g in os.getenv('ONLY_GROUPS', '').split(',') if g.strip()]

CLASS_ORDER = os.getenv('CLASS_ORDER', 'numeric')

classes = json.load(open(os.path.join(HERE, 'classes.json'), encoding='utf-8'))
order = list(range(102)) if CLASS_ORDER == 'numeric' else sorted(range(102), key=str)
names = [classes[order[i]] for i in range(102)]

model = torchvision.models.efficientnet_b0(weights=None, num_classes=102)
model.load_state_dict(torch.load(MODEL_PATH, map_location='cpu', weights_only=True))
model.eval()

prep = transforms.Compose([
    transforms.Resize((IMG_SIZE, IMG_SIZE)),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
])

GATE_PATH = os.getenv('GATE_WEIGHTS', os.path.join(HERE, 'gate_effnet_b0.pth'))
INSECT_IDS = list(range(300, 327)) + list(range(72, 80))
gate = None
if os.path.exists(GATE_PATH):
    gate = timm.create_model('efficientnet_b0', pretrained=False)
    gate.load_state_dict(torch.load(GATE_PATH, map_location='cpu', weights_only=True))
    gate.eval()
else:
    print('[ML] সতর্কতা: gate_effnet_b0.pth পাওয়া যায়নি, "পোকা আছে কি না" ফিল্টার বন্ধ')

mask = None
if ONLY_GROUPS:
    mask = torch.tensor([0.0 if n['group'] in ONLY_GROUPS else float('-inf') for n in names])


def make_views(img):
    base = [img]
    if MULTI_VIEW:
        w, h = img.size
        cw, ch = int(w * 0.7), int(h * 0.7)
        l, t = (w - cw) // 2, (h - ch) // 2
        base.append(img.crop((l, t, l + cw, t + ch)))
    views = list(base)
    if TTA:
        views += [ImageOps.mirror(v) for v in base]
    return views, len(base)


def gate_view(gp, i, n):
    p = gp[i] if gp.shape[0] == n else (gp[i] + gp[i + n]) / 2
    ins = p[INSECT_IDS]
    top = torch.topk(ins, 5)
    return round(float(ins.sum()), 4), [[INSECT_IDS[j], round(float(v), 4)] for v, j in zip(top.values.tolist(), top.indices.tolist())]


def classify(img_bytes, k=5):
    img = Image.open(io.BytesIO(img_bytes)).convert('RGB')
    views, n = make_views(img)
    batch = torch.stack([prep(v) for v in views])
    out = {'insect': None, 'gateIds': [], 'insectCrop': None, 'gateIdsCrop': []}
    with torch.no_grad():
        if gate is not None:
            gp = torch.softmax(gate(batch), dim=1)
            out['insect'], out['gateIds'] = gate_view(gp, 0, n)
            if n > 1:
                out['insectCrop'], out['gateIdsCrop'] = gate_view(gp, 1, n)
        logits = model(batch)
        if mask is not None:
            logits = logits + mask
        probs = torch.softmax(logits, dim=1).mean(dim=0)
    top = torch.topk(probs, k)
    out['top'] = [{**names[i], 'conf': round(float(p), 4)} for p, i in zip(top.values.tolist(), top.indices.tolist())]
    return out

app = Flask(__name__)


@app.get('/health')
def health():
    return jsonify(ok=True, gate=gate is not None, classes=len(names), imgSize=IMG_SIZE, order=CLASS_ORDER, onlyGroups=ONLY_GROUPS, tta=TTA, multiView=MULTI_VIEW)


@app.post('/predict')
def predict():
    data = request.get_data()
    if not data:
        return jsonify(error='ছবি পাওয়া যায়নি'), 400
    try:
        return jsonify(classify(data))
    except Exception as e:
        return jsonify(error='ছবি পড়া যায়নি: ' + str(e)), 400

@app.post('/predict-leaf')
def predict_leaf():
    data = request.get_data()
    if not data:
        return jsonify(error='ছবি পাওয়া যায়নি'), 400
    try:
        return jsonify(leaf.predict(request.args.get('crop', 'rice'), data))
    except LookupError as e:
        return jsonify(error=str(e)), 404
    except Exception as e:
        return jsonify(error='পাতার ছবি পড়া যায়নি: ' + str(e)), 400


def warm_up_leaf_models():
    seen = set()
    for crop in leaf.crops():
        name = leaf.model_name(crop)
        if name in seen:
            continue
        seen.add(name)
        try:
            leaf.load(crop)
            print(f'[ML] পাতার মডেল তৈরি: {name}')
        except Exception as e:
            print(f'[ML] পাতার মডেল ({name}) চালু করা যায়নি: {e}')


if __name__ == '__main__':
    threading.Thread(target=warm_up_leaf_models, daemon=True).start()
    print(f'[ML] মডেল তৈরি, পোর্ট {PORT}')
    app.run(host='127.0.0.1', port=PORT, threaded=False)
