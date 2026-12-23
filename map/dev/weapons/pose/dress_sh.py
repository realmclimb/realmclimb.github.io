"""quick.py 用：盾背在背上時，皮件壓平（遊戲裡 weapon_play.mjs 做同一件事）。"""
def dress(M, W, p):
    s, g = p['gear']['trial-shield']; M.skip = () if s or g is None else ('shieldStrap',); out = []
    if M.skip:
        for v, c, t, par, loc, name in M.rigid:
            if name == 'shieldStrap': q = v @ loc[:3, :3].T + loc[:3, 3]; q = q * (1, 1, .12); out.append((q @ g[:3, :3].T + g[:3, 3], c, t))
    return out
