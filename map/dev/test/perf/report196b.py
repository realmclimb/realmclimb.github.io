"""產生固定碼頭與沿途取樣的 CSV 及折線圖。"""
import csv
import json
import sys
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt


def collect(root):
    legs = json.loads((root/'extreme-legs.json').read_text())
    records = json.loads((root/'extreme.json').read_text())
    assert len(legs) >= 135 and len(legs) % 27 == 0
    assert all(x['remaining'] < 3.1 and not x['dead'] for x in legs)
    print('走測', len(legs), sum(x['frames'] for x in legs), sum(x['meters'] for x in legs))
    assert [r['name'] for r in records] == ['dock'] + [
        name for lap in range(1,len(legs)//27+1)
        for name in [f'{lap}-{i}' for i in (6,11,20,26)] + [f'dock-{lap}']]
    return records


def flatten(records):
    rows = []
    for record in records:
        h, s, c = record['heap'], record['gpu']['sum'], record['census']
        assert not (record['failed'] or record['error'])
        if record['name'].startswith('dock'):
            assert not c['pending'] and not c['retry']
        row = dict(phase=record['name'], used=h['usedSize'], backing=h['backingStorageSize'],
                   total=h['usedSize'] + h['backingStorageSize'], gpu=sum(s.values()),
                   attributes=sum(record['sizes'].values()), **s,
                   **record['dom'], **record['info'], sceneTextures=record['textures'])
        for k, v in c.items():
            row[k] = len(v) if isinstance(v, list) else v
        rows.append(row)
    return rows


def write(rows, path):
    with path.open('w',newline='') as f:
        writer = csv.DictWriter(f, fieldnames=rows[0], lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


def draw(rows, dest):
    write(rows, dest/'route.csv')
    docks = [i for i,r in enumerate(rows) if r['phase'].startswith('dock')]
    fig, axes = plt.subplots(2,1,figsize=(10,6),layout='constrained')
    fig.suptitle('Extreme   /   Dock after streaming + forced GC',fontsize=16)
    for ax,k,title,color in zip(axes,['total','gpu'],['JS + backing (MB)','WebGL estimate (MB)'],['#116959','#235aa7']):
        route = [r[k]/1e6 for r in rows]
        fixed = [route[i] for i in docks]
        ax.plot(route, color='#bac3ce',marker='.',label='Route samples')
        ax.plot(docks,fixed,color=color,marker='o',lw=2,label='Fixed dock')
        for i,v in zip(docks,fixed):
            ax.annotate(f'{v:.1f}',(i,v),xytext=(0,9),textcoords='offset points',ha='center',color=color,weight='bold')
        ax.set_ylabel(title)
        ax.set_xticks(docks,['Start']+['Lap '+str(i) for i in range(1,len(docks))])
        ax.grid(alpha=.18)
        ax.margins(y=.26)
        ax.spines[['top','right']].set_visible(False)
    axes[0].legend(loc='lower left',bbox_to_anchor=(0,1),ncol=2,frameon=False)
    fig.savefig(dest/'curve.png',dpi=130)


if __name__ == '__main__':
    output = Path(sys.argv[2])
    output.mkdir(parents=True,exist_ok=True)
    records = collect(Path(sys.argv[1]))
    draw(flatten(records),output)
    changes = []
    previous = None
    for row in records:
        if not row['name'].startswith('dock'):
            continue
        if previous:
            change = {'phase': row['name']}
            for key in ('registry','near'):
                old, new = (set(r['census'][key]) for r in (previous,row))
                change[key+'In'] = ' '.join(sorted(new-old))
                change[key+'Out'] = ' '.join(sorted(old-new))
            for key, a, b in [('uploaded',row,previous),('gone',previous,row)]:
                change[key] = ' '.join(sorted(t[0] for t in a['big']
                                              if t not in b['big'] and t[0].endswith('.jpg')))
            changes.append(change)
        previous = row
    write(changes,output/'changes.csv')

    if len(sys.argv)>3:
        control = json.loads((Path(sys.argv[3])/'extreme.json').read_text())
        assert [r['name'] for r in control] == ['early','dock']
        write(flatten(control),output/'control.csv')
