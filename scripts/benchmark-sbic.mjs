import {readFileSync,writeFileSync} from 'node:fs';
import {trainAndBenchmark} from '../lib/sbic.mjs';
import {sha} from '../lib/util.mjs';
const file=process.argv[2]||new URL('../core.mjs',import.meta.url);let b=readFileSync(file);if(b.length>8192)throw Error('Corpus exceeds 8192 bytes; provide a smaller file');let start=performance.now();let {report}=trainAndBenchmark(b,4);let result={...report,totalMs:performance.now()-start,corpusSha256:sha(b),source:process.argv[2]||'core.mjs (actual project source code, NOT blockchain data)',runtime:process.version,platform:process.platform,arch:process.arch};console.log(JSON.stringify(result,null,2));if(process.argv[3])writeFileSync(process.argv[3],JSON.stringify(result,null,2)+'\n');
