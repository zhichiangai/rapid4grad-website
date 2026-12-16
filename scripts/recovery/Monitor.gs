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
 if(/^rapid-ktfvscyxsdrcrbaemlbl-\d+\.dump\.gcm$/.test(f.getName())&&f.getSize()>28)
 last=Math.max(last,f.getDateCreated().getTime())
 }
 }catch(e){last=0}
 const stale=Date.now()-last>30*3600000
 console.log(JSON.stringify({checked:new Date(),latest:last?new Date(last):null,stale}))
 if(stale)MailApp.sendEmail(props.getProperty('ALERT_TO'),'RAPID4GRAD 備份需檢查','超過 30 小時未見備份，或無法讀取資料夾。請查看 GitHub Actions 及 Drive。')
}
