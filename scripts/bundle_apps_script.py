"""Build one private, self-contained Code.gs for pasting into school Apps Script.
Production mode fails closed if private secrets/config are missing.
Use --fixture to build a self-contained synthetic test bundle independent of private files.
"""
from pathlib import Path
import argparse
import hashlib
import json
import re
from build import ROOT, build

BACKEND_MODULES = ['V2Storage.gs', 'V2Physics.gs', 'V2Classroom.gs', 'Code.gs']

SYNTHETIC_LEGACY_CONTENT = '''var MC_CONTENT = {
  version: 'SYNTHETIC-FIXTURE-LEGACY-01',
  questions: [
    { question_id: 'Q0-01', stem: 'Synthetic Q1', choices: [{ choice_id: 'A', text: '1' }, { choice_id: 'B', text: '2' }, { choice_id: 'C', text: '3' }, { choice_id: 'D', text: '4' }], correct_choice_id: 'A', explanation: 'Synthetic' },
    { question_id: 'Q0-02', stem: 'Synthetic Q2', choices: [{ choice_id: 'A', text: '1' }, { choice_id: 'B', text: '2' }, { choice_id: 'C', text: '3' }, { choice_id: 'D', text: '4' }], correct_choice_id: 'B', explanation: 'Synthetic' },
    { question_id: 'Q0-03', stem: 'Synthetic Q3', choices: [{ choice_id: 'A', text: '1' }, { choice_id: 'B', text: '2' }, { choice_id: 'C', text: '3' }, { choice_id: 'D', text: '4' }], correct_choice_id: 'C', explanation: 'Synthetic' }
  ]
};
'''

def js_string(value):
    return json.dumps(value, ensure_ascii=False).replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')

def load_private_storage_config():
    cfg_path = ROOT / '.private/v2-config.json'
    if cfg_path.exists():
        return json.loads(cfg_path.read_text(encoding='utf-8'))
    acct_path = ROOT / 'deployment-account.json'
    if acct_path.exists():
        d = json.loads(acct_path.read_text(encoding='utf-8'))
        if d.get('spreadsheetId') and d.get('driveFolderId'):
            return {
                'spreadsheetId': d['spreadsheetId'],
                'driveFolderId': d['driveFolderId'],
                'maxSessions': 10,
                'pinRequired': False
            }
    return None

def bundle(fixture=False, output_path=None):
    html = build(preview=False)
    # Embedded GAS HTML never redirects back to an external launcher URL.
    html = re.sub(r'const DEPLOYED_URL = [^;]+;', "const DEPLOYED_URL = '';", html, count=1)

    backend_parts = []
    for mod in BACKEND_MODULES:
        src = (ROOT / 'apps-script' / mod).read_text(encoding='utf-8')
        if mod == 'Code.gs':
            old = "HtmlService.createHtmlOutputFromFile('Index')"
            if src.count(old) != 1:
                raise SystemExit('Expected exactly one HTML entry point in Code.gs; bundle aborted.')
            src = src.replace(old, 'HtmlService.createHtmlOutput(momentLabHtml_())')
        backend_parts.append('// --- ' + mod + ' ---\n' + src)
    backend = '\n\n'.join(backend_parts)

    if fixture:
        secret = 'SYNTHETIC-FIXTURE-TEACHER-2026'
        salt = 'SYNTHETIC-SALT-'
        content = SYNTHETIC_LEGACY_CONTENT
        priv_cfg = {
            'spreadsheetId': 'SYNTHETIC-SHEET-01',
            'driveFolderId': 'SYNTHETIC-DRIVE-01',
            'maxSessions': 10,
            'pinRequired': False
        }
        target = Path(output_path) if output_path else (ROOT / '.private/render-review/Code.fixture.gs')
    else:
        # Fail closed if any required private production file is missing
        content_path = ROOT / 'apps-script/Content.gs'
        secrets_path = ROOT / 'apps-script/Secrets.gs'
        access_path = ROOT / '.private/teacher-access.txt'
        missing = [str(p.relative_to(ROOT)) for p in (content_path, secrets_path, access_path) if not p.exists()]
        if missing:
            raise SystemExit('PRODUCTION BUNDLE BLOCKED — missing required private file(s): ' + ', '.join(missing))
        verifier = secrets_path.read_text(encoding='utf-8')
        salt_match = re.search(r"var MC_SECRET_SALT\s*=\s*(['\"])(.*?)\1\s*;", verifier)
        if not salt_match:
            raise SystemExit('PRODUCTION BUNDLE BLOCKED — MC_SECRET_SALT missing in apps-script/Secrets.gs.')
        salt = salt_match.group(2)
        secret_lines = [ln.strip() for ln in access_path.read_text(encoding='utf-8').splitlines() if ln.strip()]
        if not secret_lines:
            raise SystemExit('PRODUCTION BUNDLE BLOCKED — empty .private/teacher-access.txt.')
        secret = secret_lines[0]
        content = content_path.read_text(encoding='utf-8')
        priv_cfg = load_private_storage_config()
        if not priv_cfg or not priv_cfg.get('spreadsheetId') or not priv_cfg.get('driveFolderId'):
            raise SystemExit('PRODUCTION BUNDLE BLOCKED — missing spreadsheetId/driveFolderId in .private/v2-config.json or deployment-account.json.')
        target = Path(output_path) if output_path else (ROOT / 'Code.gs')

    header = '''/**
 * Moment Lab Classroom V2.0 — self-contained single-file Apps Script bundle.
 * Paste this ENTIRE file into the authorized Apps Script project.
 * Contains private teacher verifier, legacy content and server-only V2 physics engine.
 * Preferred config: set ML_SPREADSHEET_ID & ML_DRIVE_FOLDER_ID in Script Properties
 * (Script Properties always take precedence over ML_PRIVATE_CONFIG).
 * Deploy a NEW VERSION after updating project code.
 */
'''
    # Ship the same verifier as the multi-file server, without the login password.
    digest = hashlib.sha256((salt + secret).encode('utf-8')).hexdigest()
    if not fixture:
        saved = re.search(r"""var MC_SECRET_HASH\s*=\s*(['"])([a-f0-9]{64})\1\s*;""", verifier)
        if not saved or saved.group(2) != digest:
            raise SystemExit('Teacher verifier mismatch. Check apps-script/Secrets.gs and .private/teacher-access.txt.')
    settings = 'var MC_SECRET_SALT = ' + js_string(salt) + ';\n'
    settings += 'var MC_SECRET_HASH = ' + js_string(digest) + ';\n'
    settings += 'var ML_PRIVATE_CONFIG = ' + json.dumps(priv_cfg, ensure_ascii=False) + ';\n\n'

    embedded = '\n/** Private HTML renderer: emits ONLY public frontend code, never server keys/content. */\n'
    embedded += 'function momentLabHtml_() {\n  return [\n'
    embedded += ',\n'.join('    ' + js_string(line) for line in html.splitlines())
    embedded += '\n  ].join(' + js_string('\n') + ');\n}\n'

    result = header + settings + content + '\n\n' + backend + embedded
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(result, encoding='utf-8')
    print(f'Created {target.relative_to(ROOT)} (fixture={fixture}).')
    return target

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--fixture', action='store_true', help='Build synthetic fixture bundle without private files')
    parser.add_argument('--output', default='', help='Optional output file path')
    args = parser.parse_args()
    bundle(fixture=args.fixture, output_path=args.output or None)
