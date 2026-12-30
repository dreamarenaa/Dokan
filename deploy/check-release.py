from pathlib import Path
import re
import sys
patterns = {
    'Telegram bot credential': rb'\d{7,12}:[A-Za-z0-9_-]{25,}',
    'JWT credential': rb'eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}',
    'private key': rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',
    'Supabase secret': rb'sb_secret_[A-Za-z0-9_-]{15,}',
}
paths = [Path('server.ts'), *[p for d in ('server', 'src', 'public', 'dist') for p in Path(d).rglob('*') if p.is_file()]]
fail = []
for p in paths:
    data = p.read_bytes()
    for name, pattern in patterns.items():
        if re.search(pattern, data):
            fail.append(f'{p}: suspected {name}')
    if str(p).startswith('dist/client/') and (p.suffix in ('.map', '.cjs', '.pem', '.key', '.ts', '.sql') or p.name.startswith('.env')):
        fail.append(f'{p}: forbidden static file')
if not Path('dist/backend/server/stageEntry.cjs').is_file() or not Path('dist/client/index.html').is_file():
    fail.append('Required build output missing')
if fail:
    print('\n'.join(fail), file=sys.stderr)
    sys.exit(1)
print('Release file layout and known secret-pattern checks passed.')
