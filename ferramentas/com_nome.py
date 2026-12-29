"""Roda outro programa desta pasta com o nome da música lido de um arquivo.

Uso: python com_nome.py nome.txt programa.py argumentos...      (o argumento {nome} vira o nome)

O nome vem do YouTube: pela linha de comando do Windows, aspas nele estragariam os argumentos.
"""
import pathlib
import runpy
import sys

nome = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8-sig").strip()
programa = pathlib.Path(__file__).with_name(sys.argv[2])
sys.argv = [str(programa), *(nome if a == "{nome}" else a for a in sys.argv[3:])]
runpy.run_path(str(programa), run_name="__main__")
