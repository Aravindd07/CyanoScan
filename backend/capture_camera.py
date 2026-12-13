"""Capture operator-triggered paired clips with an available webcam, independent of valve hardware."""
import argparse
import subprocess
import sys
import json
from datetime import datetime,timezone
from pathlib import Path
import optics


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--device',required=True,help='Windows DirectShow camera name or Linux /dev/videoN')
    p.add_argument('--out',type=Path,required=True,help='New recording session directory')
    p.add_argument('--metadata',type=Path,help='Optional JSON log exported by station sensors')
    a=p.parse_args()
    metadata=json.loads(a.metadata.read_text()) if a.metadata else {}
    a.out.mkdir(parents=True,exist_ok=False)
    if sys.platform=='win32': source=['-f','dshow','-i','video='+a.device]
    elif sys.platform.startswith('linux'): source=['-f','v4l2','-i',a.device]
    else: p.error('Use Windows DirectShow or Linux V4L2, or upload previously recorded clips.')
    log={'source':'camera','session_id':a.out.name,'sensor_log':metadata}
    for phase,seconds in [('before',5),('after',10)]:
        input('Press Enter when the camera is ready for the '+phase+' recording: ')
        log[phase+'_utc']=datetime.now(timezone.utc).isoformat()
        subprocess.run([optics.ffmpeg(),'-nostdin','-loglevel','error',*source,'-t',str(seconds),'-an','-c:v','mpeg4',
                        '-q:v','3',str(a.out/(phase+'.mp4'))],check=True,timeout=seconds+30)
    (a.out/'session.json').write_text(json.dumps(log,indent=2))
    print('Open /bench and choose before.mp4 and after.mp4. Session ID:',a.out.name)

if __name__=='__main__': main()
