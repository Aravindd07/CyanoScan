"""Queue finished cycles locally and replay to the authenticated ingest endpoint."""
import argparse
import hashlib
import json
import os
import sqlite3
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request,urlopen
import store

def enqueue(c,data):
    body=json.dumps(data,sort_keys=True).encode()
    key=hashlib.sha256(body).hexdigest()
    c.execute("INSERT OR IGNORE INTO outbox VALUES (?,?,'pending','')",(key,body))
    c.commit()

def flush(c,url,key):
    for rid,body in c.execute("SELECT id,body FROM outbox WHERE state='pending' ORDER BY rowid").fetchall():
        req=Request(url.rstrip('/')+'/api/v1/ingest/cycle',data=body,headers={'Content-Type':'application/json','X-API-Key':key})
        try:
            with urlopen(req,timeout=8) as response: response.read()
        except HTTPError as exc:
            if exc.code in (400,409,413,422):
                c.execute("UPDATE outbox SET state='rejected',detail=? WHERE id=?",(str(exc),rid));c.commit()
                print('Rejected cycle. Inspect the outbox:',rid,exc.code);continue
            print('Pending for retry:',exc.code);break
        except (URLError,TimeoutError):
            print('Connection unavailable. Cycle remains queued.');break
        c.execute('DELETE FROM outbox WHERE id=?',(rid,));c.commit()
        print('Delivered',json.loads(body)['id'],flush=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--url',default='http://127.0.0.1:8000')
    parser.add_argument('--demo',action='store_true',help='Generate a new simulated cycle every 10 seconds')
    parser.add_argument('--file',type=Path,help='Queue a finished cycle JSON')
    parser.add_argument('--once',action='store_true')
    parser.add_argument('--queue',default='edge-outbox.sqlite')
    a=parser.parse_args()
    key=os.environ.get('CYANO_EDGE_KEY')
    if not key: parser.error('Set CYANO_EDGE_KEY on the edge and server before starting both.')
    c=sqlite3.connect(a.queue)
    c.execute("CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY,body BLOB,state TEXT,detail TEXT)")
    if a.file: enqueue(c,json.loads(a.file.read_text(encoding='utf-8')))
    while True:
        if a.demo: enqueue(c,store.mock('st-alpha'))
        flush(c,a.url,key)
        if a.once:break
        time.sleep(10)

if __name__=='__main__':main()
