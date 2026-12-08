"""Gera planilhas privadas a partir da prévia preservada da Missão 04."""
import argparse
import csv
import json
import os
from collections import Counter
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

ESTADOS = ['Aprovado', 'Corrigir', 'Excluir do lote', 'Transferir para outra equipagem', 'Aguardando conferência']


def tabela(wb, nome, colunas, linhas, situacao=None):
    ws = wb.create_sheet(nome)
    ws.append(colunas)
    for registro in linhas:
        ws.append(registro)
        for c in ws[ws.max_row]:
            if isinstance(c.value, str):
                c.data_type = 's'
    ws.freeze_panes = 'C2'
    ws.auto_filter.ref = ws.dimensions
    for i, titulo in enumerate(colunas, 1):
        c = ws.cell(1, i)
        c.fill = PatternFill('solid', fgColor='234B3B')
        c.font = Font(color='FFFFFF', bold=True)
        ws.column_dimensions[get_column_letter(i)].width = min(48, max(18, len(titulo) + 2))
    if situacao:
        letra = get_column_letter(situacao)
        opts = DataValidation(type='list', formula1='"' + ','.join(ESTADOS) + '"', allow_blank=False)
        opts.showErrorMessage = True
        opts.errorTitle = 'Classificação inválida'
        opts.error = 'Escolha uma classificação da lista.'
        ws.add_data_validation(opts)
        opts.add(f'{letra}2:{letra}{ws.max_row}')
    return ws


def quantidade(texto):
    if not texto:
        return None
    try:
        valor = float(texto)
        return int(valor) if valor.is_integer() else valor
    except ValueError:
        return texto


def gerar(principal, pasta):
    with principal.open(encoding='utf-8-sig', newline='') as f:
        leitor = csv.DictReader(f, delimiter=';')
        colunas = leitor.fieldnames
        linhas = list(leitor)
    if not linhas or colunas is None:
        raise ValueError('Prévia privada vazia.')
    resumo = json.loads(principal.with_name('resumo.json').read_text())
    if resumo['linhas'] != len(linhas):
        raise ValueError('A quantidade de linhas não coincide com o resumo de origem.')
    fonte = ' / '.join((linhas[0]['arquivo'], linhas[0]['aba'], linhas[0]['revisao_indicada']))
    pares = [p.strip() for l in linhas for p in l['vinculo_candidato_motor'].split(';') if p.strip()]
    contagem = Counter(pares)
    quantidade_modelos = sum(contagem.values())

    for nome in ['conferencia', 'mapa']:
        wb = Workbook()
        nota = wb.active
        nota.title = 'Instruções'
        nota.append(['Uso restrito. A prévia não autoriza importação.'])
        nota.append(['Fonte', fonte])
        nota.append(['SHA-256 da origem informado na prévia', resumo['fonte_sha256']])
        nota.append(['Validação', 'Mantenha campos oficiais vazios até confirmação documental.'])
        nota.append(['Linhas na fonte', len(linhas)])
        nota.column_dimensions['A'].width = 52
        nota.column_dimensions['B'].width = 100
        tabela(wb, 'Prévia original', colunas, [[l[c] for c in colunas] for l in linhas])
        if nome == 'conferencia':
            tabela(wb, 'Conferência', [
                'Linha original ODS', 'Linha na aba', 'Nomenclatura original', 'Nomenclatura padronizada proposta',
                'Código existente ou proposto', 'Modelo M1 ou M2 validado', 'Modelos explícitos na fonte',
                'Quantidade documental original', 'Quantidade física conferida', 'Local de armazenamento',
                'Equipagem indicada', 'Equipagem validada', 'Correspondência candidata no motor',
                'Divergência identificada', 'Decisão do responsável', 'Observações', 'Situação da validação',
            ], [[quantidade(l['linha_documental']), quantidade(l['linha_xlsx']), l['nomenclatura'], None,
                 None, None, l['modelos_explicitos'] or None, quantidade(l['qtd_documental']), None, None,
                 l['equipagem_indicada'], None, l['vinculo_candidato_motor'] or None, l['inconsistencias'],
                 None, None, ESTADOS[-1]] for l in linhas], situacao=17)
        else:
            mapa = []
            for l in linhas:
                vinculos = [x.strip() for x in l['vinculo_candidato_motor'].split(';') if x.strip()] or [None]
                for vinculo in vinculos:
                    modelo = vinculo.split('|')[-1] if vinculo else None
                    inconsistencias = l['inconsistencias']
                    if not vinculo:
                        inconsistencias += '; Sem correspondência candidata'
                    elif contagem[vinculo] > 1:
                        inconsistencias += '; Correspondência candidata duplicada'
                    q = l['qtd_' + modelo.lower()] if modelo in ('M1', 'M2') else l['qtd_documental']
                    mapa.append([quantidade(l['linha_documental']), l['nomenclatura'], quantidade(q), None,
                                 vinculo, modelo, fonte, inconsistencias, None, None, ESTADOS[-1]])
            tabela(wb, 'Mapa de validação', ['Linha original ODS', 'Material documental', 'Quantidade na fonte',
                   'Código no sistema', 'Componente candidato do motor', 'Modelo explícito', 'Origem documental',
                   'Inconsistência', 'Componente oficial validado', 'Observações', 'Situação da validação'],
                   mapa, situacao=11)
        wb.save(pasta / f'bailey-{nome}-privado.xlsx')
    return len(linhas), quantidade_modelos


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('previa_csv', type=Path)
    parser.add_argument('diretorio_privado', type=Path)
    args = parser.parse_args()
    pasta = args.diretorio_privado.resolve()
    if pasta.is_relative_to(Path(__file__).resolve().parents[1]):
        parser.error('A saída deve ficar fora do repositório.')
    os.umask(0o077)
    pasta.mkdir(mode=0o700, parents=True, exist_ok=True)
    linhas, pares = gerar(args.previa_csv, pasta)
    print(f'{linhas} linhas de conferência e {pares} vínculos candidatos. Nenhum código ou saldo oficial gerado.')
