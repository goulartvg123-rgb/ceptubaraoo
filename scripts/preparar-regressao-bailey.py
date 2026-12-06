"""Extrai um caso salvo da planilha privada. Grave a saída fora do Git."""
import json
import sys
from xml.etree import ElementTree as ET
from zipfile import ZipFile

NS = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
RID = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'


def abas(path):
    with ZipFile(path) as xlsx:
        sheets = ET.fromstring(xlsx.read('xl/workbook.xml')).findall('.//s:sheet', NS)
        ids = {r.attrib['Id']: r.attrib['Target'] for r in ET.fromstring(xlsx.read('xl/_rels/workbook.xml.rels'))}
        strings = []
        if 'xl/sharedStrings.xml' in xlsx.namelist():
            strings = [
                ''.join(t.text or '' for t in item.findall('.//s:t', NS))
                for item in ET.fromstring(xlsx.read('xl/sharedStrings.xml'))
            ]
        for sheet in sheets:
            if sheet.attrib['name'] not in {'Motor_Viabilidade', 'Carga_NOV26'}:
                continue
            ref = ids[sheet.attrib[RID]]
            source = ET.fromstring(xlsx.read(ref[1:] if ref.startswith('/') else 'xl/' + ref))
            valores = {}
            for c in source.findall('.//s:c', NS):
                v = c.findtext('s:v', namespaces=NS)
                tipo = c.attrib.get('t', 'n')
                if v is None:
                    if tipo == 'inlineStr':
                        valores[c.attrib['r']] = ''.join(t.text or '' for t in c.findall('.//s:t', NS))
                    continue
                if tipo == 's':
                    v = strings[int(v)]
                elif tipo == 'n':
                    v = float(v)
                valores[c.attrib['r']] = v
            yield sheet.attrib['name'], valores


def caso(path):
    mapa = dict(abas(path))
    motor, carga = mapa['Motor_Viabilidade'], mapa['Carga_NOV26']
    campos = ['config', 'span', 'vehicle', 'floor', 'model', 'condition', 'desired']
    cenario = {nome: motor.get(f'B{i}', '' if nome == 'desired' else None) for i, nome in enumerate(campos, 3)}
    grupos = {}
    for linha in range(7, 66):
        for modelo, coluna in [('M1', 'S'), ('M2', 'T')]:
            qtd = carga.get(f'{coluna}{linha}')
            origem = carga.get(f'A{linha}')
            if isinstance(origem, float) and isinstance(qtd, float) and qtd >= 0:
                grupos[f'bailey-{int(origem)}|{modelo}'] = {'confirmed': True, 'pool': {'available': qtd}}
    resultados = {k: motor[k] for k in ('E3', 'E9', 'E10', 'H21', 'H24') if k in motor}
    if any(v is None for v in cenario.values()) or len(resultados) != 5:
        raise ValueError('Planilha sem cenário salvo ou com resultados sem cache')
    return {'cenario': cenario, 'saldos': {'groups': grupos, 'pieces': {}}, 'esperados': resultados}


if __name__ == '__main__':
    print(json.dumps(caso(sys.argv[1]), ensure_ascii=False))
