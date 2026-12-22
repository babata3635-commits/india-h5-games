"""旧游戏 v2 重做美术总入口。用法：python3 art.py <svg输出目录> [游戏,逗号分隔：masala,diya,blocks,rang]"""
import importlib, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: F401
import kit

if __name__ == '__main__':
    kit.setup(sys.argv[1])
    for g in (sys.argv[2].split(',') if len(sys.argv) > 2 else ['masala', 'diya', 'blocks', 'rang']):
        importlib.import_module(g).build()
    kit.manifest()
    print(len(kit.ITEMS), 'sprites')
