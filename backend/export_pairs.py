"""Export measured crop pairs and signatures for later human annotation, grouped by acquisition session."""
import argparse
import csv
import json
import shutil
from pathlib import Path
import store as st


def export(dest,include_fixture=False):
    with st.db() as c:
        raws=[json.loads(r[0]) for r in c.execute("SELECT raw FROM cycles WHERE station='chamber' ORDER BY ts")]
    fields=['session_id','cycle_id','particle_id','source','before','after','match_quality','reason',
            'brightness_delta','contrast_delta','texture_delta','area_px','area_change_px','circularity',
            'aspect_ratio','before_speed_px_s','after_speed_px_s','sink_velocity_delta_px_s','label']
    dest.mkdir(parents=True,exist_ok=False)
    n=0
    with (dest/'pairs.csv').open('w',encoding='utf-8',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=fields);writer.writeheader()
        for raw in raws:
            if raw['source']!='recorded' and not include_fixture:continue
            for p in raw['particles']:
                if not p.get('before_url') or not p.get('after_url'):continue
                out=dest/'crops'/raw['id'];out.mkdir(parents=True,exist_ok=True)
                row={k:p.get(k) for k in fields}
                for key in ('before','after'):
                    name=Path(p[key+'_url']).name
                    shutil.copyfile(st.DATA/'media'/raw['id']/name,out/name)
                    row[key]=(out/name).relative_to(dest).as_posix()
                row.update(session_id=raw['session_id'],cycle_id=raw['id'],particle_id=p['id'],source=raw['source'],label='')
                writer.writerow(row);n+=1
    return n

if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('output',type=Path,help='New dataset folder')
    a.add_argument('--include-fixture',action='store_true',help='Also export labelled-source digital reference crops')
    args=a.parse_args();print('Exported pairs:',export(args.output,args.include_fixture))
