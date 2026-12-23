#!/usr/bin/env python3
"""Validate SkillPath static HTML structure, internal links and required pages."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote
import sys

ROOT = Path(".").resolve()
REQUIRED = [
    "index.html", "learn.html", "dashboard.html", "plans.html",
    "robotics-project-library.html", "privacy-policy.html",
    "terms.html", "return-policy.html",
]

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.links = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids.add(attrs["id"])
        if tag == "a" and attrs.get("name"):
            self.ids.add(attrs["name"])
        for key in ("href", "src"):
            value = attrs.get(key)
            if value:
                self.links.append((tag, key, value))

errors = []
pages = sorted(ROOT.glob("*.html"))
for name in REQUIRED:
    if not (ROOT / name).is_file():
        errors.append(f"Missing required page: {name}")

parsed = {}
for page in pages:
    source = page.read_text(encoding="utf-8")
    low = source.lower()
    if "<html" not in low or "</html>" not in low:
        errors.append(f"{page.name}: missing HTML document shell")
    if "adult" in low:
        errors.append(f"{page.name}: contains the disallowed site-copy term 'adult'")
    parser = PageParser()
    parser.feed(source)
    parser.close()
    parsed[page.resolve()] = parser

for page, parser in parsed.items():
    for tag, attr, raw in parser.links:
        url = urlsplit(raw)
        if url.scheme or url.netloc or raw.startswith("//") or not url.path:
            continue
        target_path = unquote(url.path)
        if target_path.startswith("/"):
            target = (ROOT / target_path.lstrip("/")).resolve()
        else:
            target = (page.parent / target_path).resolve()
        if not target.exists():
            errors.append(f"{page.name}: broken local {attr} '{raw}'")
            continue
        if url.fragment and target.suffix.lower() == ".html" and target.resolve() in parsed:
            fragment = unquote(url.fragment)
            if fragment not in parsed[target.resolve()].ids:
                errors.append(f"{page.name}: missing fragment '{fragment}' in {target.name}")

if errors:
    print("\n".join("ERROR: " + item for item in errors))
    sys.exit(1)
print(f"Validated {len(pages)} HTML pages, required pages, local links and fragments.")
