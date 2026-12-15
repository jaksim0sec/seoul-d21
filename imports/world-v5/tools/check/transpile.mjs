import {stripTypeScriptTypes} from 'node:module';
import {readdirSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
for (const f of readdirSync('src',{recursive:true}).filter(x=>x.endsWith('.ts'))) {
 const target=join('dist',f.replace(/\.ts$/,'.js'));mkdirSync(dirname(target),{recursive:true});
 writeFileSync(target,stripTypeScriptTypes(readFileSync(join('src',f),'utf8'),{mode:'transform'}));
}
