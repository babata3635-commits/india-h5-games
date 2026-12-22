"""Shaadi Sajao 全部美术 SVG 生成入口。用法：python3 art.py <svg输出目录> [模块...]"""
import sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from lib import Out
import items
out = Out(sys.argv[1])
only = set(sys.argv[2:])
mods = [('items', items)]
for name in ['board', 'people', 'ui', 'venues']:
    try:
        mods.append((name, __import__(name)))
    except ImportError:
        pass
for name, m in mods:
    if not only or name in only:
        m.build(out)
out.done()
print('svg', len(out.items))
