#!/usr/bin/env python3
"""Baut index.html aus src/shell_head.html + src/page.html + src/shell_foot.html."""
from pathlib import Path
root = Path(__file__).parent
html = (root/'src/shell_head.html').read_text() + (root/'src/page.html').read_text() + (root/'src/shell_foot.html').read_text()
(root/'index.html').write_text(html)
print('index.html', len(html), 'Bytes')
