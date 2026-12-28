"""Junta instrumental, voz guia e notas num arquivo que o app abre, e refaz a lista de músicas.

Uso: python empacotar.py pasta_musicas id "Nome" instrumental.mp3 guia.mp3 notas.txt
     python empacotar.py pasta_musicas        (só refaz a lista)
Ponha - no lugar de guia.mp3 ou notas.txt quando a música não tiver.
"""
import base64
import json
import pathlib
import re
import sys

pasta = pathlib.Path(sys.argv[1])
if len(sys.argv) > 2:
    id_, nome, som, voz, notas = sys.argv[2:7]
    b64 = lambda p: base64.b64encode(pathlib.Path(p).read_bytes()).decode()
    dados = {"nome": nome, "som": b64(som)}
    if notas != "-":
        dados["notas"] = pathlib.Path(notas).read_text(encoding="utf-8")
    if voz != "-":
        dados["voz"] = b64(voz)
    (pasta / f"{id_}.js").write_text(
        f"(window.MUSICAS=window.MUSICAS||{{}})[{json.dumps(id_)}]={json.dumps(dados, ensure_ascii=False)};", encoding="utf-8")

lista = []
for arq in sorted(pasta.glob("*.js")):
    if arq.name == "lista.js":
        continue
    with open(arq, encoding="utf-8") as f:
        achado = re.search(r'"?nome"?:\s*("(?:[^"\\]|\\.)*")', f.read(2000))
    lista.append({"id": arq.stem, "nome": json.loads(achado.group(1)) if achado else arq.stem})
(pasta / "lista.js").write_text(f"window.LISTA={json.dumps(lista, ensure_ascii=False)};", encoding="utf-8")
print(f"{len(lista)} músicas na lista do app")