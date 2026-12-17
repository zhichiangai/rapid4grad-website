// Standalone Apps Script, owned by the Drive owner. No DB credentials.
function installRapidMonitor(){
 const props=PropertiesService.getScriptProperties()
 if(!props.getProperty('FOLDER_ID')||!props.getProperty('ALERT_TO'))throw Error('Missing settings')
 DriveApp.getFolderById(props.getProperty('FOLDER_ID')).getName()
 ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='checkRapidBackup').forEach(t=>ScriptApp.deleteTrigger(t))
 ScriptApp.newTrigger('checkRapidBackup').timeBased().everyDays(1).atHour(7).inTimezone('Asia/Taipei').create()
}
function checkRapidBackup(){
 const props=PropertiesService.getScriptProperties()
 let last=0
 try{
 const files=DriveApp.getFolderById(props.getProperty('FOLDER_ID')).getFiles()
 while(files.hasNext()){
 const f=files.next()
 if(/^rapid-ktfvscyxsdrcrbaemlbl-\d+\.dump\.gcm$/.test(f.getName())&&f.getSize()>28&&f.getDescription()==="rapid-verified-v1:"+f.getId()+":"+f.getSize())
 last=Math.max(last,f.getDateCreated().getTime())
 }
 }catch(e){last=0}
 // Scheduled for 07:00 Taipei. A successful manual backup yesterday evening
 // must not mask a missed overnight run.
 const now=Date.now()
 const midnight=Math.floor((now+8*3600000)/86400000)*86400000-8*3600000
 const stale=last<midnight || last>now
 console.log(JSON.stringify({checked:new Date(),latest:last?new Date(last):null,stale}))
 if(stale)MailApp.sendEmail(props.getProperty('ALERT_TO'),'RAPID4GRAD 備份需檢查','台北時間今日尚未見通過驗證的備份，或無法讀取資料夾。請查看 GitHub Actions 及 Drive。')
}
