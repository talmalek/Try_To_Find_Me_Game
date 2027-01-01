import os
import time
import urllib.request
import numpy as np
from PIL import Image
import torch
import torch.nn as nn
import torch.nn.functional as F

MODEL_URL = "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.2.4/RealESRGAN_x4plus_anime_6B.pth"
MODEL_PATH = "/content/RealESRGAN_x4plus_anime_6B.pth"
INPUT_PATH = "/content/master_2k.png"
OUTPUT_PATH = "/content/master_map_04_8k.png"


def make_layer(basic_block, num_basic_block, **kwarg):
    return nn.Sequential(*[basic_block(**kwarg) for _ in range(num_basic_block)])


class ResidualDenseBlock(nn.Module):
    def __init__(self, num_feat=64, num_grow_ch=32):
        super().__init__()
        self.conv1 = nn.Conv2d(num_feat, num_grow_ch, 3, 1, 1)
        self.conv2 = nn.Conv2d(num_feat + num_grow_ch, num_grow_ch, 3, 1, 1)
        self.conv3 = nn.Conv2d(num_feat + 2 * num_grow_ch, num_grow_ch, 3, 1, 1)
        self.conv4 = nn.Conv2d(num_feat + 3 * num_grow_ch, num_grow_ch, 3, 1, 1)
        self.conv5 = nn.Conv2d(num_feat + 4 * num_grow_ch, num_feat, 3, 1, 1)
        self.lrelu = nn.LeakyReLU(negative_slope=0.2, inplace=True)

    def forward(self, x):
        x1 = self.lrelu(self.conv1(x))
        x2 = self.lrelu(self.conv2(torch.cat((x, x1), 1)))
        x3 = self.lrelu(self.conv3(torch.cat((x, x1, x2), 1)))
        x4 = self.lrelu(self.conv4(torch.cat((x, x1, x2, x3), 1)))
        x5 = self.conv5(torch.cat((x, x1, x2, x3, x4), 1))
        return x5 * 0.2 + x


class RRDB(nn.Module):
    def __init__(self, num_feat, num_grow_ch=32):
        super().__init__()
        self.rdb1 = ResidualDenseBlock(num_feat, num_grow_ch)
        self.rdb2 = ResidualDenseBlock(num_feat, num_grow_ch)
        self.rdb3 = ResidualDenseBlock(num_feat, num_grow_ch)

    def forward(self, x):
        out = self.rdb1(x)
        out = self.rdb2(out)
        out = self.rdb3(out)
        return out * 0.2 + x


class RRDBNet(nn.Module):
    def __init__(self, num_in_ch=3, num_out_ch=3, scale=4, num_feat=64, num_block=6, num_grow_ch=32):
        super().__init__()
        self.scale = scale
        self.conv_first = nn.Conv2d(num_in_ch, num_feat, 3, 1, 1)
        self.body = make_layer(RRDB, num_block, num_feat=num_feat, num_grow_ch=num_grow_ch)
        self.conv_body = nn.Conv2d(num_feat, num_feat, 3, 1, 1)
        self.conv_up1 = nn.Conv2d(num_feat, num_feat, 3, 1, 1)
        self.conv_up2 = nn.Conv2d(num_feat, num_feat, 3, 1, 1)
        self.conv_hr = nn.Conv2d(num_feat, num_feat, 3, 1, 1)
        self.conv_last = nn.Conv2d(num_feat, num_out_ch, 3, 1, 1)
        self.lrelu = nn.LeakyReLU(negative_slope=0.2, inplace=True)

    def forward(self, x):
        feat = self.conv_first(x)
        body_feat = self.conv_body(self.body(feat))
        feat = feat + body_feat
        feat = self.lrelu(self.conv_up1(F.interpolate(feat, scale_factor=2, mode="nearest")))
        feat = self.lrelu(self.conv_up2(F.interpolate(feat, scale_factor=2, mode="nearest")))
        return self.conv_last(self.lrelu(self.conv_hr(feat)))


def main():
    t0 = time.time()
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Using device: {device}")

    if not os.path.exists(MODEL_PATH):
        print(f"Downloading {MODEL_URL}...")
        urllib.request.urlretrieve(MODEL_URL, MODEL_PATH)

    model = RRDBNet(num_in_ch=3, num_out_ch=3, scale=4, num_feat=64, num_block=6, num_grow_ch=32)
    loadnet = torch.load(MODEL_PATH, map_location="cpu", weights_only=True)
    keyname = "params_ema" if "params_ema" in loadnet else "params"
    model.load_state_dict(loadnet[keyname], strict=True)
    model.eval().to(device)
    if device.type == "cuda":
        model.half()

    img = Image.open(INPUT_PATH).convert("RGB")
    w, h = img.size
    print(f"Loaded input: {w}x{h}")
    arr = np.asarray(img, dtype=np.float32) / 255.0

    scale = 4
    tile_size = 512
    tile_pad = 32
    out_w, out_h = w * scale, h * scale
    output = np.zeros((out_h, out_w, 3), dtype=np.uint8)

    tiles_x = (w + tile_size - 1) // tile_size
    tiles_y = (h + tile_size - 1) // tile_size
    total_tiles = tiles_x * tiles_y
    done = 0

    with torch.no_grad():
        for ty in range(tiles_y):
            for tx in range(tiles_x):
                x0 = tx * tile_size
                y0 = ty * tile_size
                x1 = min(x0 + tile_size, w)
                y1 = min(y0 + tile_size, h)

                px0 = max(x0 - tile_pad, 0)
                py0 = max(y0 - tile_pad, 0)
                px1 = min(x1 + tile_pad, w)
                py1 = min(y1 + tile_pad, h)

                patch = arr[py0:py1, px0:px1, :]
                tensor = torch.from_numpy(patch).permute(2, 0, 1).unsqueeze(0).to(device)
                if device.type == "cuda":
                    tensor = tensor.half()

                sr = model(tensor).float().clamp_(0.0, 1.0)

                cx0 = (x0 - px0) * scale
                cy0 = (y0 - py0) * scale
                cx1 = cx0 + (x1 - x0) * scale
                cy1 = cy0 + (y1 - y0) * scale

                cropped = sr[0, :, cy0:cy1, cx0:cx1].permute(1, 2, 0).cpu().numpy()
                output[y0 * scale:y1 * scale, x0 * scale:x1 * scale, :] = (cropped * 255.0 + 0.5).astype(np.uint8)

                done += 1
                print(f"Processed tile {done}/{total_tiles} ({time.time() - t0:.1f}s)")

    out_img = Image.fromarray(output, mode="RGB")
    out_img.save(OUTPUT_PATH, format="PNG", compress_level=3)
    elapsed = time.time() - t0
    print(f"DONE: saved {out_img.size[0]}x{out_img.size[1]} to {OUTPUT_PATH} in {elapsed:.1f}s")


if __name__ == "__main__":
    main()
