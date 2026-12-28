import {digest} from './util.mjs';
import {verifyJournal} from './agent.mjs';
import {bytes,fingerprint,predict,economics} from '../core.mjs';
import {predictModel} from './model-store.mjs';
// Independently replay supported decisions from a supplied original input.
export function replay(agent,sequence,input,modelDir){
 if(!Number.isSafeInteger(sequence)||sequence<1)throw Error('Invalid decision sequence');
 const root=verifyJournal(agent.events);if(root!==agent.memoryRoot)throw Error('Memory root mismatch');
 const e=agent.events[sequence];if(e?.type!=='decision')throw Error('Decision not found');
 const p=e.payload;if(digest(input)!==p.inputHash)throw Error('Original input commitment mismatch');
 if(digest(p.result)!==p.resultHash)throw Error('Recorded result commitment mismatch');
 let actual;
 switch(p.task){case 'binary':{let b=bytes(input.hex);if(b.length>4096)throw Error('Input too large');actual={fingerprint:fingerprint(b),prediction:predict(b)};break}case 'economics':actual=economics(input);break;case 'neural':actual=predictModel(modelDir,{...input,modelHash:p.result.modelHash});break;default:throw Error('Unsupported replay task')}
 const actualHash=digest(actual);return {standard:'SPCI/replay/1',agentId:agent.id,sequence,eventRoot:e.root,journalRoot:root,inputHash:p.inputHash,expectedResultHash:p.resultHash,actualResultHash:actualHash,match:actualHash===p.resultHash,classification:'local computational replay; not a formal proof or verified on-chain execution'};
}
