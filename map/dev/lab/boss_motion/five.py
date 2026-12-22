from draw import *

v = View(sys.argv[1])
data = np.load(sys.argv[1] + "-blender.npz")
im = Image.new("RGB", (5 * 220, 152 * len(data["frames"])))
for j, (f, p) in enumerate(zip(data["frames"], data["p"])):
    err = np.linalg.norm(p - Motion.points(v, f), axis=1)
    print(f, err.max())
    v.points = lambda i: p
    for k, (a, e) in enumerate(
        [(np.pi, 0.11), (0, 0.11), (np.pi * 0.5, 0.11), (-np.pi * 0.5, 0.11), (0, 1.57)]
    ):
        shot = v.draw(
            f,
            220,
            152,
            a - v.rows[f][4],
            e,
            (26 if k == 4 else 38) * (1 if "earL" in v.names else 1.35),
        )
        ImageDraw.Draw(shot).text((4, 4), str(f), "black")
        im.paste(shot, (220 * k, j * 152))
im.save(sys.argv[1] + "-five.jpg", quality=90)
