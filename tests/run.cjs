const {spawnSync}=require('node:child_process'),path=require('node:path');
for(const script of ['logic.cjs','worker.cjs','sw.cjs']){
 const result=spawnSync(process.execPath,[path.join(__dirname,script)],{stdio:'inherit'});
 if(result.error)throw result.error;if(result.status!==0)process.exit(result.status||1);
}
