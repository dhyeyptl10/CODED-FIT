"""Fast checks that need no GPU and no model weights."""
import json

import numpy as np
import pytest
import torch
from PIL import Image, ImageDraw

from cfvton import config, lora
from cfvton.dataset import check, is_eval
from cfvton.garment import prepare as prepare_garment
from cfvton.images import fit, unfit
from cfvton.protect import face_mask, restore_face
from cfvton.sizefit import judge, recommend


# ---------------------------------------------------------------- size fit

CHART = {
    'S': {'chestIn': 40, 'waistIn': 38, 'shoulderIn': 17, 'sleeveIn': 24.5},
    'M': {'chestIn': 43, 'waistIn': 41, 'shoulderIn': 18, 'sleeveIn': 25},
    'L': {'chestIn': 46, 'waistIn': 44, 'shoulderIn': 19, 'sleeveIn': 25.5},
    'XL': {'chestIn': 49, 'waistIn': 47, 'shoulderIn': 20, 'sleeveIn': 26},
}


def test_regular_body_gets_middle_size():
    body = {'chestIn': 37.5, 'waistIn': 33, 'shoulderIn': 17.5, 'sleeveIn': 24.5}
    r = recommend(body, CHART, 'tops', 'regular')
    assert r['size'] == 'M'
    assert r['sizes'][0]['size'] == 'M'


def test_preferred_fit_moves_the_size():
    body = {'chestIn': 37.5, 'waistIn': 33, 'shoulderIn': 17.5, 'sleeveIn': 24.5}
    assert recommend(body, CHART, 'tops', 'slim')['size'] in ('S', 'M')
    assert recommend(body, CHART, 'tops', 'relaxed')['size'] in ('L', 'XL')


def test_too_small_garment_is_called_tight():
    verdict, penalty = judge(-2.0, 4.5, 8.0)
    assert verdict == 'too tight' and penalty > 0
    assert judge(6.0, 4.5, 8.0) == ('good', 0.0)


def test_no_shared_measurements_is_an_error():
    with pytest.raises(ValueError):
        recommend({'inseamIn': 30}, CHART, 'tops')


# ------------------------------------------------------------ image frame

def test_fit_and_unfit_round_trip():
    arr = (np.random.rand(1200, 900, 3) * 255).astype(np.uint8)
    canvas, box = fit(arr, config.INPUT_W, config.INPUT_H)
    assert canvas.shape == (config.INPUT_H, config.INPUT_W, 3)
    back = unfit(canvas, box)
    assert back.shape[:2] == (box.height, box.width)
    assert abs(box.width / box.height - 900 / 1200) < 0.01
    # padding is black, the photo is not moved off-centre
    assert box.left == (config.INPUT_W - box.width) // 2


# ------------------------------------------------------------------- LoRA

