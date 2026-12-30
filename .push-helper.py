#!/usr/bin/env python3
import json, sys
content = open('/tmp/push-content.json').read()
print(json.dumps({'files': [{'path': 'index.html', 'content': content}]}))
