#!/usr/bin/env python3
import json
import subprocess
import sys

JSON_PATH = 'firestore.indexes.json'
PROJECT = 'tldl-brain'

with open(JSON_PATH) as f:
    data = json.load(f)

cmds = []
for idx in data.get('indexes', []):
    parts = [
        'gcloud', 'firestore', 'indexes', 'composite', 'create',
        f'--project={PROJECT}',
        f"--collection-group={idx['collectionGroup']}",
        f"--query-scope={idx.get('queryScope', 'COLLECTION')}",
    ]
    for field in idx['fields']:
        fp = field['fieldPath']
        if 'order' in field:
            parts.append(f"--field-config=field-path={fp},order={field['order'].lower()}")
        elif 'arrayConfig' in field:
            parts.append(f"--field-config=field-path={fp},array-config={field['arrayConfig'].lower()}")
    cmds.append(parts)

if '--dry-run' in sys.argv:
    for i, parts in enumerate(cmds, 1):
        print(f'# --- Index {i} ---')
        print(' \\\n  '.join(parts))
        print()
    print(f'Total: {len(cmds)} indexes')
else:
    print(f'Deploying {len(cmds)} composite indexes to project {PROJECT}...')
    for i, parts in enumerate(cmds, 1):
        print(f'\n[{i}/{len(cmds)}] Creating index for {parts[4]}...')
        subprocess.run(parts, check=False)
    print('\nDone!')
