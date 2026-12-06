"""Gera um relatório privado da Carga_NOV26. Não produz lançamentos."""
import argparse
import csv
import hashlib
import json
import os
import re
import runpy
from collections import Counter
from pathlib import Path

BAILEY = re.compile(r'\bbailey\b', re.IGNORECASE)
OUTRA = re.compile(r'passadeira|portada|bote|\bcordas\b', re.IGNORECASE)


def inteiro(valor):
    return isinstance(valor, (int, float)) and valor >= 0 and int(valor) == valor


def previa(arquivo):
    extrator = runpy.run_path(str(Path(__file__).with_name('preparar-regressao-bailey.py')))
    aba = dict(extrator['abas'](arquivo))['Carga_NOV26']
    identificadores = Counter(aba.get(f'A{i}') for i in range(7, 66))
    linhas = []
    for i in range(7, 66):
        linha, nome, m1, m2, qtd = [aba.get(f'{c}{i}') for c in 'ABCDE']
        if nome is None and linha is None:
            continue
        quantidades = {'M1': m1, 'M2': m2}
        modelos = {modelo: valor for modelo, valor in quantidades.items() if inteiro(valor)}
        erros = ['Local não identificado na aba']
        if not inteiro(linha) or identificadores[linha] > 1:
            erros.append('Linha de origem ausente, inválida ou duplicada')
        if not nome:
            erros.append('Nomenclatura ausente')
        destino = 'Bailey' if nome and BAILEY.search(nome) else 'A confirmar'
        if destino == 'A confirmar' and nome and OUTRA.search(nome):
            destino = 'Outra equipagem'
        if not modelos:
            erros.append('Sem separação M1/M2')
        if qtd is None:
            erros.append('Qtd documental ausente')
        elif not inteiro(qtd):
            erros.append('Qtd documental inválida')
        elif modelos and sum(modelos.values()) != qtd:
            erros.append('Qtd documental diverge da soma M1/M2')
        if any(v is not None and not inteiro(v) for v in quantidades.values()):
            erros.append('Quantidade de modelo inválida')
        if destino == 'Bailey' and len(erros) == 1:
            classe = 'Candidato após confirmação do local'
        elif destino == 'Bailey':
            classe = 'Bailey com inconsistência'
        else:
            classe = destino
        linhas.append({
            'arquivo': arquivo.name, 'revisao_indicada': 'Novembro de 2026', 'aba': 'Carga_NOV26',
            'linha_xlsx': i, 'linha_documental': int(linha) if inteiro(linha) else linha,
            'equipagem_indicada': destino, 'local': '',
            'codigo_oficial_supabase': '', 'nomenclatura': nome,
            'modelos_explicitos': '/'.join(modelos), 'qtd_documental': qtd,
            'qtd_m1': m1, 'qtd_m2': m2, 'vinculo_candidato_motor': '; '.join(
                f'bailey-{int(linha)}|{modelo}' for modelo in modelos
            ) if destino == 'Bailey' and inteiro(linha) else '',
            'classificacao': classe, 'inconsistencias': '; '.join(erros)
        })
    if not linhas:
        raise ValueError('Não há linhas documentais na aba.')
    return linhas


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('origem', type=Path)
    parser.add_argument('diretorio_privado', type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    pasta = args.diretorio_privado.resolve()
    repo = Path(__file__).resolve().parents[1]
    if pasta.is_relative_to(repo):
        parser.error('A prévia deve ser gravada fora do repositório.')
    linhas = previa(args.origem)
    pasta.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (pasta / 'previa-bailey.csv').open('w', encoding='utf-8-sig', newline='') as csvfile:
        tabela = csv.DictWriter(csvfile, fieldnames=list(linhas[0]), delimiter=';')
        tabela.writeheader()
        for linha in linhas:
            # Evita interpretar texto da fonte como fórmula ao abrir a prévia.
            tabela.writerow({k: "'" + v if isinstance(v, str) and v.startswith(('=', '+', '-', '@')) else v
                             for k, v in linha.items()})
    resumo = {
        'fonte_sha256': hashlib.file_digest(args.origem.open('rb'), 'sha256').hexdigest(),
        'linhas': len(linhas), 'classificacoes': dict(Counter(x['classificacao'] for x in linhas)),
        'local_confirmado': 0, 'lancamentos': 0
    }
    (pasta / 'resumo.json').write_text(json.dumps(resumo, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(resumo, ensure_ascii=False))
