"""Bhoot Bhagao 美术总入口。用法：python3 art.py <svg 输出目录>（lib=材质滤镜，ghosts=小鬼和 Boss，props=炮车/墙/子弹/特效，icons=卡片和图标，scenes=背景）"""
import sys
import lib
lib.setup(sys.argv[1])
import ghosts, props, icons, scenes
ghosts.make(); props.small(); icons.make(); scenes.make()
lib.done()