class Tiny(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.single_blocks = torch.nn.ModuleList([torch.nn.ModuleDict({'linear1': torch.nn.Linear(8, 8),
                                                                       'linear2': torch.nn.Linear(8, 8)})])

    def forward(self, x):
        b = self.single_blocks[0]
        return b['linear2'](b['linear1'](x))


def test_lora_starts_as_a_no_op_and_round_trips(tmp_path):
    torch.manual_seed(0)
    net = Tiny()
    x = torch.randn(4, 8)
    before = net(x).detach()
    names = lora.inject(net, rank=4, alpha=4)
    assert names == ['single_blocks.0.linear1', 'single_blocks.0.linear2']
    assert torch.allclose(net(x), before)  # "up" starts at zero
    for p in lora.lora_parameters(net):
        p.data.normal_()
    trained = net(x).detach()
    assert not torch.allclose(trained, before)

    path = tmp_path / 'a.safetensors'
    lora.save(net, path, {'name': 'test', 'step': 7})
    fresh = Tiny()
    fresh.load_state_dict({k.replace('.base', ''): v for k, v in net.state_dict().items()
                           if 'down' not in k and 'up' not in k})
    meta = lora.load(fresh, path)
    assert meta['step'] == 7 and meta['rank'] == 4
    assert torch.allclose(fresh(x), trained, atol=1e-6)
    lora.set_enabled(fresh, False)
    assert torch.allclose(fresh(x), before, atol=1e-6)


# ---------------------------------------------------------- garment prep

def test_flat_lay_is_cropped_to_the_garment():
    img = Image.new('RGB', (1000, 1000), (250, 250, 250))
    ImageDraw.Draw(img).rectangle((350, 300, 650, 700), fill=(30, 60, 140))
    out, rep = prepare_garment(img)
    assert rep.plain_background and rep.cropped
    assert out.width < 400 and out.height < 500


def test_busy_background_is_left_alone():
    arr = (np.random.rand(600, 600, 3) * 255).astype(np.uint8)
    out, rep = prepare_garment(Image.fromarray(arr))
    assert not rep.plain_background and out.size == (600, 600)


# ------------------------------------------------------------ face guard

def _pose_with_face(cx, cy, r):
    ang = np.linspace(0, 2 * np.pi, 68, endpoint=False)
    pts = np.stack([cx + r * np.cos(ang), cy + r * 1.2 * np.sin(ang)], axis=1)
    return {'faces': pts[None]}


def test_face_is_restored_exactly_at_its_centre():
    h, w = 400, 300
    pose = _pose_with_face(0.5, 0.25, 0.08)
    mask = face_mask(pose, h, w)
    assert mask.max() > 0.99 and mask[h - 1, w - 1] == 0
    original = np.full((h, w, 3), 200, np.uint8)
    result = np.zeros((h, w, 3), np.uint8)
    out = restore_face(original, result, mask)
    assert (out[int(0.25 * h), int(0.5 * w)] == 200).all()
    assert (out[h - 1, 0] == 0).all()


def test_no_face_points_means_no_mask():
    assert face_mask({'faces': -np.ones((1, 68, 2))}, 100, 100).max() == 0


# --------------------------------------------------------------- dataset

def _photo(path, size, colour):
    img = Image.new('RGB', size, (245, 245, 245))
    d = ImageDraw.Draw(img)
    for i in range(0, size[0], 16):  # texture, so it is not flagged as blurry
        d.line((i, 0, i, size[1]), fill=(200, 200, 200))
    d.rectangle((size[0] // 4, size[1] // 4, 3 * size[0] // 4, 3 * size[1] // 4), fill=colour)
    img.save(path)


def _dataset(root, consent='C-001', size='M'):
    (root / 'shirts' / 'oxford').mkdir(parents=True)
    (root / 'models.json').write_text(json.dumps({'m01': {'consent': consent, 'heightCm': 178, 'chestIn': 38}}))
    folder = root / 'shirts' / 'oxford'
    _photo(folder / 'product.jpg', (1000, 1200), (20, 40, 120))
    _photo(folder / 'model_01.jpg', (900, 1200), (20, 40, 120))
    (folder / 'info.json').write_text(json.dumps({
        'category': 'tops', 'sizes': {'M': {'chestIn': 42, 'shoulderIn': 18}},
        'photos': {'model_01.jpg': {'model': 'm01', 'size': size}}}))


def test_good_dataset_passes(tmp_path):
    _dataset(tmp_path)
    rep = check(tmp_path)
    assert rep.ok, rep.errors
    assert len(rep.pairs) == 1 and rep.pairs[0].body['chestIn'] == 38


def test_missing_consent_blocks_training(tmp_path):
    _dataset(tmp_path, consent='')
    rep = check(tmp_path)
    assert any('consent' in e for e in rep.errors)


def test_unknown_size_is_an_error(tmp_path):
    _dataset(tmp_path, size='XXL')
    assert any('not in the size chart' in e for e in check(tmp_path).errors)


def test_held_out_split_is_stable_and_by_product():
    assert is_eval('shirts-oxford') == is_eval('shirts-oxford')
    ids = [f'p{i}' for i in range(2000)]
    share = sum(is_eval(i) for i in ids) / len(ids)
    assert 0.07 < share < 0.13


def test_low_confidence_face_is_ignored():
    from cfvton.pose import face_points
    pose = _pose_with_face(0.5, 0.25, 0.08)
    assert len(face_points({**pose, 'face_score': 0.95})) == 68
    assert len(face_points({**pose, 'face_score': 0.38})) == 0
    assert face_mask({**pose, 'face_score': 0.38}, 100, 100).max() == 0


def test_merged_adapter_gives_the_same_output():
    torch.manual_seed(1)
    net = Tiny()
    x = torch.randn(4, 8)
    lora.inject(net, rank=4, alpha=8)
    for p in lora.lora_parameters(net):
        p.data.normal_()
    with torch.no_grad():
        expected = net(x)
        assert lora.merge(net) == 2
        assert isinstance(net.single_blocks[0]['linear1'], torch.nn.Linear)
        assert torch.allclose(net(x), expected, atol=1e-5)


# ---------------------------------------------------------------- focus and paste-back

def _pose(points: dict) -> dict:
    """A one-person pose from {body index: (x, y)} in 0..1."""
    cand = [[x, y] for x, y in points.values()]
    subset = np.full((1, 20), -1.0)
    for k, i in enumerate(points):
        subset[0, i] = k
    return {'bodies': {'candidate': cand, 'subset': subset}}


# A person standing in the left third of a wide photo.
LEFT_PERSON = _pose({0: (.2, .2), 1: (.2, .28), 2: (.15, .29), 3: (.13, .42), 4: (.12, .54), 5: (.25, .29),
                     6: (.27, .42), 7: (.28, .54), 8: (.17, .58), 9: (.17, .75), 10: (.17, .9),
                     11: (.23, .58), 12: (.23, .75), 13: (.23, .9)})


def test_focus_box_frames_the_person_in_model_shape():
    from cfvton.compose import focus_box
    box = focus_box(LEFT_PERSON, 1800, 1200)
    assert box is not None
    left, top, right, bottom = box
    assert 0 <= left and right <= 1800 and 0 <= top and bottom <= 1200
    assert abs((right - left) / (bottom - top) - config.INPUT_W / config.INPUT_H) < 0.02
    assert left < 0.12 * 1800 and right > 0.28 * 1800      # wrists inside
    assert right < 0.6 * 1800                                # the rest of the photo left out


def test_no_person_means_no_focus():
    from cfvton.compose import focus_box
    assert focus_box({'bodies': {'candidate': [], 'subset': np.zeros((0, 20))}}, 800, 1200) is None


def test_paste_back_changes_only_the_garment_area():
    from cfvton.compose import change_region, paste_back
    h, w = 1200, 1800
    original = np.full((h, w, 3), 50, np.uint8)
    generated = np.full((h, w, 3), 200, np.uint8)
    region = change_region(LEFT_PERSON, h, w, 'tops')
    out = paste_back(original, generated, region, (0, 0, w, h))
    assert out[int(.45 * h), int(.2 * w)].tolist() == [200, 200, 200]   # chest: new garment
    assert out[int(.5 * h), int(.8 * w)].tolist() == [50, 50, 50]       # someone/something else: untouched
    assert out[int(.85 * h), int(.2 * w)].tolist() == [50, 50, 50]      # shins: untouched for a top
