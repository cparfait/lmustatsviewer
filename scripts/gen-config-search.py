"""Génère src/lib/configSearchIndex.ts : la liste des réglages de la Config pour la
recherche (titre, explication au survol, menu, réglage fin ou non).

À relancer après un ajout de réglage :  python scripts/gen-config-search.py
"""
import io
import re

OUT = 'src/lib/configSearchIndex.ts'

# Fichiers composants → menu (tout ce qu'ils affichent vit dans ce menu).
COMPONENTS = {
    'src/components/config/RadioExtrasSettings.tsx': 'radio',
    'src/components/config/VoiceSetupRows.tsx': 'radio',
    'src/components/CloudVoiceSettings.tsx': 'radio',
    'src/components/CloudVoicePrepare.tsx': 'radio',
    'src/components/PiperPrepare.tsx': 'radio',
    'src/components/VoicePackRow.tsx': 'radio',
    'src/components/VoiceDownloads.tsx': 'radio',
    'src/components/AiProvidersPanel.tsx': 'coach',
    'src/components/VoiceCoachConfig.tsx': 'coach',
    'src/components/LabSettings.tsx': 'setups',
    'src/components/AnalysisExtrasSettings.tsx': 'display',
    'src/components/CommunitySettings.tsx': 'share',
    'src/components/RegieSettings.tsx': 'regie',
    'src/components/ToolsSettings.tsx': 'advanced',
}
# Réglages de composants rangés ailleurs que le reste du fichier.
OVERRIDES = {
    'news.goalsTitle': 'me', 'lab.settings.achTitle': 'me',
    # ToolsSettings.tsx : lanceur dans Le jeu et moi, diagnostic PC dans Maintenance.
    'tools.title': 'me', 'tools.diagTitle': 'advanced',
    # Lignes de LabSettings.tsx affichées dans Affichage (pas dans Setups).
    'lab.settings.aidsTitle': 'display', 'lab.settings.platformTitle': 'display',
    'lab.settings.radioSplitTitle': 'display', 'lab.settings.streamTitle': 'display',
}
LABEL = re.compile(r'(?:label|title)=\{t\("([\w.]+)"')
HELP = re.compile(r'<HelpTip content=\{t\("([\w.]+)"\)\}>\{t\("([\w.]+)"\)\}')
SEC = re.compile(r'(?:CollapsibleSection|PageSection)[^>]*?title=\{t\("([\w.]+)"\)')
# En-têtes d'étape d'Ingénieur radio : stepHead("voice", t("…titre"), …).
STEP = re.compile(r'stepHead\("\w+", t\("([\w.]+)"\)')
TIP = re.compile(r'tip=\{t\("([\w.]+)"\)\}')
SKIP = re.compile(r'(Desc|Hint|Placeholder|Aria|aria|Note|Subtitle|Title_)$')
MORE: set = set()  # plus de « Plus de réglages » (2026-12-03)


def tag_at(lines, i):
    """Texte de la balise ouvrante qui contient la ligne i (quelques lignes)."""
    j = i
    while j > 0 and '<' not in lines[j] and i - j < 6:
        j -= 1
    return '\n'.join(lines[j:i + 6])


def scan(path, default_cat, out):
    lines = io.open(path, encoding='utf-8').read().split('\n')
    cat = default_cat
    depth = 0
    for i, L in enumerate(lines):
        if path.endswith('ConfigV2.tsx'):
            m = re.search(r'\{\(?cat === "(\w+)"', L)
            if m:
                cat = m.group(1)
            if '<ConfigHome' in L:
                continue
        depth += L.count('<ExpertOnly>') - L.count('</ExpertOnly>')
        expert = depth > 0 or '!simple' in L
        if cat is None:
            continue
        found = []
        for m in HELP.finditer(L):
            found.append((m.group(2), m.group(1)))
        lm = re.match(r'\s*\{t\("([\w.]+)"\)\}\s*$', L)
        if lm and i > 0 and '<label' in lines[i - 1]:
            found.append((lm.group(1), None))
        if not found:
            for rx in (SEC, STEP, LABEL):
                for m in rx.finditer(L):
                    k = m.group(1)
                    tm = TIP.search(tag_at(lines, i))
                    found.append((k, tm.group(1) if tm else None))
        for k, tip in found:
            if SKIP.search(k):
                continue
            c = OVERRIDES.get(k, cat)
            out.append((k, tip, c, bool(expert) or (path not in ('src/routes/ConfigV2.tsx',) and c in MORE)))


rows = []
scan('src/routes/ConfigV2.tsx', None, rows)
for f, c in COMPONENTS.items():
    scan(f, c, rows)

# Réglages que le balayage ne voit pas (aide construite) ou à ne pas proposer (dev seulement, bouton).
rows.append(('tools.title', 'tools.desc', 'me', False))
DROP = {'config.devTools', 'tools.remove'}
rows = [r for r in rows if r[0] not in DROP]

seen = set()
uniq = []
for k, tip, c, e in rows:
    if c not in ('me', 'radio', 'coach', 'display', 'setups', 'share', 'regie', 'advanced', 'credits'):
        continue
    key = (k, c)
    if key in seen:
        continue
    seen.add(key)
    uniq.append((k, tip, c, e))

body = '\n'.join(
    '  { k: "%s",%s cat: "%s"%s },' % (k, ' tip: "%s",' % tip if tip else '', c, ', expert: true' if e else '')
    for k, tip, c, e in uniq
)
io.open(OUT, 'w', encoding='utf-8', newline='\n').write(
    '/* Généré par scripts/gen-config-search.py — ne pas modifier à la main. */\n'
    'import type { CatId } from "@/lib/configNav";\n\n'
    'export interface ConfigSearchEntry {\n'
    '  /** Clé i18n du titre du réglage. */\n  k: string;\n'
    '  /** Clé i18n de l\'explication au survol, si elle existe. */\n  tip?: string;\n'
    '  cat: Exclude<CatId, "home">;\n'
    '  /** Réglage fin : visible avec « Plus de réglages ». */\n  expert?: boolean;\n}\n\n'
    'export const CONFIG_SEARCH: ConfigSearchEntry[] = [\n' + body + '\n];\n')
print(len(uniq), 'réglages indexés')
