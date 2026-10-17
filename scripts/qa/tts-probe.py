import json,os,urllib.request,urllib.error,time,base64,sys
key=os.environ["GEMINI_API_KEY"]; style=os.environ.get("TTS_STYLE","")
words="хлеб окно́ река́ мо́ре сло́во друг стол рука́ голова́ дверь не́бо со́лнце ночь день у́тро ве́чер зима́ ле́то весна́ о́сень кот соба́ка пти́ца ры́ба лес по́ле гора́ доро́га маши́на по́езд самолёт шко́ла учи́тель врач больни́ца апте́ка магази́н ры́нок це́рковь моя́ мать оте́ц брат сестра́ сын дочь жена́ муж ребёнок де́душка ба́бушка ко́мната ку́хня ва́нная крова́ть сту́л кре́сло ла́мпа часы́ телефо́н компью́тер".split()
ok=0
for i,w in enumerate(words[:60]):
    body={"generation_config":{"speech_config":[{"voice":"Kore"}]},"input":[{"content":[{"text":w,"type":"text","annotations":[{"style":style,"type":"speech_metadata"}]}],"type":"user_input"}],"model":"gemini-3.8-flash-tts","response_format":{"type":"audio"}}
    req=urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/interactions",data=json.dumps(body).encode(),headers={"Content-Type":"application/json","x-goog-api-key":key})
    try:
        d=json.load(urllib.request.urlopen(req,timeout=60)); ok+=1
        a=[c for s in d.get("steps",[]) for c in s.get("content",[]) if c.get("type")=="audio"][-1]
        open(f".scratch/tts-probe/{i:02d}.{a.get('mime_type','audio/pcm').split('/')[1].split(';')[0]}","wb").write(base64.b64decode(a["data"]))
        print(time.strftime("%H:%M:%S"),i,w,"ok",flush=True)
    except urllib.error.HTTPError as e:
        msg=e.read().decode()[:600]; print(time.strftime("%H:%M:%S"),i,w,"HTTP",e.code,msg,flush=True)
        if "per day" in msg or "daily" in msg.lower(): break
    time.sleep(21)
print("done ok=",ok)
