#!/usr/bin/env python3
"""Régénère src/catalogue.json (tous les endpoints de l'API SmartOF v2, avec leurs schémas)
à partir de la documentation Docusaurus (plugin openapi-docs).

Usage : python3 scripts/generer-catalogue.py [URL_DOC]   (défaut : https://docs-illith.web.app)
"""
import base64, json, re, sys, urllib.request, zlib
from concurrent.futures import ThreadPoolExecutor

BASE = (sys.argv[1] if len(sys.argv) > 1 else "https://docs-illith.web.app").rstrip("/")


def get(p):
    with urllib.request.urlopen(BASE + p, timeout=30) as r:
        return r.read().decode()


# 1. Fichiers JS du site (le runtime Docusaurus contient la table nom -> hash des morceaux).
page = get("/reference/api-smartof")
runtime = re.search(r'src="(/assets/js/runtime~main\.[0-9a-f]+\.js)"', page).group(1)
rt = get(runtime)
seg = rt[rt.find('assets/js/"+'):][:200000]
tables = re.findall(r"\{((?:\d+:\"[^\"]+\",?)+)\}", seg)
noms, hashes = (dict(re.findall(r'(\d+):"([^"]+)"', t)) for t in tables[:2])
fichiers = [f"/assets/js/{noms.get(k, k)}.{h}.js" for k, h in hashes.items()]


# 2. Chaque page d'endpoint embarque sa description OpenAPI (JSON compressé, base64).
def specs_de(f):
    try:
        s = get(f)
    except Exception:
        return []
    out = []
    for m in re.finditer(r'api:"(eJ[A-Za-z0-9+/=]+)"', s):
        try:
            out.append(json.loads(zlib.decompress(base64.b64decode(m.group(1)))))
        except Exception:
            pass
    return out


with ThreadPoolExecutor(16) as ex:
    specs = [d for lot in ex.map(specs_de, fichiers) for d in lot]


def nettoie(o):
    """Retire le bruit (exemples, clés internes du plugin) pour garder un schéma compact."""
    if isinstance(o, dict):
        return {k: nettoie(v) for k, v in o.items()
                if k not in ("example", "examples", "x-codeSamples", "jsonRequestBodyExample", "postman", "info")}
    if isinstance(o, list):
        return [nettoie(v) for v in o]
    return o


ordre = ["GET", "POST", "PATCH", "PUT", "DELETE"]
vus, eps = set(), []
for d in specs:
    methode, chemin = d.get("method", "").upper(), d.get("path", "")
    if not chemin.startswith("/v2/") or (methode, chemin) in vus:
        continue
    vus.add((methode, chemin))
    desc = d.get("description") or ""
    filtrables = re.search(r"Champs filtrables[^:]*:\s*([^\n]*)", desc)
    champs = [c.strip(" `*") for c in filtrables.group(1).split(",")] if filtrables else []
    corps = (d.get("requestBody") or {}).get("content", {}).get("application/json", {}).get("schema")
    eps.append({
        "methode": methode,
        "chemin": chemin.replace("{", ":").replace("}", ""),
        "resume": d.get("summary", ""),
        "description": desc,
        "parametres": nettoie([{k: p.get(k) for k in ("name", "in", "required", "description", "schema")}
                               for p in d.get("parameters") or []]),
        "corps": nettoie(corps),
        "champUid": next((c for c in champs if c.endswith("Uid") and "." not in c), None),
    })

eps.sort(key=lambda e: (e["chemin"], ordre.index(e["methode"]) if e["methode"] in ordre else 9))
with open("src/catalogue.json", "w") as f:
    json.dump({"source": BASE, "endpoints": eps}, f, ensure_ascii=False, indent=1)
print(f"{len(eps)} endpoints écrits dans src/catalogue.json")
