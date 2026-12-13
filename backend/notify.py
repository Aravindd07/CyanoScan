"""Opt-in delivery. Demo alerts are delivered only when explicitly enabled on the host."""
import asyncio
import base64
import json
import os
import smtplib
from datetime import timedelta
from email.message import EmailMessage
from urllib.parse import urlencode
from urllib.request import Request,urlopen
import store as st


def send(channel,recipient,message):
    if channel=='email':
        mail=EmailMessage();mail['Subject']='CyanoScan demo alert';mail['From']=os.environ['SMTP_FROM'];mail['To']=recipient
        mail.set_content(message)
        with smtplib.SMTP_SSL(os.environ['SMTP_HOST'],int(os.getenv('SMTP_PORT','465')),timeout=8) as smtp:
            smtp.login(os.environ['SMTP_USER'],os.environ['SMTP_PASSWORD']);smtp.send_message(mail)
        return
    headers={}
    if channel=='telegram':
        url='https://api.telegram.org/bot'+os.environ['TELEGRAM_TOKEN']+'/sendMessage'
        values=dict(chat_id=recipient,text=message)
    else:
        sid=os.environ['TWILIO_SID'];url='https://api.twilio.com/2010-04-01/Accounts/'+sid+'/Messages.json'
        headers['Authorization']='Basic '+base64.b64encode((sid+':'+os.environ['TWILIO_TOKEN']).encode()).decode()
        values=dict(To=recipient,From=os.environ['TWILIO_FROM'],Body=message)
    with urlopen(Request(url,data=urlencode(values).encode(),headers=headers),timeout=8) as r: r.read(4096)


def dispatch(since):
    t=st.now()
    with st.db(True) as c:
        cfg=st.preference(c,'channels',st.CHANNELS)
        for r in c.execute('SELECT id,item FROM alerts WHERE ts>=? ORDER BY ts DESC',(since,)):
            a=json.loads(r['item'])
            if a['acknowledged']: continue
            age=(t-st.datetime.fromisoformat(a['timestamp'])).total_seconds()
            for channel,field in [('email','emailRecipient'),('sms','smsRecipient'),('telegram','telegramChatId')]:
                if cfg[channel+'Enabled'] and cfg[field]:
                    for stage in (['initial','reminder'] if age>=1800 else ['initial']):
                        c.execute('INSERT OR IGNORE INTO deliveries VALUES (?,?,?,0,?)',(r['id'],channel+'/'+stage,'pending',st.stamp(t)))
        due=c.execute("SELECT d.*,a.item FROM deliveries d JOIN alerts a ON a.id=d.alert WHERE d.status='pending' AND next_at<=? LIMIT 3",(st.stamp(t),)).fetchall()
    for row in due:
        channel,stage=row['channel'].split('/')
        recipient=cfg[{'sms':'smsRecipient','email':'emailRecipient','telegram':'telegramChatId'}[channel]]
        a=json.loads(row['item'])
        result='cancelled'
        if cfg[channel+'Enabled'] and recipient and not a['acknowledged']:
            try:
                send(channel,recipient,f"SIMULATED · {stage} · {a['stationName']} · {a['title']} · {a['timestamp']}")
                result='sent'
            except Exception:
                result='failed' if row['attempts']>=4 else 'pending'
        with st.db(True) as c:
            c.execute('UPDATE deliveries SET status=?,attempts=attempts+1,next_at=? WHERE alert=? AND channel=?',
                (result,st.stamp(t+timedelta(seconds=30*2**row['attempts'])),row['alert'],row['channel']))

async def worker():
    since=st.stamp(st.now())
    while True:
        await asyncio.sleep(15)
        if os.getenv('CYANO_SEND_DEMO_ALERTS')=='1': await asyncio.to_thread(dispatch,since)
