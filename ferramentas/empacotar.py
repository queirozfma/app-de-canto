"""Junta instrumental, voz guia e notas num arquivo que o app abre, e refaz a lista de músicas.

Uso: python empacotar.py pasta_musicas id "Nome" instrumental.mp3 guia.mp3 notas.txt
     python empacotar.py pasta_musicas        (só refaz a lista)
Ponha - no lugar de guia.mp3 ou notas.txt quando a música não tiver.
"""
import base64
import json
import os
import pathlib
import re
import sys

pasta = pathlib.Path(sys.argv[1])


def gravar(arquivo, texto):
    """Grava com outro nome e troca no fim: o app nunca lê um arquivo pela metade."""
    novo = arquivo.with_name(arquivo.name + ".novo")
    novo.write_text(texto, encoding="utf-8")
    os.replace(novo, arquivo)


def anotar_batalha(pasta: pathlib.Path, id_: str, notas: str) -> None:
    """Guarda em batalha.js quantas notas a música tem, para a Batalha mostrar primeiro as que dão para pontuar."""
    arquivo = pasta / "batalha.js"
    try:
        contas = json.loads(arquivo.read_text(encoding="utf-8").partition("=")[2].rstrip().rstrip(";"))
    except (OSError, ValueError):
        contas = {}
    contas[id_] = len(re.findall(r"^[:*R] ", notas, re.M))
    gravar(arquivo, f"window.BATALHA={json.dumps(contas)};")


if len(sys.argv) > 2:
    id_, nome, som, voz, notas = sys.argv[2:7]
    b64 = lambda p: base64.b64encode(pathlib.Path(p).read_bytes()).decode()
    dados = {"nome": nome, "som": b64(som)}
    if notas != "-":
        dados["notas"] = pathlib.Path(notas).read_text(encoding="utf-8")
    if voz != "-":
        dados["voz"] = b64(voz)
    gravar(pasta / f"{id_}.js",
           f"(window.MUSICAS=window.MUSICAS||{{}})[{json.dumps(id_)}]={json.dumps(dados, ensure_ascii=False)};")

    anotar_batalha(pasta, id_, dados.get("notas", ""))

lista = []
for arq in sorted(pasta.glob("*.js")):
    if arq.name in ("lista.js", "batalha.js"):
        continue
    with open(arq, encoding="utf-8") as f:
        achado = re.search(r'"?nome"?:\s*("(?:[^"\\]|\\.)*")', f.read(2000))
    lista.append({"id": arq.stem, "nome": json.loads(achado.group(1)) if achado else arq.stem})
gravar(pasta / "lista.js", f"window.LISTA={json.dumps(lista, ensure_ascii=False)};")
print(f"{len(lista)} músicas na lista do app")