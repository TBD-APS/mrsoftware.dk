"""Temporary: finds requests to our public sites that wait without an answer. Usage: probe.py END_EPOCH MAX_SECONDS"""
import collections, concurrent.futures, json, os, subprocess, sys, time

HOSTS = {'shop': 'https://shop.mrsoftware.dk/health', 'site': 'https://mrsoftware.dk/health',
         'room': 'https://theroom.mrsoftware.dk/health', 'control': 'https://www.cloudflare.com/cdn-cgi/trace'}
KINDS = {'normal': ['--http2'], 'close': ['--http1.1', '-H', 'Connection: close']}
FORMAT = '%{http_code} %{time_namelookup} %{time_connect} %{time_appconnect} %{time_starttransfer} %{time_total} %{exitcode}'

def ask(job):
    host, kind = job
    out = subprocess.run(['curl', '-s', '-o', os.devnull, '-m', '15', '-w', FORMAT, *KINDS[kind], HOSTS[host]],
                         capture_output=True, text=True).stdout.split()
    return host, kind, out

end = min(float(sys.argv[1]), time.time() + float(sys.argv[2]))
jobs = [(h, k) for h in HOSTS for k in KINDS if (h, k) != ('control', 'close')]
times, bad = collections.defaultdict(list), []
with concurrent.futures.ThreadPoolExecutor(len(jobs)) as pool:
    while time.time() < end:
        began = time.time()
        for host, kind, r in pool.map(ask, jobs):
            total = float(r[5])
            times[host + ' ' + kind].append(total)
            if r[0] != '200' or total > 5:
                row = dict(at=time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(began)), host=host, kind=kind, status=r[0],
                           dns=r[1], connect=r[2], tls=r[3], first_byte=r[4], total=r[5], curl=r[6])
                bad.append(row)
                print('SLOW ' + json.dumps(row), flush=True)
        time.sleep(max(0, min(30 - (time.time() - began), end - time.time())))
lines = ['| Target | Requests | Median s | Slowest s | Hung or failed |', '|---|---|---|---|---|']
for name, t in times.items():
    t.sort()
    lines.append(f"| {name} | {len(t)} | {t[len(t) // 2]:.2f} | {t[-1]:.2f} | {sum(name == b['host'] + ' ' + b['kind'] for b in bad)} |")
print('\n'.join(lines))
if os.environ.get('GITHUB_STEP_SUMMARY'):
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as f:
        f.write('\n'.join(lines) + '\n')
