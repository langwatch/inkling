"""Agreement metrics for a judge's scores against the owner's votes; the same as src/owner-draft.mjs."""


def _ranks(a):
    idx = sorted(range(len(a)), key=lambda i: a[i])
    r = [0.0] * len(a)
    i = 0
    while i < len(idx):
        j = i
        while j + 1 < len(idx) and a[idx[j + 1]] == a[idx[i]]:
            j += 1
        for k in range(i, j + 1):
            r[idx[k]] = (i + j) / 2 + 1
        i = j + 1
    return r


def spearman(x, y):
    rx, ry = _ranks(x), _ranks(y)
    mx, my = sum(rx) / len(rx), sum(ry) / len(ry)
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    dx = sum((a - mx) ** 2 for a in rx) ** 0.5
    dy = sum((b - my) ** 2 for b in ry) ** 0.5
    return num / (dx * dy) if dx and dy else 0.0


def pairwise(pred, gold):
    ok = n = 0
    for i in range(len(gold)):
        for j in range(i + 1, len(gold)):
            if gold[i] == gold[j]:
                continue
            n += 1
            d = (pred[i] - pred[j]) * (gold[i] - gold[j])
            ok += 1 if d > 0 else 0.5 if d == 0 else 0
    return ok / n if n else None


def auc(pred, gold):
    pos = [p for p, g in zip(pred, gold) if g > 0]
    neg = [p for p, g in zip(pred, gold) if g < 0]
    if not pos or not neg:
        return None
    s = sum(1 if p > q else 0.5 if p == q else 0 for p in pos for q in neg)
    return s / (len(pos) * len(neg))


def agreement(pred, gold):
    return {"n": len(gold), "spearman": spearman(pred, gold), "pairwise": pairwise(pred, gold), "auc": auc(pred, gold)}
